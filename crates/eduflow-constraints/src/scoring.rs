use eduflow_domain::entities::optimization::OptimizationResult;
use eduflow_domain::entities::timetable::TimetableEntry;
use crate::evaluator::{ConstraintRule, EvaluationResult};
use uuid::Uuid;

pub struct ScoringEngine;

impl ScoringEngine {
    pub fn calculate_score(
        timetable: &[TimetableEntry],
        hard_rules: &[Box<dyn ConstraintRule>],
        soft_rules: &[Box<dyn ConstraintRule>],
    ) -> OptimizationResult {
        let mut hard_conflicts = 0;
        let mut soft_violations = 0;
        let mut total_penalty = 0.0;
        
        let mut teacher_penalties = 0.0;
        let mut group_penalties = 0.0;
        let mut room_penalties = 0.0;
        let mut _subject_penalties = 0.0;

        for entry in timetable {
            // Hard Rules
            for rule in hard_rules {
                if let EvaluationResult::HardViolation(_) = rule.evaluate(entry, timetable, &serde_json::Value::Null) {
                    hard_conflicts += 1;
                }
            }

            // Soft Rules
            for rule in soft_rules {
                if let EvaluationResult::SoftViolation(context) = rule.evaluate(entry, timetable, &serde_json::Value::Null) {
                    soft_violations += 1;
                    
                    let penalty = context.penalty.unwrap_or(1.0);
                    total_penalty += penalty;
                    
                    match context.affected_resource {
                        Some(eduflow_domain::entities::conflict::ResourceType::Teacher) => teacher_penalties += penalty,
                        Some(eduflow_domain::entities::conflict::ResourceType::Group) => group_penalties += penalty,
                        Some(eduflow_domain::entities::conflict::ResourceType::Room) => room_penalties += penalty,
                        Some(eduflow_domain::entities::conflict::ResourceType::Subject) => _subject_penalties += penalty,
                        _ => {}
                    }
                }
            }
        }

        // We use an exponential decay for mapping arbitrary high penalties into a strictly 0-100 bounded quality score, 
        // avoiding arbitrary linear clamp multipliers which lose precision or fail for huge schedules.
        // score = 100 * e^(-penalty / scaling_factor)
        let scaling_factor = 100.0; 
        
        let teacher_balance_score = 100.0 * (-teacher_penalties / scaling_factor).exp();
        let group_balance_score = 100.0 * (-group_penalties / scaling_factor).exp();
        let room_utilization = 100.0 * (-room_penalties / scaling_factor).exp();
        
        let overall_quality = 100.0 * (-total_penalty / (scaling_factor * 2.0)).exp();

        OptimizationResult {
            timetable_id: Uuid::nil(), // Injected later by the caller if needed
            hard_conflicts_count: hard_conflicts,
            soft_violations_count: soft_violations,
            teacher_balance_score,
            group_balance_score,
            room_utilization,
            overall_quality,
        }
    }
}
