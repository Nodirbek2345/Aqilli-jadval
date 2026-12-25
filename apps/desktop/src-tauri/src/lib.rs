mod commands;
mod error;
mod state;

use state::AppState;
use tracing_subscriber::EnvFilter;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    dotenvy::dotenv().ok();
    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::from_default_env().add_directive("eduflow=debug".parse().unwrap()))
        .init();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            // Oynani majburiy ko'rsatish
            if let Some(window) = app.get_webview_window("main") {
                window.show().unwrap();
                window.set_focus().unwrap();
            }

            let app_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                // Initialize the app state
                let state_result = AppState::new(&app_handle).await;
                if let Ok(state) = state_result {
                    app_handle.manage(state);
                    tracing::info!("EduFlow AI initialized successfully");
                } else {
                    tracing::error!("Failed to initialize app state");
                }
            });
            Ok(())
        })
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![
            commands::health::health_check,
            commands::health::get_app_version,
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
        ])
        .run(tauri::generate_context!())
        .expect("error while running EduFlow AI");
}
