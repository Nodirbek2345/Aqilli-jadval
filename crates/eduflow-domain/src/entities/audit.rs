use serde::{Deserialize, Serialize};
use uuid::Uuid;
use crate::entities::conflict::ConflictContext;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FactualAuditReport {
    pub hard_conflicts: i32,
    pub soft_violations: i32,
    pub quality_score: f64,
    pub room_utilization: f64,
    pub teacher_workload_balance: f64,
    pub conflict_details: Vec<ConflictContext>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SuggestedActionType {
    MoveLesson,
    SwapRoom,
    ChangeTeacher,
    ModifyConstraint,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SuggestedAction {
    pub action_type: SuggestedActionType,
    pub target_lesson_id: Option<Uuid>,
    pub new_room_id: Option<Uuid>,
    pub new_slot_id: Option<Uuid>,
    pub explanation: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AIExplanation {
    pub summary: String,
    pub key_issues: Vec<String>,
    pub positive_aspects: Vec<String>,
    pub suggested_actions: Vec<SuggestedAction>,
}
