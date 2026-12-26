use tauri::State;
use crate::error::AppError;
use crate::persistence::{
    self, DiskBackupMeta, LoadedStateResult, SessionState,
};
use crate::state::AppState;

#[tauri::command]
pub async fn load_app_state(state: State<'_, AppState>) -> Result<LoadedStateResult, AppError> {
    let dir = state.app_data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || persistence::load_app_state(&dir))
        .await
        .map_err(|e| AppError::Internal(format!("Holatni o'qish oqimi xatosi: {e}")))
}

#[tauri::command]
pub async fn save_app_state(
    payload_json: String,
    allow_empty: Option<bool>,
    state: State<'_, AppState>,
) -> Result<String, AppError> {
    let dir = state.app_data_dir.clone();
    let allow = allow_empty.unwrap_or(false);
    tauri::async_runtime::spawn_blocking(move || {
        persistence::save_app_state(&dir, &payload_json, allow)
    })
    .await
    .map_err(|e| AppError::Internal(format!("Holatni saqlash oqimi xatosi: {e}")))?
    .map_err(AppError::Internal)
}

#[tauri::command]
pub async fn list_disk_backups(state: State<'_, AppState>) -> Result<Vec<DiskBackupMeta>, AppError> {
    let dir = state.app_data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || persistence::list_disk_backups(&dir))
        .await
        .map_err(|e| AppError::Internal(format!("Zaxiralar ro'yxati xatosi: {e}")))
}

#[tauri::command]
pub async fn create_disk_backup(
    name: String,
    data_json: String,
    kind: Option<String>,
    state: State<'_, AppState>,
) -> Result<DiskBackupMeta, AppError> {
    let dir = state.app_data_dir.clone();
    let k = kind.unwrap_or_else(|| "manual".to_string());
    tauri::async_runtime::spawn_blocking(move || {
        persistence::create_disk_backup(&dir, name, &data_json, k)
    })
    .await
    .map_err(|e| AppError::Internal(format!("Zaxira yaratish oqimi xatosi: {e}")))?
    .map_err(AppError::Internal)
}

#[tauri::command]
pub async fn read_disk_backup(id: String, state: State<'_, AppState>) -> Result<String, AppError> {
    let dir = state.app_data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || persistence::read_disk_backup(&dir, &id))
        .await
        .map_err(|e| AppError::Internal(format!("Zaxira o'qish oqimi xatosi: {e}")))?
        .map_err(AppError::Internal)
}

#[tauri::command]
pub async fn delete_disk_backup(id: String, state: State<'_, AppState>) -> Result<(), AppError> {
    let dir = state.app_data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || persistence::delete_disk_backup(&dir, &id))
        .await
        .map_err(|e| AppError::Internal(format!("Zaxira o'chirish oqimi xatosi: {e}")))?
        .map_err(AppError::Internal)
}

#[tauri::command]
pub async fn load_session_state(state: State<'_, AppState>) -> Result<Option<SessionState>, AppError> {
    let dir = state.app_data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || persistence::load_session_state(&dir))
        .await
        .map_err(|e| AppError::Internal(format!("Sessiya o'qish xatosi: {e}")))
}

#[tauri::command]
pub async fn save_session_state(
    last_route: String,
    clean_exit: Option<bool>,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    let dir = state.app_data_dir.clone();
    let clean = clean_exit.unwrap_or(false);
    tauri::async_runtime::spawn_blocking(move || {
        persistence::save_session_state(&dir, &last_route, clean)
    })
    .await
    .map_err(|e| AppError::Internal(format!("Sessiya saqlash xatosi: {e}")))?
    .map_err(AppError::Internal)
}

#[tauri::command]
pub async fn mark_clean_exit(state: State<'_, AppState>) -> Result<(), AppError> {
    let dir = state.app_data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || persistence::mark_clean_exit(&dir))
        .await
        .map_err(|e| AppError::Internal(format!("Sessiya yopish xatosi: {e}")))
}

#[tauri::command]
pub async fn log_client_error(
    source: String,
    message: String,
    stack: Option<String>,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    let dir = state.app_data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        persistence::append_crash_log(&dir, &source, &message, stack.as_deref());
    })
    .await
    .map_err(|e| AppError::Internal(format!("Log yozish xatosi: {e}")))
}

#[tauri::command]
pub async fn load_auth_config(state: State<'_, AppState>) -> Result<Option<String>, AppError> {
    let dir = state.app_data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || persistence::load_auth_config(&dir))
        .await
        .map_err(|e| AppError::Internal(format!("Xavfsizlik sozlamalarini o'qish xatosi: {e}")))
}

#[tauri::command]
pub async fn save_auth_config(
    config_json: String,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    let dir = state.app_data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || persistence::save_auth_config(&dir, &config_json))
        .await
        .map_err(|e| AppError::Internal(format!("Xavfsizlik sozlamalarini saqlash xatosi: {e}")))?
        .map_err(AppError::Internal)
}

#[tauri::command]
pub async fn clear_auth_config(state: State<'_, AppState>) -> Result<(), AppError> {
    let dir = state.app_data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || persistence::clear_auth_config(&dir))
        .await
        .map_err(|e| AppError::Internal(format!("Xavfsizlik sozlamalarini o'chirish xatosi: {e}")))?
        .map_err(AppError::Internal)
}
