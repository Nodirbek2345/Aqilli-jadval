use eduflow_domain::entities::timetable::TimetableEntry;

use serde::{Deserialize, Serialize};
use eduflow_domain::entities::conflict::ConflictContext;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum EvaluationResult {
    Valid,
    SoftViolation(ConflictContext),
    HardViolation(ConflictContext),
}

pub trait ConstraintRule: Send + Sync {
    fn evaluate(&self, entry: &TimetableEntry, timetable: &[TimetableEntry], args: &serde_json::Value) -> EvaluationResult;
}
