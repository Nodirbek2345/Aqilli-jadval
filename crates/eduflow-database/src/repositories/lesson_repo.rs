use sqlx::SqlitePool;
use uuid::Uuid;
use eduflow_common::error::EduflowError;
use eduflow_domain::entities::lesson::Lesson;

pub struct LessonRepository<'a> { pub pool: &'a SqlitePool }

impl<'a> LessonRepository<'a> {
    pub fn new(pool: &'a SqlitePool) -> Self { Self { pool } }
    pub async fn create(&self, _entity: &Lesson) -> Result<(), EduflowError> { Ok(()) }
    pub async fn get_by_id(&self, _id: Uuid) -> Result<Option<Lesson>, EduflowError> { Ok(None) }
    pub async fn update(&self, _entity: &Lesson) -> Result<(), EduflowError> { Ok(()) }
    pub async fn list_by_institution(&self, _inst_id: Uuid) -> Result<Vec<Lesson>, EduflowError> { Ok(vec![]) }
    pub async fn soft_delete(&self, _id: Uuid) -> Result<(), EduflowError> { Ok(()) }
}
