use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OptimizationResult {
    pub timetable_id: uuid::Uuid,
    pub hard_conflicts_count: i32,
    pub soft_violations_count: i32,
    pub teacher_balance_score: f64,
    pub group_balance_score: f64,
    pub room_utilization: f64,
    pub overall_quality: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TimetableScore {
    pub optimization_result: OptimizationResult,
    pub score_breakdown: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SoftConstraintConfig {
    pub id: Option<uuid::Uuid>,
    pub institution_id: uuid::Uuid,
    pub rule_name: String,
    pub enabled: bool,
    pub weight: f64,
    pub priority: i32,
    pub threshold: Option<f64>,
    pub parameters: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DistributionPattern {
    pub daily_counts: Vec<u8>,
    pub penalty: f64,
}
