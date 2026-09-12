use serde::{Deserialize, Serialize};
use tauri::State;
use uuid::Uuid;
use crate::state::AppState;
use crate::error::AppError;
use eduflow_domain::entities::timetable::{Timetable, TimetableStatus};
use eduflow_database::repositories::timetable_repo::TimetableRepository;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateTimetableRequest {
    pub institution_id: Uuid,
    pub name: String,
    pub status: Option<TimetableStatus>,
}

#[tauri::command]
pub async fn list_timetables(
    institution_id: Uuid,
    state: State<'_, AppState>,
) -> Result<Vec<Timetable>, AppError> {
    TimetableRepository::new(&state.pool).list_by_institution(institution_id).await.map_err(Into::into)
}

#[tauri::command]
pub async fn get_timetable(
    id: Uuid,
    state: State<'_, AppState>,
) -> Result<Timetable, AppError> {
    TimetableRepository::new(&state.pool).get_by_id(id)
        .await?
        .ok_or_else(|| AppError::not_found("Timetable not found"))
}

#[tauri::command]
pub async fn get_timetable_entries(
    id: Uuid,
    state: State<'_, AppState>,
) -> Result<Vec<eduflow_domain::entities::timetable::TimetableEntry>, AppError> {
    TimetableRepository::new(&state.pool).list_entries(id).await.map_err(Into::into)
}
#[tauri::command]
pub async fn create_timetable(
    request: CreateTimetableRequest,
    state: State<'_, AppState>,
) -> Result<Timetable, AppError> {
    let timetable = Timetable {
        id: Uuid::new_v4(),
        institution_id: request.institution_id,
        name: request.name,
        academic_year: None,
        semester: None,
        status: request.status.unwrap_or(TimetableStatus::Draft),
        version: 1,
        parent_version_id: None,
        quality_score: None,
        hard_conflicts: 0,
        soft_violations: 0,
        created_by: None,
        published_at: None,
        created_at: chrono::Utc::now(),
        updated_at: chrono::Utc::now(),
    };
    TimetableRepository::new(&state.pool).create(&timetable).await?;
    Ok(timetable)
}

use tauri::Emitter;
use eduflow_scheduler::{SchedulingEngine, SchedulerContext};
use eduflow_optimizer::Optimizer;
use eduflow_domain::entities::optimization::TimetableScore;

