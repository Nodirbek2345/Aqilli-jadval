use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;
use crate::value_objects::day_of_week::DayOfWeek;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TeacherAvailability {
    pub id: Uuid,
    pub teacher_id: Uuid,
    pub day_of_week: DayOfWeek,
    pub slot_id: Option<Uuid>,
    pub is_available: bool,
    pub reason: Option<String>,
    pub effective_from: Option<DateTime<Utc>>,
    pub effective_until: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}
