use std::path::PathBuf;
use sqlx::SqlitePool;
use tauri::{AppHandle, Manager};

pub struct AppState {
    pub pool: SqlitePool,
    pub app_data_dir: PathBuf,
}

impl AppState {
    pub async fn new(app: &AppHandle) -> Result<Self, Box<dyn std::error::Error>> {
        let app_data_dir = app.path().app_data_dir()?;
        
        if !app_data_dir.exists() {
            std::fs::create_dir_all(&app_data_dir)?;
        }
        
        let pool = eduflow_database::pool::create_pool(&app_data_dir.join("eduflow.db").to_string_lossy()).await?;
        eduflow_database::migrations::run_migrations(&pool).await?;
        
        Ok(Self { pool, app_data_dir })
    }
}
