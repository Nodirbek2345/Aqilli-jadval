use serde::{Deserialize, Serialize};
use tauri::State;
use uuid::Uuid;
use crate::state::AppState;
use crate::error::AppError;
use std::collections::HashMap;

use eduflow_database::repositories::{
    timetable_repo::TimetableRepository,
    lesson_repo::LessonRepository,
    room_repo::RoomRepository,
    group_repo::GroupRepository,
    subject_repo::SubjectRepository,
    time_slot_repo::TimeSlotRepository,
};
use eduflow_constraints::rules::hard::*;
use eduflow_constraints::evaluator::ConstraintRule;
use eduflow_scheduler::SchedulerContext;
use eduflow_constraints::scoring::ScoringEngine;

use eduflow_domain::entities::audit::{FactualAuditReport, SuggestedAction};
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
    // Suggested actions could be mapped if needed
}

#[tauri::command]
pub async fn run_ai_audit(
    timetable_id: Uuid,
    api_key: Option<String>,
    state: State<'_, AppState>,
) -> Result<AiAuditResult, AppError> {
    let repo = TimetableRepository::new(&state.pool);
    let timetable = repo.get_by_id(timetable_id).await?.ok_or_else(|| AppError::not_found("Timetable not found"))?;
    let entries = repo.list_entries(timetable_id).await?;

    let inst_id = timetable.institution_id;
    let lessons = LessonRepository::new(&state.pool).list_by_institution(inst_id).await?;
    let rooms = RoomRepository::new(&state.pool).list_by_institution(inst_id).await?;
    let groups = GroupRepository::new(&state.pool).list_by_institution(inst_id).await?;
    let subjects = SubjectRepository::new(&state.pool).list_by_institution(inst_id).await?;
    let time_slots = TimeSlotRepository::new(&state.pool).list_by_institution(inst_id).await?;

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
        Box::new(TeacherAvailabilityRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), unavailable_slots: empty_unavail.clone() }),
        Box::new(GroupAvailabilityRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), unavailable_slots: empty_unavail.clone() }),
        Box::new(RoomAvailabilityRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), unavailable_slots: empty_unavail.clone() }),
        Box::new(SpecialRoomRequirementRule { lessons: lesson_map.clone(), rooms: room_map.clone(), subjects: subject_map.clone() }),
    ];

    let ctx = SchedulerContext { lessons, rooms, time_slots, hard_constraints, soft_constraints: vec![], soft_configs: vec![] };

    let score = ScoringEngine::calculate_score(&entries, &ctx.hard_constraints, &ctx.soft_constraints);

    // Build the deterministic Factual Audit Report
    let factual_report = FactualAuditReport {
        hard_conflicts: score.hard_conflicts_count as i32,
        soft_violations: score.soft_violations_count as i32,
        quality_score: score.overall_quality,
        room_utilization: 0.0, // TODO: calculate from room_time_utilization
        teacher_workload_balance: 0.0, // TODO: calculate from TeacherGapRule / etc
        conflict_details: vec![], // TODO: map score.hard_conflicts properly if needed
    };

    // Ask AI Provider for explanation
    let ai_explanation = generate_audit_explanation(&factual_report, api_key).await;

    let mut result = AiAuditResult {
        quality: score.overall_quality,
        hard_conflicts: score.hard_conflicts_count as i32,
        soft_violations: score.soft_violations_count as i32,
        conflicts: vec![], // mapped strings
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
        result.explanation = Some("Sun'iy intellekt xizmati mavjud emas. Deterministic baholash ko'rsatilmoqda.".to_string());
    }

    Ok(result)
}
