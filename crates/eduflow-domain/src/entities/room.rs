use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RoomType {
    General,
    Computer,
    Laboratory,
    Gym,
    Assembly,
    Other,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Room {
    pub id: Uuid,
    pub institution_id: Uuid,
    pub name: String,
    pub number: Option<String>,
    pub building: Option<String>,
    pub floor: Option<i32>,
    pub capacity: i32,
    pub room_type: RoomType,
    pub features: Vec<String>,
    pub is_active: bool,
    pub notes: Option<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub is_deleted: bool,
}
