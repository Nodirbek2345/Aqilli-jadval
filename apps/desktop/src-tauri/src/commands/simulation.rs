use serde::Serialize;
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
use eduflow_scheduler::simulation::WhatIfSimulator;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SimulationResult {
    pub quality: f64,
    pub hard_conflicts: i32,
    pub soft_violations: i32,
    pub score_delta: f64,
}

#[tauri::command]
pub async fn simulate_entry_move(
    timetable_id: Uuid,
    entry_id: Uuid,
    new_room_id: Option<Uuid>,
    new_slot_id: Option<Uuid>,
    state: State<'_, AppState>,
) -> Result<SimulationResult, AppError> {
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
        Box::new(TeacherOverlapRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), group_slot_times: HashMap::new() }),
        Box::new(GroupOverlapRule { lessons: lesson_map.clone(), time_slots: slot_map.clone() }),
        Box::new(RoomOverlapRule { lessons: lesson_map.clone(), time_slots: slot_map.clone() }),
        Box::new(RoomCapacityRule { lessons: lesson_map.clone(), rooms: room_map.clone(), groups: group_map.clone() }),
        Box::new(TeacherAvailabilityRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), unavailable_slots: empty_unavail.clone() }),
        Box::new(GroupAvailabilityRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), unavailable_slots: empty_unavail.clone() }),
        Box::new(RoomAvailabilityRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), unavailable_slots: empty_unavail.clone() }),
        Box::new(SpecialRoomRequirementRule { lessons: lesson_map.clone(), rooms: room_map.clone(), subjects: subject_map.clone() }),
    ];

    let ctx = SchedulerContext { lessons, rooms, time_slots, hard_constraints, soft_constraints: vec![], soft_configs: vec![] };

    let current_score = eduflow_constraints::scoring::ScoringEngine::calculate_score(&entries, &ctx.hard_constraints, &ctx.soft_constraints);
    
    let new_score = WhatIfSimulator::simulate_move(&entries, &ctx, entry_id, new_room_id, new_slot_id)
        .map_err(|e| AppError::Internal(e))?;

    Ok(SimulationResult {
        quality: new_score.overall_quality,
        hard_conflicts: new_score.hard_conflicts_count as i32,
        soft_violations: new_score.soft_violations_count as i32,
        score_delta: new_score.overall_quality - current_score.overall_quality,
    })
}
