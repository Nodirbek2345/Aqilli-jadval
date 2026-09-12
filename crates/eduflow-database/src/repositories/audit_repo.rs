use sqlx::SqlitePool;
use eduflow_common::error::EduflowError;

pub struct AuditRepository<'a> { pool: &'a SqlitePool }

impl<'a> AuditRepository<'a> {
    pub fn new(pool: &'a SqlitePool) -> Self { Self { pool } }
    pub async fn create(&self) -> Result<(), EduflowError> { Ok(()) }
    pub async fn list_recent(&self) -> Result<(), EduflowError> { Ok(()) }
}
