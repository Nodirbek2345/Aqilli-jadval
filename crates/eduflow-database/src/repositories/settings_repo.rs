use sqlx::SqlitePool;
use uuid::Uuid;
use eduflow_common::error::EduflowError;
use eduflow_domain::entities::setting::Setting;

pub struct SettingsRepository<'a> { pub pool: &'a SqlitePool }

impl<'a> SettingsRepository<'a> {
    pub fn new(pool: &'a SqlitePool) -> Self { Self { pool } }
    pub async fn get_by_id(&self, _id: Uuid) -> Result<Option<Setting>, EduflowError> { Ok(None) }
    pub async fn get(&self, _key: &str) -> Result<Option<Setting>, EduflowError> { Ok(None) }
    pub async fn set(&self, _entity: &Setting) -> Result<(), EduflowError> { Ok(()) }
    pub async fn update(&self, _entity: &Setting) -> Result<(), EduflowError> { Ok(()) }
    pub async fn list_by_institution(&self, _inst_id: Uuid) -> Result<Vec<Setting>, EduflowError> { Ok(vec![]) }
    pub async fn list_by_category(&self, _category: &str) -> Result<Vec<Setting>, EduflowError> { Ok(vec![]) }
}
