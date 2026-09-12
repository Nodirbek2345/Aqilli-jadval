#[derive(Debug, Clone)]
pub struct AppConfig {
    pub db_path: String,
    pub ai_provider: String,
    pub log_level: String,
    pub backup_dir: String,
}
