use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum DomainError {
    InvalidEntity(String),
    ConstraintViolation(String),
    SchedulingError(String),
    ConflictDetected(String),
    Unfeasible {
        reason: String,
        exhausted_domain: bool,
        rejected_candidate_count: usize,
        rejections_by_rule: Box<HashMap<String, usize>>,
        blocking_constraints: Vec<String>,
        affected_lessons: Vec<uuid::Uuid>,
        affected_teachers: Vec<uuid::Uuid>,
        affected_groups: Vec<uuid::Uuid>,
        affected_rooms: Vec<uuid::Uuid>,
        suggested_relaxations: Vec<String>,
    },
}
