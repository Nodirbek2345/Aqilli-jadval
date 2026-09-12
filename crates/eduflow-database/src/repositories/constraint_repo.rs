use sqlx::SqlitePool;
use uuid::Uuid;
use eduflow_common::error::EduflowError;
use eduflow_domain::entities::constraint::Constraint;

pub struct ConstraintRepository<'a> { pub pool: &'a SqlitePool }

impl<'a> ConstraintRepository<'a> {
    pub fn new(pool: &'a SqlitePool) -> Self { Self { pool } }
    pub async fn create(&self, _entity: &Constraint) -> Result<(), EduflowError> { Ok(()) }
    pub async fn get_by_id(&self, _id: Uuid) -> Result<Option<Constraint>, EduflowError> { Ok(None) }
    pub async fn update(&self, _entity: &Constraint) -> Result<(), EduflowError> { Ok(()) }
    pub async fn list_by_institution(&self, _inst_id: Uuid) -> Result<Vec<Constraint>, EduflowError> { Ok(vec![]) }
    pub async fn delete(&self, _id: Uuid) -> Result<(), EduflowError> { Ok(()) }
}
