use sqlx::SqlitePool;
use uuid::Uuid;
use eduflow_common::error::EduflowError;

pub struct ConflictRepository<'a> { pool: &'a SqlitePool }

impl<'a> ConflictRepository<'a> {
    pub fn new(pool: &'a SqlitePool) -> Self { Self { pool } }
    pub async fn create(&self) -> Result<(), EduflowError> { Ok(()) }
    pub async fn list_by_timetable(&self, _tb_id: Uuid) -> Result<(), EduflowError> { Ok(()) }
    pub async fn update_status(&self) -> Result<(), EduflowError> { Ok(()) }
    pub async fn create_batch(&self) -> Result<(), EduflowError> { Ok(()) }
}
