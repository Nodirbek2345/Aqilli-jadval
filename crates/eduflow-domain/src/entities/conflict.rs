use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ConflictType {
    TeacherConflict,
    MultiTeacherConflict,
    GroupConflict,
    RoomConflict,
    CapacityConflict,
    TeacherAvailabilityConflict,
    GroupAvailabilityConflict,
    RoomAvailabilityConflict,
    DurationConflict,
    SpecialRoomConflict,
    WorkloadWarning,
    DistributionWarning,
    GapWarning,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ConflictStatus {
    Open,
    Resolved,
    Ignored,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Severity {
    Critical,
    Error,
    Warning,
    Info,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ResourceType {
    Teacher,
    Group,
    Room,
    TimeSlot,
    Subject,
    Lesson,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct TimeInterval {
    pub start_minutes: u16,
    pub end_minutes: u16,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConflictContext {
    pub rule_id: String,
    pub description: String,
    pub lesson_ids: Vec<Uuid>,
    pub teacher_ids: Vec<Uuid>,
    pub group_id: Option<Uuid>,
    pub room_id: Option<Uuid>,
    pub day: Option<crate::value_objects::day_of_week::DayOfWeek>,
    pub time_interval: Option<TimeInterval>,
    
    // Additional context
    pub candidate_slot_id: Option<Uuid>,
    pub conflicting_lesson_ids: Vec<Uuid>,
    pub conflicting_teacher_ids: Vec<Uuid>,
    pub conflicting_group_id: Option<Uuid>,
    pub conflicting_room_id: Option<Uuid>,

    pub severity: Severity,
    pub penalty: Option<f64>,

    // Diagnostics
    pub rejection_reason: Option<String>,
    pub affected_resource: Option<ResourceType>,

    // Actionable tip
    pub suggested_action: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Conflict {
    pub id: Uuid,
    pub timetable_id: Uuid,
    pub rule_id: Option<String>,
    pub conflict_type: ConflictType,
    pub severity: Severity,
    pub lesson_ids: Vec<Uuid>,
    pub teacher_ids: Vec<Uuid>,
    pub group_id: Option<Uuid>,
    pub room_id: Option<Uuid>,
    pub day: Option<crate::value_objects::day_of_week::DayOfWeek>,
    pub start_time: Option<String>,
    pub end_time: Option<String>,
    pub penalty: Option<f64>,
    pub description: String,
    pub suggested_fix: Option<String>,
    pub status: ConflictStatus,
    pub resolved_by: Option<Uuid>,
    pub resolved_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}
