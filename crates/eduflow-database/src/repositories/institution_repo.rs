use sqlx::SqlitePool;
use uuid::Uuid;
use eduflow_common::error::EduflowError;

pub struct InstitutionRepository<'a> {
    pool: &'a SqlitePool,
}

impl<'a> InstitutionRepository<'a> {
    pub fn new(pool: &'a SqlitePool) -> Self { Self { pool } }
    pub async fn create(&self) -> Result<(), EduflowError> { Ok(()) }
    pub async fn get_by_id(&self, _id: Uuid) -> Result<(), EduflowError> { Ok(()) }
    pub async fn update(&self) -> Result<(), EduflowError> { Ok(()) }
    pub async fn list_all(&self) -> Result<(), EduflowError> { Ok(()) }
    pub async fn soft_delete(&self, _id: Uuid) -> Result<(), EduflowError> { Ok(()) }
}
