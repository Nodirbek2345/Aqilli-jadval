use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;
use crate::entities::subject::SubjectType;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub enum WorkloadMode {
    #[default]
    EachTeacherFull,
    SplitHours,
    PrimaryTeacher,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub enum TeachingMode {
    #[default]
    TeamTeaching,
    SplitTeaching,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Lesson {
    pub id: Uuid,
    pub institution_id: Uuid,
    pub subject_id: Uuid,
    pub teacher_ids: Vec<Uuid>,
    pub primary_teacher_id: Option<Uuid>,
    pub group_id: Uuid,
    pub preferred_room_id: Option<Uuid>,
    pub hours_per_week: i32,
    pub duration_slots: i32,
    pub lesson_type: SubjectType,
    pub workload_mode: WorkloadMode,
    pub teaching_mode: TeachingMode,
    pub notes: Option<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub is_deleted: bool,
}
