pub mod simulation;

use eduflow_domain::entities::lesson::Lesson;
use eduflow_domain::entities::timetable::TimetableEntry;
use eduflow_domain::entities::room::Room;
use eduflow_domain::entities::time_slot::TimeSlot;
use eduflow_domain::value_objects::day_of_week::DayOfWeek;
use eduflow_domain::errors::DomainError;
use eduflow_constraints::evaluator::{ConstraintRule, EvaluationResult};
use uuid::Uuid;

use eduflow_domain::entities::optimization::SoftConstraintConfig;

pub struct SchedulerContext {
    pub lessons: Vec<Lesson>,
    pub rooms: Vec<Room>,
    pub time_slots: Vec<TimeSlot>,
    pub hard_constraints: Vec<Box<dyn ConstraintRule>>,
    pub soft_constraints: Vec<Box<dyn ConstraintRule>>,
    pub soft_configs: Vec<SoftConstraintConfig>,
}

pub struct SchedulingEngine;

impl SchedulingEngine {
    pub fn new() -> Self {
        Self
    }

    /// Generates an initial candidate timetable deterministically using a constructive heuristic.
    pub fn generate_initial_candidate(&self, ctx: &SchedulerContext) -> Result<Vec<TimetableEntry>, DomainError> {
        let mut timetable: Vec<TimetableEntry> = Vec::new();

        // Sort lessons by constraints/duration to prioritize hard-to-place lessons.
        // For deterministic behavior, we sort by ID or other stable metric.
        let mut sorted_lessons = ctx.lessons.clone();
        sorted_lessons.sort_by(|a, b| a.id.cmp(&b.id));

        for lesson in sorted_lessons {
            let mut placed = 0;
            while placed < lesson.hours_per_week {
                let mut placed_this_hour = false;
                let mut blocking_contexts: Vec<eduflow_domain::entities::conflict::ConflictContext> = Vec::new();

                let mut rejected_candidate_count = 0;
                let mut rejections_by_rule = std::collections::HashMap::new();

                // Simple chronological search: Day -> Slot -> Room
                'search: for day in [
                    DayOfWeek::Monday, DayOfWeek::Tuesday, DayOfWeek::Wednesday,
                    DayOfWeek::Thursday, DayOfWeek::Friday, DayOfWeek::Saturday
                ] {
                    for slot in &ctx.time_slots {
                        for room in &ctx.rooms {
                            let entry = TimetableEntry {
                                id: Uuid::new_v4(),
                                timetable_id: Uuid::nil(),
                                lesson_id: lesson.id,
                                room_id: room.id,
                                day_of_week: day,
                                slot_id: slot.id,
                                is_locked: false,
                                created_at: chrono::Utc::now(),
                                updated_at: chrono::Utc::now(),
                            };

                            let mut valid = true;
                            for rule in &ctx.hard_constraints {
                                if let EvaluationResult::HardViolation(context) = rule.evaluate(&entry, &timetable, &serde_json::Value::Null) {
                                    valid = false;
                                    rejected_candidate_count += 1;
                                    
                                    // Track frequency of rejections by rule
                                    *rejections_by_rule.entry(context.rule_id.clone()).or_insert(0) += 1;

                                    // Collect diagnostic info
                                    if !blocking_contexts.iter().any(|c: &eduflow_domain::entities::conflict::ConflictContext| c.rule_id == context.rule_id) {
                                        blocking_contexts.push(context);
                                    }
                                    break;
                                }
                            }

                            if valid {
                                timetable.push(entry);
                                placed_this_hour = true;
                                placed += 1;
                                break 'search;
                            }
                        }
                    }
                }

                if !placed_this_hour {
                    // Extract rich diagnostics from the last slot checked
                    let reasons: Vec<String> = blocking_contexts.iter().filter_map(|c| c.rejection_reason.clone()).collect();
                    let rules: Vec<String> = blocking_contexts.iter().map(|c| c.rule_id.clone()).collect();
                    
                    return Err(DomainError::Unfeasible {
                        reason: format!("Exhausted domain for lesson {}. No valid placement found. Core blockers: {:?}", lesson.id, reasons),
                        exhausted_domain: true,
                        rejected_candidate_count,
                        rejections_by_rule: Box::new(rejections_by_rule),
                        blocking_constraints: rules,
                        affected_lessons: vec![lesson.id],
                        affected_teachers: lesson.teacher_ids.clone(),
                        affected_groups: vec![lesson.group_id],
                        affected_rooms: vec![],
                        suggested_relaxations: vec!["Try removing hard constraints, relaxing availability, or adding resources.".to_string()],
                    });
                }
            }
        }

        Ok(timetable)
    }
}
