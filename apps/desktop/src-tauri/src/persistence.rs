use chrono::Utc;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::thread;
use std::time::Duration;
use uuid::Uuid;

const SCHEMA_VERSION: u32 = 1;
const MAX_STATE_BYTES: usize = 64 * 1024 * 1024; // 64 MB
const MAX_BACKUP_BYTES: usize = 64 * 1024 * 1024;
const MAX_AUTH_CONFIG_BYTES: usize = 16 * 1024; // 16 KB
pub const MAX_IMPORT_BYTES: usize = 50 * 1024 * 1024; // 50 MB
const MAX_LOG_BYTES: u64 = 256 * 1024; // 256 KB
const MAX_ERROR_ENTRY_BYTES: usize = 4 * 1024;
const ROTATING_STATE_BACKUPS: usize = 5;
const MAX_AUTO_BACKUPS: usize = 20;
const MAX_SAFETY_BACKUPS: usize = 10;
const MAX_MANUAL_BACKUPS: usize = 100;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StateEnvelope {
    schema_version: u32,
    saved_at: String,
    byte_len: usize,
    payload_hash: String,
    payload: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LoadedStateResult {
    pub payload: Option<String>,
    pub saved_at: Option<String>,
    pub recovered_from: Option<String>,
    pub corrupted_primary: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskBackupMeta {
    pub id: String,
    pub name: String,
    pub size: String,
    pub byte_len: usize,
    pub kind: String, // "manual" | "auto" | "safety"
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionState {
    pub last_route: String,
    pub saved_at: String,
    pub clean_exit: bool,
}

pub fn storage_dir(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join("storage")
}

pub fn backups_dir(app_data_dir: &Path) -> PathBuf {
    storage_dir(app_data_dir).join("backups")
}

pub fn logs_dir(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join("logs")
}

fn state_path(app_data_dir: &Path) -> PathBuf {
    storage_dir(app_data_dir).join("state.json")
}

fn state_backup_path(app_data_dir: &Path, index: usize) -> PathBuf {
    storage_dir(app_data_dir).join(format!("state.bak.{index}.json"))
}

fn session_path(app_data_dir: &Path) -> PathBuf {
    storage_dir(app_data_dir).join("session.json")
}

fn auth_config_path(app_data_dir: &Path) -> PathBuf {
    storage_dir(app_data_dir).join("auth.json")
}

fn backups_index_path(app_data_dir: &Path) -> PathBuf {
    backups_dir(app_data_dir).join("index.json")
}

/// Deterministic 64-bit FNV-1a checksum to detect partial/corrupted writes across restarts.
pub fn fnv1a_hex(bytes: &[u8]) -> String {
    let mut hash: u64 = 0xcbf29ce484222325;
    for &b in bytes {
        hash ^= b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("{hash:016x}")
}

/// Strictly validates backup IDs so no path traversal (`..`, `/`, `\`) is ever possible.
pub fn is_safe_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 80
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

/// Masks Google/Gemini API keys and clamps length before writing to crash logs.
pub fn sanitize_log_text(raw: &str) -> String {
    let bytes = raw.as_bytes();
    let mut out = String::with_capacity(raw.len().min(MAX_ERROR_ENTRY_BYTES));
    let mut i = 0;
    while i < bytes.len() && out.len() < MAX_ERROR_ENTRY_BYTES {
        if bytes[i..].starts_with(b"AIza") {
            let mut end = i + 4;
            while end < bytes.len()
                && (bytes[end].is_ascii_alphanumeric() || bytes[end] == b'_' || bytes[end] == b'-')
            {
                end += 1;
            }
            if end - i >= 20 {
                out.push_str("[REDACTED_API_KEY]");
                i = end;
                continue;
            }
        }
        if let Some(ch) = raw[i..].chars().next() {
            out.push(ch);
            i += ch.len_utf8();
        } else {
            break;
        }
    }
    out
}

/// Validates user-selected Excel input files (extension, no null bytes, regular file, size cap).
pub fn validate_excel_input_path(path: &str) -> Result<PathBuf, String> {
    if path.trim().is_empty() || path.contains('\0') {
        return Err("Fayl yo'li noto'g'ri".into());
    }
    let pb = PathBuf::from(path);
    let ext = pb
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    if !matches!(ext.as_str(), "xlsx" | "xls" | "xlsm" | "xlsb" | "ods") {
        return Err("Faqat .xlsx, .xls, .xlsm, .xlsb yoki .ods fayllari ruxsat etiladi".into());
    }
    let meta = fs::metadata(&pb).map_err(|e| format!("Faylni o'qib bo'lmadi: {e}"))?;
    if !meta.is_file() {
        return Err("Tanlangan yo'l fayl emas".into());
    }
    if meta.len() as usize > MAX_IMPORT_BYTES {
        return Err("Fayl hajmi juda katta (maksimal 50 MB)".into());
    }
    Ok(pb)
}

/// Validates user-selected `.xlsx` export output paths (extension, no null bytes, valid file name).
pub fn validate_xlsx_output_path(path: &str) -> Result<PathBuf, String> {
    if path.trim().is_empty() || path.contains('\0') {
        return Err("Saqlash yo'li noto'g'ri".into());
    }
    let pb = PathBuf::from(path);
    if pb.file_name().is_none() {
        return Err("Fayl nomi ko'rsatilmagan".into());
    }
    let ext = pb
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    if ext != "xlsx" {
        return Err("Eksport fayli .xlsx formatida bo'lishi kerak".into());
    }
    Ok(pb)
}

/// Crash-safe atomic file write: write `.tmp` -> flush -> `sync_all()` -> retry-safe rename.
pub fn atomic_write_bytes(target: &Path, bytes: &[u8]) -> Result<(), String> {
    let parent = target
        .parent()
        .ok_or_else(|| "Target directory missing".to_string())?;
    fs::create_dir_all(parent).map_err(|e| format!("Papka yaratib bo'lmadi: {e}"))?;

    let tmp_name = format!(
        "{}.{}.tmp",
        target
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("file"),
        Uuid::new_v4().simple()
    );
    let tmp_path = parent.join(tmp_name);

    {
        let mut f = File::create(&tmp_path).map_err(|e| format!("Vaqtinchalik fayl xatosi: {e}"))?;
        if let Err(e) = f.write_all(bytes) {
            let _ = fs::remove_file(&tmp_path);
            return Err(format!("Faylga yozishda xatolik: {e}"));
        }
        if let Err(e) = f.sync_all() {
            let _ = fs::remove_file(&tmp_path);
            return Err(format!("Diskka sinxronlash xatosi: {e}"));
        }
    }

    let mut last_err = String::new();
    for attempt in 0..4 {
        match fs::rename(&tmp_path, target) {
            Ok(()) => return Ok(()),
            Err(e) => {
                last_err = e.to_string();
                if attempt < 3 {
                    thread::sleep(Duration::from_millis(25 * (attempt + 1) as u64));
                }
            }
        }
    }

    // Cleanup temp file on failure so orphaned files never pile up.
    let _ = fs::remove_file(&tmp_path);
    Err(format!("Faylni almashtirib bo'lmadi: {last_err}"))
}

fn parse_valid_envelope(raw: &[u8]) -> Option<StateEnvelope> {
    let env: StateEnvelope = serde_json::from_slice(raw).ok()?;
    let payload_bytes = env.payload.as_bytes();
    if payload_bytes.len() != env.byte_len {
        return None;
    }
    if fnv1a_hex(payload_bytes) != env.payload_hash {
        return None;
    }
    let val: Value = serde_json::from_str(&env.payload).ok()?;
    if !val.is_object() {
        return None;
    }
    Some(env)
}

fn is_payload_non_empty(payload: &str) -> bool {
    let Ok(val) = serde_json::from_str::<Value>(payload) else {
        return false;
    };
    ["teachers", "groups", "subjects", "rooms", "lessons", "timetable"]
        .iter()
        .any(|k| val.get(*k).and_then(Value::as_array).is_some_and(|a| !a.is_empty()))
}

fn rotate_state_backups(app_data_dir: &Path) {
    let primary = state_path(app_data_dir);
    if !primary.exists() {
        return;
    }
    // Only rotate a verified valid primary so corruption never pushes out good snapshots.
    let Ok(raw) = fs::read(&primary) else {
        return;
    };
    if parse_valid_envelope(&raw).is_none() {
        return;
    }
    for i in (1..ROTATING_STATE_BACKUPS).rev() {
        let src = state_backup_path(app_data_dir, i);
        let dst = state_backup_path(app_data_dir, i + 1);
        if src.exists() {
            let _ = fs::rename(&src, &dst);
        }
    }
    let _ = fs::copy(&primary, state_backup_path(app_data_dir, 1));
}

pub fn load_app_state(app_data_dir: &Path) -> LoadedStateResult {
    let primary = state_path(app_data_dir);
    let mut corrupted_primary = false;

    if primary.exists() {
        if let Ok(raw) = fs::read(&primary) {
            if let Some(env) = parse_valid_envelope(&raw) {
                return LoadedStateResult {
                    payload: Some(env.payload),
                    saved_at: Some(env.saved_at),
                    recovered_from: None,
                    corrupted_primary: false,
                };
            }
        }
        corrupted_primary = true;
    }

    for i in 1..=ROTATING_STATE_BACKUPS {
        let bak = state_backup_path(app_data_dir, i);
        if !bak.exists() {
            continue;
        }
        if let Ok(raw) = fs::read(&bak) {
            if let Some(env) = parse_valid_envelope(&raw) {
                // Promote recovered snapshot back to primary atomically after preserving corrupt file.
                if corrupted_primary {
                    let ts = Utc::now().format("%Y%m%d_%H%M%S");
                    let quarantine = storage_dir(app_data_dir).join(format!("state.corrupt.{ts}.json"));
                    let _ = fs::rename(&primary, quarantine);
                }
                let _ = atomic_write_bytes(&primary, &raw);
                return LoadedStateResult {
                    payload: Some(env.payload),
                    saved_at: Some(env.saved_at),
                    recovered_from: Some(format!("state.bak.{i}.json")),
                    corrupted_primary,
                };
            }
        }
    }

    LoadedStateResult {
        payload: None,
        saved_at: None,
        recovered_from: None,
        corrupted_primary,
    }
}

pub fn save_app_state(
    app_data_dir: &Path,
    payload_json: &str,
    allow_empty: bool,
) -> Result<String, String> {
    if payload_json.len() > MAX_STATE_BYTES {
        return Err("Ma'lumotlar hajmi chegaradan oshib ketdi (64 MB)".into());
    }
    let val: Value =
        serde_json::from_str(payload_json).map_err(|e| format!("Noto'g'ri JSON holat: {e}"))?;
    if !val.is_object() {
        return Err("Saqlanadigan holat obyekt bo'lishi kerak".into());
    }

    let primary = state_path(app_data_dir);
    if !allow_empty && !is_payload_non_empty(payload_json) && primary.exists() {
        if let Ok(existing_raw) = fs::read(&primary) {
            if let Some(existing_env) = parse_valid_envelope(&existing_raw) {
                if is_payload_non_empty(&existing_env.payload) {
                    return Err("Bo'sh holat mavjud ma'lumotlarni ustiga yozishi rad etildi".into());
                }
            }
        }
    }

    rotate_state_backups(app_data_dir);

    let saved_at = Utc::now().to_rfc3339();
    let payload_bytes = payload_json.as_bytes();
    let env = StateEnvelope {
        schema_version: SCHEMA_VERSION,
        saved_at: saved_at.clone(),
        byte_len: payload_bytes.len(),
        payload_hash: fnv1a_hex(payload_bytes),
        payload: payload_json.to_string(),
    };
    let encoded =
        serde_json::to_vec(&env).map_err(|e| format!("Holatni kodlash xatosi: {e}"))?;
    atomic_write_bytes(&primary, &encoded)?;
    Ok(saved_at)
}

fn read_backups_index(app_data_dir: &Path) -> Vec<DiskBackupMeta> {
    let idx_path = backups_index_path(app_data_dir);
    let Ok(raw) = fs::read(&idx_path) else {
        return Vec::new();
    };
    serde_json::from_slice(&raw).unwrap_or_default()
}

fn write_backups_index(app_data_dir: &Path, items: &[DiskBackupMeta]) -> Result<(), String> {
    let raw = serde_json::to_vec_pretty(items)
        .map_err(|e| format!("Zaxira indeksini kodlash xatosi: {e}"))?;
    atomic_write_bytes(&backups_index_path(app_data_dir), &raw)
}

pub fn list_disk_backups(app_data_dir: &Path) -> Vec<DiskBackupMeta> {
    let dir = backups_dir(app_data_dir);
    let mut items = read_backups_index(app_data_dir);
    items.retain(|m| is_safe_id(&m.id) && dir.join(format!("{}.json", m.id)).exists());
    items
}

pub fn create_disk_backup(
    app_data_dir: &Path,
    name: String,
    data_json: &str,
    kind: String,
) -> Result<DiskBackupMeta, String> {
    if data_json.len() > MAX_BACKUP_BYTES {
        return Err("Zaxira hajmi juda katta (64 MB)".into());
    }
    let _: Value =
        serde_json::from_str(data_json).map_err(|e| format!("Zaxira JSON noto'g'ri: {e}"))?;

    let normalized_kind = match kind.as_str() {
        "auto" => "auto",
        "safety" => "safety",
        _ => "manual",
    }
    .to_string();

    let id = Uuid::new_v4().to_string();
    let dir = backups_dir(app_data_dir);
    let file_path = dir.join(format!("{id}.json"));
    let bytes = data_json.as_bytes();
    atomic_write_bytes(&file_path, bytes)?;

    let size_kb = (bytes.len() as f64) / 1024.0;
    let meta = DiskBackupMeta {
        id,
        name: if name.trim().is_empty() {
            format!("Zaxira — {}", Utc::now().format("%Y-%m-%d %H:%M"))
        } else {
            name.trim().chars().take(120).collect()
        },
        size: format!("{size_kb:.1} KB"),
        byte_len: bytes.len(),
        kind: normalized_kind,
        created_at: Utc::now().to_rfc3339(),
    };

    let mut index = list_disk_backups(app_data_dir);
    index.push(meta.clone());

    // Prune oldest backups within each retention bucket so disk usage stays bounded.
    let prune = |list: &mut Vec<DiskBackupMeta>, target_kind: &str, limit: usize| {
        let mut count = list.iter().filter(|m| m.kind == target_kind).count();
        if count <= limit {
            return;
        }
        let mut i = 0;
        while i < list.len() && count > limit {
            if list[i].kind == target_kind {
                let removed = list.remove(i);
                let _ = fs::remove_file(dir.join(format!("{}.json", removed.id)));
                count -= 1;
            } else {
                i += 1;
            }
        }
    };
    prune(&mut index, "auto", MAX_AUTO_BACKUPS);
    prune(&mut index, "safety", MAX_SAFETY_BACKUPS);
    prune(&mut index, "manual", MAX_MANUAL_BACKUPS);

    write_backups_index(app_data_dir, &index)?;
    Ok(meta)
}

pub fn read_disk_backup(app_data_dir: &Path, id: &str) -> Result<String, String> {
    if !is_safe_id(id) {
        return Err("Noto'g'ri zaxira ID".into());
    }
    let file_path = backups_dir(app_data_dir).join(format!("{id}.json"));
    fs::read_to_string(&file_path).map_err(|e| format!("Zaxira fayli topilmadi: {e}"))
}

pub fn delete_disk_backup(app_data_dir: &Path, id: &str) -> Result<(), String> {
    if !is_safe_id(id) {
        return Err("Noto'g'ri zaxira ID".into());
    }
    let file_path = backups_dir(app_data_dir).join(format!("{id}.json"));
    if file_path.exists() {
        let _ = fs::remove_file(&file_path);
    }
    let mut index = read_backups_index(app_data_dir);
    index.retain(|m| m.id != id);
    write_backups_index(app_data_dir, &index)
}

pub fn load_session_state(app_data_dir: &Path) -> Option<SessionState> {
    let raw = fs::read(session_path(app_data_dir)).ok()?;
    serde_json::from_slice(&raw).ok()
}

pub fn save_session_state(
    app_data_dir: &Path,
    last_route: &str,
    clean_exit: bool,
) -> Result<(), String> {
    // Only allow internal app routes starting with '/'.
    let safe_route = if last_route.starts_with('/') && !last_route.starts_with("//") && last_route.len() <= 300 {
        last_route.to_string()
    } else {
        "/".to_string()
    };
    let state = SessionState {
        last_route: safe_route,
        saved_at: Utc::now().to_rfc3339(),
        clean_exit,
    };
    let encoded = serde_json::to_vec(&state).map_err(|e| e.to_string())?;
    atomic_write_bytes(&session_path(app_data_dir), &encoded)
}

pub fn mark_clean_exit(app_data_dir: &Path) {
    let route = load_session_state(app_data_dir)
        .map(|s| s.last_route)
        .unwrap_or_else(|| "/".to_string());
    let _ = save_session_state(app_data_dir, &route, true);
}

pub fn load_auth_config(app_data_dir: &Path) -> Option<String> {
    let path = auth_config_path(app_data_dir);
    let raw = fs::read_to_string(path).ok()?;
    if raw.len() > MAX_AUTH_CONFIG_BYTES {
        return None;
    }
    let val: Value = serde_json::from_str(&raw).ok()?;
    if !val.is_object() {
        return None;
    }
    Some(raw)
}

pub fn save_auth_config(app_data_dir: &Path, config_json: &str) -> Result<(), String> {
    if config_json.len() > MAX_AUTH_CONFIG_BYTES {
        return Err("Xavfsizlik sozlamalari hajmi chegaradan oshib ketdi".into());
    }
    let val: Value = serde_json::from_str(config_json)
        .map_err(|e| format!("Noto'g'ri xavfsizlik JSON formati: {e}"))?;
    if !val.is_object() {
        return Err("Xavfsizlik sozlamalari obyekt bo'lishi kerak".into());
    }
    atomic_write_bytes(&auth_config_path(app_data_dir), config_json.as_bytes())
}

pub fn clear_auth_config(app_data_dir: &Path) -> Result<(), String> {
    let path = auth_config_path(app_data_dir);
    if path.exists() {
        fs::remove_file(&path)
            .map_err(|e| format!("Xavfsizlik faylini o'chirib bo'lmadi: {e}"))?;
    }
    Ok(())
}

pub fn append_crash_log(app_data_dir: &Path, source: &str, message: &str, stack: Option<&str>) {
    let dir = logs_dir(app_data_dir);
    if fs::create_dir_all(&dir).is_err() {
        return;
    }
    let log_path = dir.join("crash.log");
    if let Ok(meta) = fs::metadata(&log_path) {
        if meta.len() > MAX_LOG_BYTES {
            let rotated = dir.join("crash.prev.log");
            let _ = fs::rename(&log_path, rotated);
        }
    }
    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(&log_path) {
        let ts = Utc::now().to_rfc3339();
        let clean_src = sanitize_log_text(source);
        let clean_msg = sanitize_log_text(message);
        let _ = writeln!(file, "[{ts}] [{clean_src}] {clean_msg}");
        if let Some(st) = stack {
            let clean_stack = sanitize_log_text(st);
            let _ = writeln!(file, "{clean_stack}");
        }
        let _ = writeln!(file, "---");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("eduflow_persist_{}_{}", name, Uuid::new_v4().simple()));
        fs::create_dir_all(&p).unwrap();
        p
    }

    #[test]
    fn saves_and_recovers_from_corrupt_primary() {
        let dir = temp_dir("recover");
        let v1 = r#"{"teachers":[{"id":"t1","name":"Ali"}],"groups":[]}"#;
        let v2 = r#"{"teachers":[{"id":"t1","name":"Ali"},{"id":"t2","name":"Vali"}],"groups":[]}"#;

        save_app_state(&dir, v1, false).unwrap();
        save_app_state(&dir, v2, false).unwrap();

        // Simulate power-loss truncation/corruption of state.json
        fs::write(state_path(&dir), b"{\"schemaVersion\":1,\"broken").unwrap();

        let loaded = load_app_state(&dir);
        assert!(loaded.corrupted_primary);
        assert_eq!(loaded.recovered_from.as_deref(), Some("state.bak.1.json"));
        assert_eq!(loaded.payload.as_deref(), Some(v1));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn blocks_accidental_empty_overwrite_unless_allowed() {
        let dir = temp_dir("no_wipe");
        let non_empty = r#"{"teachers":[{"id":"t1","name":"Ali"}],"groups":[],"lessons":[]}"#;
        let empty = r#"{"teachers":[],"groups":[],"lessons":[]}"#;

        save_app_state(&dir, non_empty, false).unwrap();
        assert!(save_app_state(&dir, empty, false).is_err());
        assert_eq!(load_app_state(&dir).payload.as_deref(), Some(non_empty));

        save_app_state(&dir, empty, true).unwrap();
        assert_eq!(load_app_state(&dir).payload.as_deref(), Some(empty));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_path_traversal_and_redacts_api_keys() {
        assert!(!is_safe_id("../secret"));
        assert!(!is_safe_id("a/b"));
        assert!(!is_safe_id("a\\b"));
        assert!(is_safe_id("550e8400-e29b-41d4-a716-446655440000"));

        let leak = "Error using key AIzaSyB1234567890abcdefghijklmnopqrstuv";
        let redacted = sanitize_log_text(leak);
        assert!(!redacted.contains("AIzaSy"));
        assert!(redacted.contains("[REDACTED_API_KEY]"));

        assert!(validate_xlsx_output_path("C:/tmp/out.xlsx").is_ok());
        assert!(validate_xlsx_output_path("C:/tmp/out.exe").is_err());
        assert!(validate_excel_input_path("C:/tmp/in.exe").is_err());
    }

    #[test]
    fn disk_backups_roundtrip_and_prune_auto() {
        let dir = temp_dir("backups");
        for i in 0..23 {
            create_disk_backup(&dir, format!("Auto {i}"), r#"{"ok":true}"#, "auto".into()).unwrap();
        }
        let list = list_disk_backups(&dir);
        assert_eq!(list.len(), MAX_AUTO_BACKUPS);
        let first_id = list[0].id.clone();
        assert_eq!(read_disk_backup(&dir, &first_id).unwrap(), r#"{"ok":true}"#);
        delete_disk_backup(&dir, &first_id).unwrap();
        assert_eq!(list_disk_backups(&dir).len(), MAX_AUTO_BACKUPS - 1);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn auth_config_roundtrip_and_validation() {
        let dir = temp_dir("auth");
        assert!(load_auth_config(&dir).is_none());

        assert!(save_auth_config(&dir, "not-json").is_err());
        assert!(save_auth_config(&dir, "[1,2,3]").is_err());
        let huge = format!(r#"{{"pad":"{}"}}"#, "a".repeat(MAX_AUTH_CONFIG_BYTES + 10));
        assert!(save_auth_config(&dir, &huge).is_err());

        let valid = r#"{"enabled":true,"username":"admin"}"#;
        save_auth_config(&dir, valid).unwrap();
        assert_eq!(load_auth_config(&dir).as_deref(), Some(valid));

        clear_auth_config(&dir).unwrap();
        assert!(load_auth_config(&dir).is_none());
        // Calling clear when already missing is idempotent.
        clear_auth_config(&dir).unwrap();

        let _ = fs::remove_dir_all(&dir);
    }
}
