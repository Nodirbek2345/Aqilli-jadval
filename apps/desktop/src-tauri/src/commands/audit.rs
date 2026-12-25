use serde::Serialize;
use tauri::State;
use uuid::Uuid;
use crate::state::AppState;
use crate::error::AppError;
use crate::commands::timetable::{build_domain_from_snapshot, LiveScheduleSnapshot};
use std::collections::{HashMap, HashSet};

use eduflow_database::repositories::{
    timetable_repo::TimetableRepository,
    lesson_repo::LessonRepository,
    room_repo::RoomRepository,
    group_repo::GroupRepository,
    subject_repo::SubjectRepository,
    time_slot_repo::TimeSlotRepository,
};
use eduflow_constraints::rules::hard::*;
use eduflow_constraints::rules::soft::{
    BalancedThreePairDaysRule, GroupGapRule, MaxConsecutiveLessonsRule, RoomCapacityEfficiencyRule,
    RoomDistributionBalanceRule, SubjectSpreadRule, TeacherGapRule,
};
use eduflow_constraints::evaluator::{ConstraintRule, EvaluationResult};
use eduflow_scheduler::SchedulerContext;
use eduflow_constraints::scoring::ScoringEngine;

use eduflow_domain::entities::audit::FactualAuditReport;
use eduflow_domain::entities::conflict::ConflictContext;
use eduflow_ai::audit::generate_audit_explanation;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiAuditResult {
    pub quality: f64,
    pub hard_conflicts: i32,
    pub soft_violations: i32,
    pub conflicts: Vec<String>,
    pub explanation: Option<String>,
    pub summary: Option<String>,
    pub key_issues: Vec<String>,
    pub positive_aspects: Vec<String>,
}