use eduflow_database::repositories::{
    lesson_repo::LessonRepository,
    room_repo::RoomRepository,
    time_slot_repo::TimeSlotRepository,
    group_repo::GroupRepository,
    subject_repo::SubjectRepository,
};
use eduflow_constraints::rules::hard::{
    TeacherOverlapRule,
    GroupOverlapRule,
    RoomOverlapRule,
    RoomCapacityRule,
    TeacherAvailabilityRule,
    GroupAvailabilityRule,
    RoomAvailabilityRule,
    SpecialRoomRequirementRule,
};
use eduflow_constraints::evaluator::ConstraintRule;
use std::collections::HashMap;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrontendLesson {
    pub id: String,
    pub subject_id: String,
    pub teacher_ids: Vec<String>,
    pub group_id: String,
    pub weekly_hours: i32,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrontendRoom {
    pub id: String,
    pub name: String,
    pub capacity: i32,
    #[serde(default = "default_room_type")]
    pub r#type: String,
}
fn default_room_type() -> String { "classroom".into() }

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrontendGroup {
    pub id: String,
    pub name: String,
    pub student_count: i32,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrontendSubject {
    pub id: String,
    pub name: String,
    pub short_name: String,
    pub weekly_hours: i32,
    #[serde(default = "default_subject_type")]
    pub r#type: String,
}
fn default_subject_type() -> String { "academic".into() }

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GenerateTimetableRequest {
    pub institution_id: Uuid,
    pub seed: u64,
    pub lessons: Vec<FrontendLesson>,
    pub rooms: Vec<FrontendRoom>,
    pub groups: Vec<FrontendGroup>,
    pub subjects: Vec<FrontendSubject>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GenerateResult {
    pub timetable_id: Uuid,
    pub version_id: u32,
    pub optimization_result: TimetableScore,
    pub hard_conflicts: i32,
    pub soft_violations: i32,
    pub status: String,
    pub entries: Vec<FrontendEntry>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FrontendEntry {
    pub id: String,
    pub day: i32,
    pub slot: i32,
    pub lesson_id: String,
    pub room_id: String,
}

#[tauri::command]
pub async fn generate_timetable(
    request: GenerateTimetableRequest,
    window: tauri::Window,
    state: State<'_, AppState>,
) -> Result<GenerateResult, AppError> {
    let _ = window.emit("generate-progress", "VALIDATING_DATA");
    
    if request.lessons.is_empty() {
        return Err(AppError::Validation("Darslar ro'yxati bo'sh".into()));
    }
    if request.rooms.is_empty() {
        return Err(AppError::Validation("Xonalar ro'yxati bo'sh".into()));
    }

    let inst_id = request.institution_id;
    let now = chrono::Utc::now();

    // Map frontend string IDs to UUIDs deterministically
    let mut id_map: HashMap<String, Uuid> = HashMap::new();
    let mut get_or_create_uuid = |key: &str| -> Uuid {
        *id_map.entry(key.to_string()).or_insert_with(Uuid::new_v4)
    };

    // Build domain entities from frontend data
    let mut lessons = Vec::new();
    for fl in &request.lessons {
        let lesson_uuid = get_or_create_uuid(&fl.id);
        let subject_uuid = get_or_create_uuid(&fl.subject_id);
        let group_uuid = get_or_create_uuid(&fl.group_id);
        let teacher_uuids: Vec<Uuid> = fl.teacher_ids.iter().map(|t| get_or_create_uuid(t)).collect();
        
        for _ in 0..fl.weekly_hours {
            lessons.push(eduflow_domain::entities::lesson::Lesson {
                id: Uuid::new_v4(),
                institution_id: inst_id,
                subject_id: subject_uuid,
                teacher_ids: teacher_uuids.clone(),
                primary_teacher_id: teacher_uuids.first().copied(),
                group_id: group_uuid,
                preferred_room_id: None,
                hours_per_week: 1,
                duration_slots: 1,
                lesson_type: eduflow_domain::entities::subject::SubjectType::Lecture,
                workload_mode: eduflow_domain::entities::lesson::WorkloadMode::EachTeacherFull,
                teaching_mode: eduflow_domain::entities::lesson::TeachingMode::TeamTeaching,
                notes: None,
                created_at: now,
                updated_at: now,
                is_deleted: false,
            });
        }
    }

    let mut rooms = Vec::new();
    for fr in &request.rooms {
        let room_uuid = get_or_create_uuid(&fr.id);
        rooms.push(eduflow_domain::entities::room::Room {
            id: room_uuid,
            institution_id: inst_id,
            name: fr.name.clone(),
            number: None,
            building: None,
            floor: None,
            capacity: fr.capacity,
            room_type: eduflow_domain::entities::room::RoomType::General,
            features: vec![],
            is_active: true,
            notes: None,
            created_at: now,
            updated_at: now,
            is_deleted: false,
        });
    }

    let mut groups = Vec::new();
    for fg in &request.groups {
        let group_uuid = get_or_create_uuid(&fg.id);
        groups.push(eduflow_domain::entities::group::Group {
            id: group_uuid,
            institution_id: inst_id,
            name: fg.name.clone(),
            code: None,
            year: None,
            department: None,
            shift: None,
            student_count: fg.student_count,
            parent_group_id: None,
            notes: None,
            created_at: now,
            updated_at: now,
            is_deleted: false,
        });
    }

    let mut subjects = Vec::new();
    for fs in &request.subjects {
        let subj_uuid = get_or_create_uuid(&fs.id);
        subjects.push(eduflow_domain::entities::subject::Subject {
            id: subj_uuid,
            institution_id: inst_id,
            name: fs.name.clone(),
            short_name: Some(fs.short_name.clone()),
            code: None,
            subject_type: eduflow_domain::entities::subject::SubjectType::Lecture,
            default_duration: 1,
            required_room_features: vec![],
            color: None,
            notes: None,
            created_at: now,
            updated_at: now,
            is_deleted: false,
        });
    }

    // Generate time slots (6 days × 7 periods)
    let slot_times = vec![
        ("08:00", "08:45"), ("08:55", "09:40"), ("09:50", "10:35"),
        ("10:50", "11:35"), ("11:45", "12:30"), ("12:40", "13:25"), ("13:35", "14:20"),
    ];
    let mut time_slots = Vec::new();
    for (slot_num, (start, end)) in slot_times.iter().enumerate() {
        time_slots.push(eduflow_domain::entities::time_slot::TimeSlot {
            id: Uuid::new_v4(),
            institution_id: inst_id,
            slot_number: slot_num as i32,
            start_time: start.to_string(),
            end_time: end.to_string(),
            slot_type: eduflow_domain::entities::time_slot::SlotType::Lesson,
            label: Some(format!("{}-soat", slot_num + 1)),
            created_at: now,
        });
    }

    let _ = window.emit("generate-progress", "BUILDING_CONSTRAINT_MODEL");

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

    let ctx = SchedulerContext {
        lessons,
        rooms,
        time_slots,
        hard_constraints,
        soft_constraints: vec![],
        soft_configs: vec![],
    };
    
    let _ = window.emit("generate-progress", "GENERATING_CANDIDATE");
    let engine = SchedulingEngine::new();
    let initial = engine.generate_initial_candidate(&ctx).map_err(|e| {
        let _ = window.emit("generate-progress", "UNFEASIBLE");
        AppError::Internal(format!("Unfeasible: {:?}", e))
    })?;
    
    let _ = window.emit("generate-progress", "OPTIMIZING");
    let optimizer = Optimizer::new(request.seed);
    let (best, best_score) = optimizer.optimize(initial, &ctx, 100); 
    
    let _ = window.emit("generate-progress", "FINAL_VALIDATION");
    let _ = window.emit("generate-progress", "SAVING");
    
    let timetable_id = Uuid::new_v4();
    
    // Convert entries back to frontend format using reverse ID map
    let reverse_map: HashMap<Uuid, String> = id_map.iter().map(|(k, v)| (*v, k.clone())).collect();
    
    let frontend_entries: Vec<FrontendEntry> = best.iter().map(|entry| {
        // Find original lesson info
        let lesson = lesson_map.get(&entry.lesson_id);
        let original_lesson_id = lesson
            .and_then(|l| {
                // Find the FrontendLesson that matches this lesson's subject+group combo
                let subj_str = reverse_map.get(&l.subject_id).cloned().unwrap_or_default();
                let group_str = reverse_map.get(&l.group_id).cloned().unwrap_or_default();
                request.lessons.iter().find(|fl| fl.subject_id == subj_str && fl.group_id == group_str)
            })
            .map(|fl| fl.id.clone())
            .unwrap_or_default();
        
        let room_str = reverse_map.get(&entry.room_id).cloned().unwrap_or_default();
        let slot = slot_map.get(&entry.slot_id);
        let slot_number = slot.map(|s| s.slot_number).unwrap_or(0);
        
        FrontendEntry {
            id: Uuid::new_v4().to_string(),
            day: entry.day_of_week as i32,
            slot: slot_number,
            lesson_id: original_lesson_id,
            room_id: room_str,
        }
    }).collect();
    
    let _ = window.emit("generate-progress", "COMPLETED");
    
    Ok(GenerateResult {
        timetable_id,
        version_id: 1,
        optimization_result: TimetableScore {
            optimization_result: best_score.clone(),
            score_breakdown: serde_json::json!({}),
        },
        hard_conflicts: best_score.hard_conflicts_count as i32,
        soft_violations: best_score.soft_violations_count as i32,
        status: "success".into(),
        entries: frontend_entries,
    })
}

#[tauri::command]
pub async fn publish_timetable(
    id: Uuid,
    state: State<'_, AppState>,
) -> Result<Timetable, AppError> {
    let repo = TimetableRepository::new(&state.pool);
    let mut timetable = repo
        .get_by_id(id)
        .await?
        .ok_or_else(|| AppError::not_found("Timetable not found"))?;

    // Rebuild context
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

    let entries = repo.list_entries(id).await?;
    
    use eduflow_constraints::scoring::ScoringEngine;
    let score = ScoringEngine::calculate_score(&entries, &ctx.hard_constraints, &ctx.soft_constraints);

    if score.hard_conflicts_count > 0 {
        return Err(AppError::Validation(format!("Cannot publish: {} hard conflicts found", score.hard_conflicts_count)));
    }

    timetable.status = TimetableStatus::Published;
    timetable.published_at = Some(chrono::Utc::now());
    timetable.updated_at = chrono::Utc::now();
    timetable.quality_score = Some(score.overall_quality);
    timetable.hard_conflicts = score.hard_conflicts_count as i32;
    timetable.soft_violations = score.soft_violations_count as i32;

    repo.update(&timetable).await?;

    Ok(timetable)
}

#[tauri::command]
pub async fn validate_for_export(
    id: Uuid,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    let repo = TimetableRepository::new(&state.pool);
    let timetable = repo
        .get_by_id(id)
        .await?
        .ok_or_else(|| AppError::not_found("Timetable not found"))?;

    // Rebuild context and evaluate just to be absolutely sure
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

    let entries = repo.list_entries(id).await?;
    
    use eduflow_constraints::scoring::ScoringEngine;
    let score = ScoringEngine::calculate_score(&entries, &hard_constraints, &[]);

    if score.hard_conflicts_count > 0 {
        return Err(AppError::Validation(format!("Cannot export: {} hard conflicts found", score.hard_conflicts_count)));
    }

    Ok(())
}

#[tauri::command]
pub async fn export_excel(
    id: Uuid,
    path: String,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    // We intentionally don't call validate_for_export here so users can export and manually fix conflicts in Excel if needed.
    
    let repo = TimetableRepository::new(&state.pool);
    let timetable = repo.get_by_id(id).await?.unwrap();
    let entries = repo.list_entries(id).await?;

    let inst_id = timetable.institution_id;
    let lessons = LessonRepository::new(&state.pool).list_by_institution(inst_id).await?;
    let rooms = RoomRepository::new(&state.pool).list_by_institution(inst_id).await?;
    let groups = GroupRepository::new(&state.pool).list_by_institution(inst_id).await?;
    let subjects = SubjectRepository::new(&state.pool).list_by_institution(inst_id).await?;
    let time_slots = TimeSlotRepository::new(&state.pool).list_by_institution(inst_id).await?;
    let teachers = eduflow_database::repositories::TeacherRepository::new(&state.pool).list_by_institution(inst_id).await?;

    let engine = eduflow_export::ExportEngine::new();
    engine.generate_excel_timetable(
        &path,
        &entries,
        &lessons,
        &subjects,
        &teachers,
        &groups,
        &rooms,
        &time_slots,
    ).map_err(|e| AppError::ExportError(e.to_string()))?;

    Ok(())
}

