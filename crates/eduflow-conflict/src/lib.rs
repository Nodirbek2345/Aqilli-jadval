use eduflow_domain::entities::timetable::TimetableEntry;
use eduflow_domain::entities::conflict::{Conflict, Severity, ConflictStatus, ConflictType};
use eduflow_constraints::evaluator::{ConstraintRule, EvaluationResult};
use eduflow_scheduler::SchedulerContext;
use uuid::Uuid;
use chrono::Utc;

pub struct ConflictEngine;

impl ConflictEngine {
    pub fn new() -> Self {
        Self
    }

    pub fn audit(&self, timetable: &[TimetableEntry], ctx: &SchedulerContext) -> Vec<Conflict> {
        let mut conflicts = Vec::new();

        for entry in timetable {
            // Check hard constraints (CRITICAL)
            for rule in &ctx.hard_constraints {
                if let EvaluationResult::HardViolation(context) = rule.evaluate(entry, timetable, &serde_json::Value::Null) {
                    let conflict_type = if context.description.contains("Teacher") {
                        ConflictType::TeacherConflict
                    } else if context.description.contains("Room capacity") {
                        ConflictType::CapacityConflict
                    } else if context.description.contains("Group") {
                        ConflictType::GroupConflict
                    } else if context.description.contains("Room") {
                        ConflictType::RoomConflict
                    } else {
                        ConflictType::TeacherConflict
                    };

                    conflicts.push(Conflict {
                        id: Uuid::new_v4(),
                        timetable_id: entry.timetable_id,
                        rule_id: Some(context.rule_id.clone()),
                        conflict_type,
                        severity: context.severity,
                        lesson_ids: context.lesson_ids.clone(),
                        teacher_ids: context.teacher_ids.clone(),
                        group_id: context.group_id,
                        room_id: context.room_id,
                        day: context.day,
                        start_time: context.time_interval.map(|t| format!("{:02}:{:02}", t.start_minutes / 60, t.start_minutes % 60)),
                        end_time: context.time_interval.map(|t| format!("{:02}:{:02}", t.end_minutes / 60, t.end_minutes % 60)),
                        penalty: None,
                        description: context.description.clone(),
                        suggested_fix: context.suggested_action.clone(),
                        status: ConflictStatus::Open,
                        resolved_by: None,
                        resolved_at: None,
                        created_at: Utc::now(),
                    });
                }
            }

            // Check soft constraints (WARNING / INFO)
            for rule in &ctx.soft_constraints {
                if let EvaluationResult::SoftViolation(context) = rule.evaluate(entry, timetable, &serde_json::Value::Null) {
                    let conflict_type = if context.description.contains("gap") {
                        ConflictType::GapWarning
                    } else if context.description.contains("consecutive") {
                        ConflictType::WorkloadWarning
                    } else if context.description.contains("utilization") {
                        ConflictType::DistributionWarning
                    } else {
                        ConflictType::DistributionWarning
                    };

                    conflicts.push(Conflict {
                        id: Uuid::new_v4(),
                        timetable_id: entry.timetable_id,
                        rule_id: Some(context.rule_id.clone()),
                        conflict_type,
                        severity: context.severity,
                        lesson_ids: context.lesson_ids.clone(),
                        teacher_ids: context.teacher_ids.clone(),
                        group_id: context.group_id,
                        room_id: context.room_id,
                        day: context.day,
                        start_time: context.time_interval.map(|t| format!("{:02}:{:02}", t.start_minutes / 60, t.start_minutes % 60)),
                        end_time: context.time_interval.map(|t| format!("{:02}:{:02}", t.end_minutes / 60, t.end_minutes % 60)),
                        penalty: context.penalty,
                        description: context.description.clone(),
                        suggested_fix: context.suggested_action.clone(),
                        status: ConflictStatus::Open,
                        resolved_by: None,
                        resolved_at: None,
                        created_at: Utc::now(),
                    });
                }
            }
        }

        conflicts
    }
}
