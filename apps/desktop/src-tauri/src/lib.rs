mod commands;
mod error;
mod persistence;
mod state;

use state::AppState;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tauri::{Manager, WindowEvent};
use tracing_subscriber::EnvFilter;

fn init_app_state_with_recovery(app_handle: &tauri::AppHandle) -> Result<AppState, String> {
    match tauri::async_runtime::block_on(AppState::new(app_handle)) {
        Ok(state) => Ok(state),
        Err(first_err) => {
            // Attempt automatic recovery if SQLite DB was corrupted by a sudden power loss.
            if let Ok(app_data_dir) = app_handle.path().app_data_dir() {
                persistence::append_crash_log(
                    &app_data_dir,
                    "db-init",
                    &format!("Primary DB init failed, attempting recovery: {first_err}"),
                    None,
                );
                let db_path = app_data_dir.join("eduflow.db");
                if db_path.exists() {
                    let ts = chrono::Utc::now().format("%Y%m%d_%H%M%S");
                    let corrupt_backup = app_data_dir.join(format!("eduflow.db.corrupt.{ts}"));
                    let _ = std::fs::rename(&db_path, &corrupt_backup);
                    let _ = std::fs::remove_file(app_data_dir.join("eduflow.db-wal"));
                    let _ = std::fs::remove_file(app_data_dir.join("eduflow.db-shm"));
                }
            }
            tauri::async_runtime::block_on(AppState::new(app_handle))
                .map_err(|e| format!("DB recovery failed: {e}"))
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    dotenvy::dotenv().ok();

    let env_filter = EnvFilter::try_from_default_env()
        .or_else(|_| EnvFilter::try_new("eduflow=debug,info"))
        .unwrap_or_else(|_| EnvFilter::new("info"));
    let _ = tracing_subscriber::fmt().with_env_filter(env_filter).try_init();

    // Shared data dir for panic hook once setup resolves app_data_dir.
    let crash_dir: Arc<Mutex<Option<PathBuf>>> = Arc::new(Mutex::new(None));
    let crash_dir_for_hook = Arc::clone(&crash_dir);
    std::panic::set_hook(Box::new(move |info| {
        let msg = info.to_string();
        eprintln!("[PANIC] {msg}");
        if let Ok(guard) = crash_dir_for_hook.lock() {
            if let Some(dir) = guard.as_ref() {
                persistence::append_crash_log(dir, "rust-panic", &msg, None);
            }
        }
    }));

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_fs::init())
        .setup(move |app| {
            let app_handle = app.handle();
            // Initialize AppState synchronously BEFORE commands can run to prevent startup race crashes.
            match init_app_state_with_recovery(app_handle) {
                Ok(state) => {
                    if let Ok(mut guard) = crash_dir.lock() {
                        *guard = Some(state.app_data_dir.clone());
                    }
                    app_handle.manage(state);
                    tracing::info!("EduFlow AI initialized successfully");
                }
                Err(err) => {
                    tracing::error!("Failed to initialize app state: {err}");
                    return Err(Box::<dyn std::error::Error>::from(err));
                }
            }

            if let Some(window) = app.get_webview_window("main") {
                if let Some(state) = app_handle.try_state::<AppState>() {
                    let saved_theme = commands::settings::load_saved_window_theme(&state.app_data_dir);
                    commands::settings::apply_window_theme_native(&window, saved_theme);
                }
                if let Err(e) = window.show() {
                    tracing::warn!("window.show failed: {e}");
                }
                if let Err(e) = window.set_focus() {
                    tracing::warn!("window.set_focus failed: {e}");
                }
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if matches!(event, WindowEvent::CloseRequested { .. }) {
                if let Some(state) = window.try_state::<AppState>() {
                    persistence::mark_clean_exit(&state.app_data_dir);
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::health::health_check,
            commands::health::get_app_version,
            commands::storage::load_app_state,
            commands::storage::save_app_state,
            commands::storage::list_disk_backups,
            commands::storage::create_disk_backup,
            commands::storage::read_disk_backup,
            commands::storage::delete_disk_backup,
            commands::storage::load_session_state,
            commands::storage::save_session_state,
            commands::storage::mark_clean_exit,
            commands::storage::log_client_error,
            commands::storage::load_auth_config,
            commands::storage::save_auth_config,
            commands::storage::clear_auth_config,
            commands::institution::create_institution,
            commands::institution::get_institution,
            commands::institution::update_institution,
            commands::teachers::list_teachers,
            commands::teachers::create_teacher,
            commands::teachers::get_teacher,
            commands::teachers::delete_teacher,
            commands::groups::list_groups,
            commands::groups::create_group,
            commands::groups::get_group,
            commands::groups::delete_group,
            commands::subjects::list_subjects,
            commands::subjects::create_subject,
            commands::subjects::get_subject,
            commands::subjects::delete_subject,
            commands::rooms::list_rooms,
            commands::rooms::create_room,
            commands::rooms::get_room,
            commands::rooms::delete_room,
            commands::time_slots::list_time_slots,
            commands::time_slots::create_time_slot,
            commands::time_slots::delete_time_slot,
            commands::lessons::list_lessons,
            commands::lessons::create_lesson,
            commands::lessons::get_lesson,
            commands::lessons::delete_lesson,
            commands::timetable::list_timetables,
            commands::timetable::get_timetable,
            commands::timetable::get_timetable_entries,
            commands::timetable::create_timetable,
            commands::timetable::generate_timetable,
            commands::timetable::publish_timetable,
            commands::timetable::validate_for_export,
            commands::timetable::export_excel,
            commands::timetable::export_schedule_xlsx,
            commands::import::parse_excel_file,
            commands::import::parse_excel_bytes,
            commands::import::export_excel_template,
            commands::audit::run_ai_audit,
            commands::simulation::simulate_entry_move,
            commands::constraints::list_constraints,
            commands::constraints::create_constraint,
            commands::constraints::delete_constraint,
            commands::settings::get_settings,
            commands::settings::update_setting,
            commands::settings::set_window_theme,
        ])
        .run(tauri::generate_context!())
        .unwrap_or_else(|err| {
            eprintln!("[FATAL] Error while running EduFlow AI: {err}");
        });
}
