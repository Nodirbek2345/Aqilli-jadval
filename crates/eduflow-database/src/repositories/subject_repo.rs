use sqlx::SqlitePool;
use uuid::Uuid;
use eduflow_common::error::EduflowError;

pub struct SubjectRepository<'a> { pool: &'a SqlitePool }

impl<'a> SubjectRepository<'a> {
    pub fn new(pool: &'a SqlitePool) -> Self { Self { pool } }
    pub async fn create(&self) -> Result<(), EduflowError> { Ok(()) }
    pub async fn get_by_id(&self, _id: Uuid) -> Result<(), EduflowError> { Ok(()) }
    pub async fn update(&self) -> Result<(), EduflowError> { Ok(()) }
    pub async fn list_by_institution(&self, _inst_id: Uuid) -> Result<Vec<eduflow_domain::entities::subject::Subject>, EduflowError> { Ok(vec![]) }
    pub async fn soft_delete(&self, _id: Uuid) -> Result<(), EduflowError> { Ok(()) }
}
