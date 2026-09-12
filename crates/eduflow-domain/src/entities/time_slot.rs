use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SlotType {
    Lesson,
    Break,
    Lunch,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TimeSlot {
    pub id: Uuid,
    pub institution_id: Uuid,
    pub slot_number: i32,
    pub start_time: String,
    pub end_time: String,
    pub slot_type: SlotType,
    pub label: Option<String>,
    pub created_at: DateTime<Utc>,
}