#[tauri::command]
pub async fn run_ai_audit(
    timetable_id: Option<String>,
    api_key: Option<String>,
    snapshot: Option<LiveScheduleSnapshot>,
    state: State<'_, AppState>,
) -> Result<AiAuditResult, AppError> {
    let (
        entries,
        lessons,
        rooms,
        groups,
        subjects,
        time_slots,
        allow_consecutive_subjects,
        closed_days,
        teacher_unavail,
        subject_unavail,
        group_unavail,
        prefer_early_days,
    ) = if let Some(snap) = snapshot {
        let dom = build_domain_from_snapshot(&snap);
        (
            dom.entries,
            dom.lessons,
            dom.rooms,
            dom.groups,
            dom.subjects,
            dom.time_slots,
            dom.allow_consecutive_subjects,
            dom.closed_days,
            dom.teacher_unavailable,
            dom.subject_unavailable,
            dom.group_unavailable,
            dom.prefer_early_days,
        )
    } else {
        let raw_id = timetable_id
            .ok_or_else(|| AppError::Validation("Jadval ID yoki snapshot yuborilmadi".into()))?;
        let parsed_id = Uuid::parse_str(&raw_id)
            .map_err(|_| AppError::Validation("Noto'g'ri Timetable ID".into()))?;

        let repo = TimetableRepository::new(&state.pool);
        let timetable = repo
            .get_by_id(parsed_id)
            .await?
            .ok_or_else(|| AppError::not_found("Timetable not found"))?;
        let entries = repo.list_entries(parsed_id).await?;

        let inst_id = timetable.institution_id;
        let lessons = LessonRepository::new(&state.pool).list_by_institution(inst_id).await?;
        let rooms = RoomRepository::new(&state.pool).list_by_institution(inst_id).await?;
        let groups = GroupRepository::new(&state.pool).list_by_institution(inst_id).await?;
        let subjects = SubjectRepository::new(&state.pool).list_by_institution(inst_id).await?;
        let time_slots = TimeSlotRepository::new(&state.pool).list_by_institution(inst_id).await?;
        (
            entries,
            lessons,
            rooms,
            groups,
            subjects,
            time_slots,
            HashSet::new(),
            vec![],
            HashMap::new(),
            HashMap::new(),
            HashMap::new(),
            false,
        )
    };

    let mut lesson_map = HashMap::new();
    for l in &lessons { lesson_map.insert(l.id, l.clone()); }
    let mut room_map = HashMap::new();
    for r in &rooms { room_map.insert(r.id, r.clone()); }
    let mut group_map = HashMap::new();
    for g in &groups { group_map.insert(g.id, g.clone()); }
    let mut subject_map = HashMap::new();
    for s in &subjects { subject_map.insert(s.id, s.clone()); }
    let mut slot_map = HashMap::new();
    for ts in &time_slots { slot_map.insert(ts.id, ts.clone()); }
    let empty_unavail = HashMap::new();

    let hard_constraints: Vec<Box<dyn ConstraintRule>> = vec![
        Box::new(TeacherOverlapRule { lessons: lesson_map.clone(), time_slots: slot_map.clone() }),
        Box::new(GroupOverlapRule { lessons: lesson_map.clone(), time_slots: slot_map.clone() }),
        Box::new(RoomOverlapRule { lessons: lesson_map.clone(), time_slots: slot_map.clone() }),
        Box::new(RoomCapacityRule { lessons: lesson_map.clone(), rooms: room_map.clone(), groups: group_map.clone() }),
        Box::new(TeacherAvailabilityRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), unavailable_slots: teacher_unavail }),
        Box::new(GroupAvailabilityRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), unavailable_slots: group_unavail }),
        Box::new(RoomAvailabilityRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), unavailable_slots: empty_unavail }),
        Box::new(SpecialRoomRequirementRule { lessons: lesson_map.clone(), rooms: room_map.clone(), subjects: subject_map.clone() }),
        Box::new(SubjectAvailabilityRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), unavailable_slots: subject_unavail }),
    ];

    let active_days: Vec<eduflow_domain::value_objects::day_of_week::DayOfWeek> = [
        eduflow_domain::value_objects::day_of_week::DayOfWeek::Monday,
        eduflow_domain::value_objects::day_of_week::DayOfWeek::Tuesday,
        eduflow_domain::value_objects::day_of_week::DayOfWeek::Wednesday,
        eduflow_domain::value_objects::day_of_week::DayOfWeek::Thursday,
        eduflow_domain::value_objects::day_of_week::DayOfWeek::Friday,
        eduflow_domain::value_objects::day_of_week::DayOfWeek::Saturday,
    ]
    .into_iter()
    .filter(|d| !closed_days.contains(d))
    .collect();
    let soft_constraints: Vec<Box<dyn ConstraintRule>> = vec![
        Box::new(MaxConsecutiveLessonsRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), max_consecutive: 4, weight: 1.5 }),
        Box::new(TeacherGapRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), weight: 2.0 }),
        Box::new(GroupGapRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), weight: 2.5 }),
        Box::new(RoomCapacityEfficiencyRule { lessons: lesson_map.clone(), rooms: room_map.clone(), groups: group_map.clone(), weight: 0.5 }),
        Box::new(RoomDistributionBalanceRule { rooms: room_map.clone(), weight: 0.5 }),
        Box::new(SubjectSpreadRule { lessons: lesson_map.clone(), allow_consecutive_subjects, weight: 3.0 }),
        Box::new(BalancedThreePairDaysRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), active_days, target_per_day: 3, weight: 6.0 }),
    ];
    let _ = prefer_early_days;

    let total_rooms = rooms.len();
    let open_days = (6i32 - closed_days.len() as i32).max(1);
    let pairs_per_day = time_slots.len().max(1) as i32;
    let ctx = SchedulerContext {
        lessons,
        rooms,
        time_slots,
        hard_constraints,
        soft_constraints,
        soft_configs: vec![],
    };

    let score = ScoringEngine::calculate_score(&entries, &ctx.hard_constraints, &ctx.soft_constraints);

    let mut conflict_details: Vec<ConflictContext> = Vec::new();
    let mut conflict_strings: Vec<String> = Vec::new();
    let mut seen_keys: HashSet<String> = HashSet::new();

    for entry in &entries {
        for rule in &ctx.hard_constraints {
            if let EvaluationResult::HardViolation(c) = rule.evaluate(entry, &entries, &serde_json::Value::Null) {
                let key = format!("H|{}|{}", c.rule_id, c.description);
                if seen_keys.insert(key) {
                    conflict_strings.push(c.description.clone());
                    if conflict_details.len() < 25 {
                        conflict_details.push(c);
                    }
                }
            }
        }
    }
    if conflict_details.len() < 25 {
        for entry in &entries {
            for rule in &ctx.soft_constraints {
                if let EvaluationResult::SoftViolation(c) = rule.evaluate(entry, &entries, &serde_json::Value::Null) {
                    let key = format!("S|{}|{}", c.rule_id, c.description);
                    if seen_keys.insert(key) && conflict_details.len() < 25 {
                        conflict_details.push(c);
                    }
                }
            }
        }
    }

    let total_possible_room_slots = (total_rooms as i32 * open_days * pairs_per_day).max(1) as f64;
    let real_room_utilization = ((entries.len() as f64 / total_possible_room_slots) * 100.0).clamp(0.0, 100.0);

    let factual_report = FactualAuditReport {
        hard_conflicts: score.hard_conflicts_count as i32,
        soft_violations: score.soft_violations_count as i32,
        quality_score: score.overall_quality,
        room_utilization: real_room_utilization,
        teacher_workload_balance: score.teacher_balance_score,
        conflict_details,
    };

    let clean_key = api_key
        .map(|k| k.trim().to_string())
        .filter(|k| !k.is_empty());
    let ai_explanation = generate_audit_explanation(&factual_report, clean_key).await;

    let mut result = AiAuditResult {
        quality: score.overall_quality,
        hard_conflicts: score.hard_conflicts_count as i32,
        soft_violations: score.soft_violations_count as i32,
        conflicts: conflict_strings,
        explanation: None,
        summary: None,
        key_issues: vec![],
        positive_aspects: vec![],
    };

    if let Ok(exp) = ai_explanation {
        result.explanation = Some(exp.summary.clone());
        result.summary = Some(exp.summary);
        result.key_issues = exp.key_issues;
        result.positive_aspects = exp.positive_aspects;
    } else {
        result.explanation = Some(
            "Sun'iy intellekt xizmati mavjud emas. Deterministic baholash ko'rsatilmoqda.".to_string(),
        );
    }

    Ok(result)
}
