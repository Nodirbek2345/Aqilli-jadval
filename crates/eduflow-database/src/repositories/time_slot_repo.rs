use sqlx::SqlitePool;
use uuid::Uuid;
use eduflow_common::error::EduflowError;
use eduflow_domain::entities::time_slot::TimeSlot;

pub struct TimeSlotRepository<'a> { pub pool: &'a SqlitePool }

impl<'a> TimeSlotRepository<'a> {
    pub fn new(pool: &'a SqlitePool) -> Self { Self { pool } }
    pub async fn create(&self, _entity: &TimeSlot) -> Result<(), EduflowError> { Ok(()) }
    pub async fn list_by_institution(&self, _inst_id: Uuid) -> Result<Vec<TimeSlot>, EduflowError> { Ok(vec![]) }
    pub async fn delete(&self, _id: Uuid) -> Result<(), EduflowError> { Ok(()) }
}
