use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DomainEvent {
    TeacherCreated { data: Value, timestamp: DateTime<Utc> },
    GroupCreated { data: Value, timestamp: DateTime<Utc> },
    SubjectCreated { data: Value, timestamp: DateTime<Utc> },
    RoomCreated { data: Value, timestamp: DateTime<Utc> },
    LessonCreated { data: Value, timestamp: DateTime<Utc> },
    TimetableGenerated { data: Value, timestamp: DateTime<Utc> },
    TimetablePublished { data: Value, timestamp: DateTime<Utc> },
    ConflictDetected { data: Value, timestamp: DateTime<Utc> },
    ConflictResolved { data: Value, timestamp: DateTime<Utc> },
}
