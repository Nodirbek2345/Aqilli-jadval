use sqlx::SqlitePool;
use uuid::Uuid;
use eduflow_common::error::EduflowError;
use eduflow_domain::entities::room::Room;

pub struct RoomRepository<'a> { pub pool: &'a SqlitePool }

impl<'a> RoomRepository<'a> {
    pub fn new(pool: &'a SqlitePool) -> Self { Self { pool } }
    pub async fn create(&self, _entity: &Room) -> Result<(), EduflowError> { Ok(()) }
    pub async fn get_by_id(&self, _id: Uuid) -> Result<Option<Room>, EduflowError> { Ok(None) }
    pub async fn update(&self, _entity: &Room) -> Result<(), EduflowError> { Ok(()) }
    pub async fn list_by_institution(&self, _inst_id: Uuid) -> Result<Vec<Room>, EduflowError> { Ok(vec![]) }
    pub async fn soft_delete(&self, _id: Uuid) -> Result<(), EduflowError> { Ok(()) }
}
