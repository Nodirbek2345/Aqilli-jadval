use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;
use crate::value_objects::day_of_week::DayOfWeek;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TimetableStatus {
    Draft,
    Optimizing,
    Review,
    Published,
    Archived,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Timetable {
    pub id: Uuid,
    pub institution_id: Uuid,
    pub name: String,
    pub academic_year: Option<String>,
    pub semester: Option<String>,
    pub status: TimetableStatus,
    pub version: i32,
    pub parent_version_id: Option<Uuid>,
    pub quality_score: Option<f64>,
    pub hard_conflicts: i32,
    pub soft_violations: i32,
    pub created_by: Option<Uuid>,
    pub published_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TimetableEntry {
    pub id: Uuid,
    pub timetable_id: Uuid,
    pub lesson_id: Uuid,
    pub room_id: Uuid,
    pub day_of_week: DayOfWeek,
    pub slot_id: Uuid,
    pub is_locked: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}
