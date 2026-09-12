#[tauri::command]
pub async fn health_check() -> Result<String, String> {
    Ok("EduFlow AI is running".to_string())
}

#[tauri::command]
pub async fn get_app_version() -> Result<String, String> {
    Ok(env!("CARGO_PKG_VERSION").to_string())
}
