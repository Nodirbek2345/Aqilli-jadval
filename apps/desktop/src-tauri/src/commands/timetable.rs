use serde::{Deserialize, Serialize};
use tauri::State;
use uuid::Uuid;
use crate::state::AppState;
use crate::error::AppError;
use eduflow_domain::entities::timetable::{Timetable, TimetableEntry, TimetableStatus};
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
) -> Result<Vec<TimetableEntry>, AppError> {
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
use eduflow_scheduler::{ScheduleOptions, SchedulingEngine, SchedulerContext};
use eduflow_optimizer::Optimizer;
use eduflow_domain::entities::optimization::TimetableScore;
use eduflow_domain::value_objects::day_of_week::DayOfWeek;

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
    TeacherAvailabilityRule,
    TeacherGroupAvailabilityRule,
    GroupAvailabilityRule,
    SubjectAvailabilityRule,
};
use eduflow_constraints::rules::soft::{
    BalancedThreePairDaysRule,
    MaxConsecutiveLessonsRule,
    TeacherGapRule,
    GroupGapRule,
    SubjectSpreadRule,
};
use eduflow_constraints::evaluator::ConstraintRule;
use std::collections::{HashMap, HashSet};

/// Default 4 × 80-minute pairs (starting at 08:00, 10-minute breaks).
pub const DEFAULT_SLOT_TIMES: [(&str, &str); 4] = [
    ("08:00", "09:20"),
    ("09:30", "10:50"),
    ("11:00", "12:20"),
    ("12:30", "13:50"),
];

pub const ALL_WEEK_DAYS: [DayOfWeek; 6] = [
    DayOfWeek::Monday,
    DayOfWeek::Tuesday,
    DayOfWeek::Wednesday,
    DayOfWeek::Thursday,
    DayOfWeek::Friday,
    DayOfWeek::Saturday,
];

pub const TOTAL_WEEK_SLOTS: i32 = 6 * DEFAULT_SLOT_TIMES.len() as i32; // 24 para/week

pub fn rule_id_to_uz(rule_id: &str) -> &'static str {
    match rule_id {
        "teacher_overlap" => "O'qituvchi bandligi to'qnashuvi",
        "group_overlap" => "Guruh bandligi to'qnashuvi",
        "room_overlap" => "Xona bandligi to'qnashuvi",
        "room_capacity" => "Xona sig'imi yetarli emas",
        "teacher_availability" => "O'qituvchi bu kun/parada yopilgan",
        "group_availability" => "Bu hafta kuni/parasi yopilgan",
        "room_availability" => "Xona bo'sh emas",
        "subject_availability" => "Bu fan ushbu kun/parada yopilgan",
        "special_room" => "Maxsus xona talab qilinadi",
        _ => "Boshqa cheklov",
    }
}

pub fn parse_room_type(s: &str) -> eduflow_domain::entities::room::RoomType {
    match s.to_ascii_lowercase().as_str() {
        "lab" | "laboratory" => eduflow_domain::entities::room::RoomType::Laboratory,
        "computer" => eduflow_domain::entities::room::RoomType::Computer,
        "gym" => eduflow_domain::entities::room::RoomType::Gym,
        "assembly" => eduflow_domain::entities::room::RoomType::Assembly,
        "other" => eduflow_domain::entities::room::RoomType::Other,
        _ => eduflow_domain::entities::room::RoomType::General,
    }
}

pub fn parse_subject_type(s: &str) -> eduflow_domain::entities::subject::SubjectType {
    match s.to_ascii_lowercase().as_str() {
        "lab" => eduflow_domain::entities::subject::SubjectType::Lab,
        "elective" | "practice" => eduflow_domain::entities::subject::SubjectType::Practice,
        _ => eduflow_domain::entities::subject::SubjectType::Lecture,
    }
}

pub fn day_from_i32(day: i32) -> DayOfWeek {
    match day {
        0 => DayOfWeek::Monday,
        1 => DayOfWeek::Tuesday,
        2 => DayOfWeek::Wednesday,
        3 => DayOfWeek::Thursday,
        4 => DayOfWeek::Friday,
        5 => DayOfWeek::Saturday,
        _ => DayOfWeek::Sunday,
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrontendSlotTime {
    pub start: String,
    pub end: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BlockedEntitySlot {
    pub id: String,
    pub day: i32,
    pub slot: i32,
    #[serde(default)]
    pub shift: Option<i32>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BlockedTeacherGroupSlot {
    pub teacher_id: String,
    pub group_id: String,
    pub day: i32,
    pub slot: i32,
}

pub fn build_time_slots(
    inst_id: Uuid,
    now: chrono::DateTime<chrono::Utc>,
    custom_slots: &[FrontendSlotTime],
) -> Vec<eduflow_domain::entities::time_slot::TimeSlot> {
    if !custom_slots.is_empty() {
        return custom_slots
            .iter()
            .enumerate()
            .map(|(slot_num, st)| eduflow_domain::entities::time_slot::TimeSlot {
                id: Uuid::new_v4(),
                institution_id: inst_id,
                slot_number: slot_num as i32,
                start_time: st.start.clone(),
                end_time: st.end.clone(),
                slot_type: eduflow_domain::entities::time_slot::SlotType::Lesson,
                label: Some(format!("{}-para", slot_num + 1)),
                created_at: now,
            })
            .collect();
    }
    DEFAULT_SLOT_TIMES
        .iter()
        .enumerate()
        .map(|(slot_num, (start, end))| eduflow_domain::entities::time_slot::TimeSlot {
            id: Uuid::new_v4(),
            institution_id: inst_id,
            slot_number: slot_num as i32,
            start_time: start.to_string(),
            end_time: end.to_string(),
            slot_type: eduflow_domain::entities::time_slot::SlotType::Lesson,
            label: Some(format!("{}-para", slot_num + 1)),
            created_at: now,
        })
        .collect()
}

pub fn default_time_slots(inst_id: Uuid, now: chrono::DateTime<chrono::Utc>) -> Vec<eduflow_domain::entities::time_slot::TimeSlot> {
    build_time_slots(inst_id, now, &[])
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrontendTeacher {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrontendLesson {
    pub id: String,
    pub subject_id: String,
    pub teacher_ids: Vec<String>,
    pub group_id: String,
    pub weekly_hours: i32,
    #[serde(default)]
    pub is_split: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrontendRoom {
    pub id: String,
    pub name: String,
    pub capacity: i32,
    #[serde(default = "default_room_type")]
    pub r#type: String,
}
fn default_room_type() -> String { "classroom".into() }

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrontendGroup {
    pub id: String,
    pub name: String,
    pub student_count: i32,
    #[serde(default)]
    pub shift: Option<i32>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrontendSubject {
    pub id: String,
    pub name: String,
    pub short_name: String,
    #[allow(dead_code)]
    pub weekly_hours: i32,
    #[serde(default = "default_subject_type")]
    pub r#type: String,
}
fn default_subject_type() -> String { "academic".into() }

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrontendEntryInput {
    #[allow(dead_code)]
    pub id: String,
    pub day: i32,
    pub slot: i32,
    pub lesson_id: String,
    pub room_id: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveScheduleSnapshot {
    pub entries: Vec<FrontendEntryInput>,
    pub lessons: Vec<FrontendLesson>,
    #[serde(default)]
    pub teachers: Vec<FrontendTeacher>,
    pub groups: Vec<FrontendGroup>,
    pub rooms: Vec<FrontendRoom>,
    pub subjects: Vec<FrontendSubject>,
    #[serde(default)]
    pub consecutive_subject_ids: Vec<String>,
    #[serde(default)]
    pub slot_times: Vec<FrontendSlotTime>,
    #[serde(default)]
    pub group_slot_times: HashMap<String, Vec<FrontendSlotTime>>,
    #[serde(default)]
    pub closed_days: Vec<i32>,
    #[serde(default)]
    pub blocked_teacher_slots: Vec<BlockedEntitySlot>,
    #[serde(default)]
    pub blocked_teacher_group_slots: Vec<BlockedTeacherGroupSlot>,
    #[serde(default)]
    pub blocked_subject_slots: Vec<BlockedEntitySlot>,
    #[serde(default)]
    pub blocked_group_slots: Vec<BlockedEntitySlot>,
    #[serde(default)]
    pub prefer_early_days: Option<bool>,
}

pub struct DomainSnapshot {
    pub entries: Vec<TimetableEntry>,
    pub lessons: Vec<eduflow_domain::entities::lesson::Lesson>,
    pub subjects: Vec<eduflow_domain::entities::subject::Subject>,
    pub teachers: Vec<eduflow_domain::entities::teacher::Teacher>,
    pub groups: Vec<eduflow_domain::entities::group::Group>,
    pub rooms: Vec<eduflow_domain::entities::room::Room>,
    pub time_slots: Vec<eduflow_domain::entities::time_slot::TimeSlot>,
    pub group_slot_times: HashMap<Uuid, Vec<(i32, i32)>>,
    pub allow_consecutive_subjects: HashSet<Uuid>,
    pub closed_days: Vec<DayOfWeek>,
    pub teacher_unavailable: HashMap<Uuid, Vec<(DayOfWeek, Uuid)>>,
    pub teacher_group_unavailable: HashMap<(Uuid, Uuid), Vec<(DayOfWeek, Uuid)>>,
    pub subject_unavailable: HashMap<Uuid, Vec<(DayOfWeek, Uuid)>>,
    pub group_unavailable: HashMap<Uuid, Vec<(DayOfWeek, Uuid)>>,
    pub prefer_early_days: bool,
}

pub fn build_domain_from_snapshot(snapshot: &LiveScheduleSnapshot) -> DomainSnapshot {
    let inst_id = Uuid::nil();
    let now = chrono::Utc::now();

    let mut id_map: HashMap<String, Uuid> = HashMap::new();
    let mut get_uuid = |key: &str| -> Uuid {
        if key == "no-room" || key.is_empty() {
            return Uuid::nil();
        }
        *id_map.entry(key.to_string()).or_insert_with(Uuid::new_v4)
    };

    let subject_types: HashMap<&str, eduflow_domain::entities::subject::SubjectType> = snapshot
        .subjects
        .iter()
        .map(|fs| (fs.id.as_str(), parse_subject_type(&fs.r#type)))
        .collect();

    let subjects: Vec<_> = snapshot
        .subjects
        .iter()
        .map(|fs| eduflow_domain::entities::subject::Subject {
            id: get_uuid(&fs.id),
            institution_id: inst_id,
            name: fs.name.clone(),
            short_name: Some(fs.short_name.clone()),
            code: None,
            subject_type: parse_subject_type(&fs.r#type),
            default_duration: 1,
            required_room_features: vec![],
            color: None,
            notes: None,
            created_at: now,
            updated_at: now,
            is_deleted: false,
        })
        .collect();

    let teachers: Vec<_> = snapshot
        .teachers
        .iter()
        .map(|ft| eduflow_domain::entities::teacher::Teacher {
            id: get_uuid(&ft.id),
            institution_id: inst_id,
            full_name: ft.name.clone(),
            short_name: None,
            phone: None,
            email: None,
            department: None,
            min_hours_per_week: 0,
            max_hours_per_week: Some(36),
            preferred_days: vec![],
            notes: None,
            created_at: now,
            updated_at: now,
            is_deleted: false,
        })
        .collect();

    let groups: Vec<_> = snapshot
        .groups
        .iter()
        .map(|fg| eduflow_domain::entities::group::Group {
            id: get_uuid(&fg.id),
            institution_id: inst_id,
            name: fg.name.clone(),
            code: None,
            year: None,
            department: None,
            shift: Some(if fg.shift == Some(2) {
                eduflow_domain::entities::group::Shift::Afternoon
            } else {
                eduflow_domain::entities::group::Shift::Morning
            }),
            student_count: fg.student_count,
            parent_group_id: None,
            notes: None,
            created_at: now,
            updated_at: now,
            is_deleted: false,
        })
        .collect();

    let rooms: Vec<_> = snapshot
        .rooms
        .iter()
        .map(|fr| eduflow_domain::entities::room::Room {
            id: get_uuid(&fr.id),
            institution_id: inst_id,
            name: fr.name.clone(),
            number: None,
            building: None,
            floor: None,
            capacity: fr.capacity,
            room_type: parse_room_type(&fr.r#type),
            features: vec![],
            is_active: true,
            notes: None,
            created_at: now,
            updated_at: now,
            is_deleted: false,
        })
        .collect();

    let lessons: Vec<_> = snapshot
        .lessons
        .iter()
        .map(|fl| {
            let lesson_id = get_uuid(&fl.id);
            let subject_id = get_uuid(&fl.subject_id);
            let group_id = get_uuid(&fl.group_id);
            let teacher_ids: Vec<Uuid> = fl.teacher_ids.iter().map(|tid| get_uuid(tid)).collect();
            let lesson_type = subject_types
                .get(fl.subject_id.as_str())
                .copied()
                .unwrap_or(eduflow_domain::entities::subject::SubjectType::Lecture);

            eduflow_domain::entities::lesson::Lesson {
                id: lesson_id,
                institution_id: inst_id,
                subject_id,
                primary_teacher_id: teacher_ids.first().copied(),
                teacher_ids,
                group_id,
                preferred_room_id: None,
                hours_per_week: fl.weekly_hours.max(1),
                duration_slots: 1,
                lesson_type,
                workload_mode: eduflow_domain::entities::lesson::WorkloadMode::EachTeacherFull,
                teaching_mode: if fl.is_split {
                    eduflow_domain::entities::lesson::TeachingMode::SplitTeaching
                } else {
                    eduflow_domain::entities::lesson::TeachingMode::TeamTeaching
                },
                notes: None,
                created_at: now,
                updated_at: now,
                is_deleted: false,
            }
        })
        .collect();

    let time_slots = build_time_slots(inst_id, now, &snapshot.slot_times);
    let slot_id_by_num: HashMap<i32, Uuid> = time_slots.iter().map(|ts| (ts.slot_number, ts.id)).collect();

    let closed_days: Vec<DayOfWeek> = snapshot
        .closed_days
        .iter()
        .copied()
        .filter(|&d| (0..=5).contains(&d))
        .map(day_from_i32)
        .collect();

    let group_shift_by_id: HashMap<Uuid, i32> = groups
        .iter()
        .map(|g| {
            (
                g.id,
                if matches!(g.shift, Some(eduflow_domain::entities::group::Shift::Afternoon | eduflow_domain::entities::group::Shift::Evening)) {
                    2
                } else {
                    1
                },
            )
        })
        .collect();
    let mut teacher_unavailable: HashMap<Uuid, Vec<(DayOfWeek, Uuid)>> = HashMap::new();
    let mut teacher_group_unavailable: HashMap<(Uuid, Uuid), Vec<(DayOfWeek, Uuid)>> = HashMap::new();
    for bs in &snapshot.blocked_teacher_slots {
        if let (Some(&tid), Some(&sid)) = (id_map.get(&bs.id), slot_id_by_num.get(&bs.slot)) {
            if (0..=5).contains(&bs.day) {
                if let Some(sh) = bs.shift.filter(|&x| x == 1 || x == 2) {
                    for (&gid, &gsh) in &group_shift_by_id {
                        if gsh == sh {
                            teacher_group_unavailable.entry((tid, gid)).or_default().push((day_from_i32(bs.day), sid));
                        }
                    }
                } else {
                    teacher_unavailable.entry(tid).or_default().push((day_from_i32(bs.day), sid));
                }
            }
        }
    }

    for bs in &snapshot.blocked_teacher_group_slots {
        if let (Some(&tid), Some(&gid), Some(&sid)) = (
            id_map.get(&bs.teacher_id),
            id_map.get(&bs.group_id),
            slot_id_by_num.get(&bs.slot),
        ) {
            if (0..=5).contains(&bs.day) {
                teacher_group_unavailable.entry((tid, gid)).or_default().push((day_from_i32(bs.day), sid));
            }
        }
    }

    let mut subject_unavailable: HashMap<Uuid, Vec<(DayOfWeek, Uuid)>> = HashMap::new();
    for bs in &snapshot.blocked_subject_slots {
        if let (Some(&sub_id), Some(&sid)) = (id_map.get(&bs.id), slot_id_by_num.get(&bs.slot)) {
            if (0..=5).contains(&bs.day) {
                subject_unavailable.entry(sub_id).or_default().push((day_from_i32(bs.day), sid));
            }
        }
    }

    let mut group_unavailable: HashMap<Uuid, Vec<(DayOfWeek, Uuid)>> = HashMap::new();
    if !closed_days.is_empty() {
        for g in &groups {
            let list = group_unavailable.entry(g.id).or_default();
            for &cd in &closed_days {
                for ts in &time_slots {
                    list.push((cd, ts.id));
                }
            }
        }
    }

    for bs in &snapshot.blocked_group_slots {
        if let (Some(&gid), Some(&sid)) = (id_map.get(&bs.id), slot_id_by_num.get(&bs.slot)) {
            if (0..=5).contains(&bs.day) {
                group_unavailable.entry(gid).or_default().push((day_from_i32(bs.day), sid));
            }
        }
    }

    let entries: Vec<TimetableEntry> = snapshot
        .entries
        .iter()
        .filter_map(|fe| {
            let lesson_id = id_map.get(&fe.lesson_id).copied()?;
            let room_id = if fe.room_id == "no-room" || fe.room_id.is_empty() {
                Uuid::nil()
            } else {
                id_map.get(&fe.room_id).copied().unwrap_or(Uuid::nil())
            };
            let slot_id = slot_id_by_num.get(&fe.slot).copied().or_else(|| time_slots.first().map(|s| s.id))?;
            Some(TimetableEntry {
                id: Uuid::new_v4(),
                timetable_id: Uuid::nil(),
                lesson_id,
                room_id,
                day_of_week: day_from_i32(fe.day),
                slot_id,
                is_locked: false,
                created_at: now,
                updated_at: now,
            })
        })
        .collect();

    let allow_consecutive_subjects: HashSet<Uuid> = snapshot
        .consecutive_subject_ids
        .iter()
        .filter_map(|sid| id_map.get(sid).copied())
        .collect();

    let mut group_slot_times: HashMap<Uuid, Vec<(i32, i32)>> = HashMap::new();
    for (raw_gid, raw_slots) in &snapshot.group_slot_times {
        if let Some(&gid) = id_map.get(raw_gid) {
            let parsed: Vec<(i32, i32)> = raw_slots
                .iter()
                .filter_map(|st| {
                    let s = eduflow_constraints::rules::time_utils::parse_hhmm_minutes(&st.start)?;
                    let e = eduflow_constraints::rules::time_utils::parse_hhmm_minutes(&st.end)?;
                    if e > s { Some((s, e)) } else { None }
                })
                .collect();
            if !parsed.is_empty() {
                group_slot_times.insert(gid, parsed);
            }
        }
    }

    DomainSnapshot {
        entries,
        lessons,
        subjects,
        teachers,
        groups,
        rooms,
        time_slots,
        group_slot_times,
        allow_consecutive_subjects,
        closed_days,
        teacher_unavailable,
        teacher_group_unavailable,
        subject_unavailable,
        group_unavailable,
        prefer_early_days: snapshot.prefer_early_days.unwrap_or(true),
    }
}

pub fn split_individual_teacher_names(raw: &str) -> Vec<(String, String)> {
    let mut out = Vec::new();
    for part in raw.split(|c| c == ',' || c == ';' || c == '\n') {
        let trimmed = part.trim();
        if trimmed.is_empty() {
            continue;
        }
        let key = trimmed
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ")
            .to_lowercase();
        if key == "vakant" || key.is_empty() {
            continue;
        }
        if !out.iter().any(|(k, _)| k == &key) {
            out.push((key, trimmed.to_string()));
        }
    }
    out
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GenerateTimetableRequest {
    pub institution_id: Uuid,
    pub seed: u64,
    pub lessons: Vec<FrontendLesson>,
    #[serde(default)]
    pub teachers: Vec<FrontendTeacher>,
    #[serde(default)]
    pub rooms: Vec<FrontendRoom>,
    pub groups: Vec<FrontendGroup>,
    pub subjects: Vec<FrontendSubject>,
    #[serde(default)]
    pub consecutive_subject_ids: Vec<String>,
    #[serde(default)]
    pub slot_times: Vec<FrontendSlotTime>,
    #[serde(default)]
    pub group_slot_times: HashMap<String, Vec<FrontendSlotTime>>,
    #[serde(default)]
    pub closed_days: Vec<i32>,
    #[serde(default)]
    pub blocked_teacher_slots: Vec<BlockedEntitySlot>,
    #[serde(default)]
    pub blocked_teacher_group_slots: Vec<BlockedTeacherGroupSlot>,
    #[serde(default)]
    pub blocked_subject_slots: Vec<BlockedEntitySlot>,
    #[serde(default)]
    pub blocked_group_slots: Vec<BlockedEntitySlot>,
    #[serde(default)]
    pub prefer_early_days: Option<bool>,
    /// When false/omitted (default) and there are 4+ pairs per day, automatic scheduling fills
    /// only paras 1..3 so para 4 stays free for manual placement in the Editor.
    #[serde(default)]
    pub allow_fourth_para_auto: Option<bool>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FrontendUnplacedLesson {
    pub lesson_id: String,
    pub group_name: String,
    pub subject_name: String,
    pub count: usize,
    pub reason: String,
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
    pub unplaced_count: usize,
    pub unplaced_lessons: Vec<FrontendUnplacedLesson>,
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
    mut request: GenerateTimetableRequest,
    window: tauri::Window,
    _state: State<'_, AppState>,
) -> Result<GenerateResult, AppError> {
    let _ = window.emit("generate-progress", "VALIDATING_DATA");
    
    if request.lessons.is_empty() {
        return Err(AppError::Validation("Darslar ro'yxati bo'sh".into()));
    }

    // Rooms section removed: always schedule with an unlimited virtual room so room shortages,
    // room capacities, and room distribution rules never cause false failures or audit noise.
    request.rooms = vec![FrontendRoom {
        id: "no-room".to_string(),
        name: "".to_string(),
        capacity: 9999,
        r#type: "classroom".to_string(),
    }];

    // ── Minimal pre-flight checks (NO hard weekly para load cap, NO room blockers) ──
    let closed_day_set: HashSet<i32> = request
        .closed_days
        .iter()
        .copied()
        .filter(|&d| (0..=5).contains(&d))
        .collect();
    let open_days_count = 6i32 - closed_day_set.len() as i32;
    if open_days_count <= 0 {
        return Err(AppError::Validation("Kamida 1 ta hafta kuni ochiq bo'lishi kerak.".into()));
    }

    let seed = request.seed;
    let window_clone = window.clone();

    // Move CPU-heavy scheduling + optimization off the Tauri async runtime.
    let result = tauri::async_runtime::spawn_blocking(move || {
        let inst_id = request.institution_id;
        let now = chrono::Utc::now();

        let mut id_map: HashMap<String, Uuid> = HashMap::new();
        let mut get_or_create_uuid = |key: &str| -> Uuid {
            if key == "no-room" {
                id_map.insert(key.to_string(), Uuid::nil());
                return Uuid::nil();
            }
            *id_map.entry(key.to_string()).or_insert_with(Uuid::new_v4)
        };

        let subject_types: HashMap<&str, eduflow_domain::entities::subject::SubjectType> = request
            .subjects
            .iter()
            .map(|fs| (fs.id.as_str(), parse_subject_type(&fs.r#type)))
            .collect();

        // Build individual teacher UUIDs by normalized person name so composite rows like
        // "Yusupova S, Xalikova M" cannot clash in parallel with "Yusupova S" — and skip "Vakant".
        let mut teacher_row_to_uuids: HashMap<String, Vec<Uuid>> = HashMap::new();
        for ft in &request.teachers {
            let parts = split_individual_teacher_names(&ft.name);
            if parts.is_empty() {
                // Explicitly "Vakant" or blank: empty vec means no real teacher overlap check.
                if ft.name.trim().eq_ignore_ascii_case("vakant") {
                    teacher_row_to_uuids.insert(ft.id.clone(), vec![]);
                } else {
                    teacher_row_to_uuids.insert(ft.id.clone(), vec![get_or_create_uuid(&ft.id)]);
                }
            } else {
                let uuids: Vec<Uuid> = parts
                    .into_iter()
                    .map(|(norm_key, _)| get_or_create_uuid(&format!("__tname__:{norm_key}")))
                    .collect();
                teacher_row_to_uuids.insert(ft.id.clone(), uuids);
            }
        }

        let estimated_lessons: usize = request.lessons.iter().map(|fl| fl.weekly_hours.max(0) as usize).sum();
        let mut lessons = Vec::with_capacity(estimated_lessons);
        let mut lesson_origin_map: HashMap<Uuid, String> = HashMap::with_capacity(estimated_lessons);
        for fl in &request.lessons {
            let subject_uuid = get_or_create_uuid(&fl.subject_id);
            let group_uuid = get_or_create_uuid(&fl.group_id);
            let mut teacher_uuids: Vec<Uuid> = Vec::new();
            for t in &fl.teacher_ids {
                if let Some(mapped) = teacher_row_to_uuids.get(t) {
                    for &u in mapped {
                        if !teacher_uuids.contains(&u) {
                            teacher_uuids.push(u);
                        }
                    }
                } else {
                    let u = get_or_create_uuid(t);
                    if !teacher_uuids.contains(&u) {
                        teacher_uuids.push(u);
                    }
                }
            }
            let lesson_type = subject_types
                .get(fl.subject_id.as_str())
                .copied()
                .unwrap_or(eduflow_domain::entities::subject::SubjectType::Lecture);

            for _ in 0..fl.weekly_hours.max(0) {
                if fl.is_split && teacher_uuids.len() > 1 {
                    for teacher_id in &teacher_uuids {
                        let domain_id = Uuid::new_v4();
                        lesson_origin_map.insert(domain_id, fl.id.clone());
                        lessons.push(eduflow_domain::entities::lesson::Lesson {
                            id: domain_id,
                            institution_id: inst_id,
                            subject_id: subject_uuid,
                            teacher_ids: vec![*teacher_id],
                            primary_teacher_id: Some(*teacher_id),
                            group_id: group_uuid,
                            preferred_room_id: None,
                            hours_per_week: 1,
                            duration_slots: 1,
                            lesson_type,
                            workload_mode: eduflow_domain::entities::lesson::WorkloadMode::EachTeacherFull,
                            teaching_mode: eduflow_domain::entities::lesson::TeachingMode::SplitTeaching,
                            notes: None,
                            created_at: now,
                            updated_at: now,
                            is_deleted: false,
                        });
                    }
                } else {
                    let domain_id = Uuid::new_v4();
                    lesson_origin_map.insert(domain_id, fl.id.clone());
                    lessons.push(eduflow_domain::entities::lesson::Lesson {
                        id: domain_id,
                        institution_id: inst_id,
                        subject_id: subject_uuid,
                        teacher_ids: teacher_uuids.clone(),
                        primary_teacher_id: teacher_uuids.first().copied(),
                        group_id: group_uuid,
                        preferred_room_id: None,
                        hours_per_week: 1,
                        duration_slots: 1,
                        lesson_type,
                        workload_mode: eduflow_domain::entities::lesson::WorkloadMode::EachTeacherFull,
                        teaching_mode: eduflow_domain::entities::lesson::TeachingMode::TeamTeaching,
                        notes: None,
                        created_at: now,
                        updated_at: now,
                        is_deleted: false,
                    });
                }
            }
        }

        let mut rooms = Vec::with_capacity(request.rooms.len());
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
                room_type: parse_room_type(&fr.r#type),
                features: vec![],
                is_active: true,
                notes: None,
                created_at: now,
                updated_at: now,
                is_deleted: false,
            });
        }

        let mut groups = Vec::with_capacity(request.groups.len());
        for fg in &request.groups {
            let group_uuid = get_or_create_uuid(&fg.id);
            groups.push(eduflow_domain::entities::group::Group {
                id: group_uuid,
                institution_id: inst_id,
                name: fg.name.clone(),
                code: None,
                year: None,
                department: None,
                shift: Some(if fg.shift == Some(2) {
                    eduflow_domain::entities::group::Shift::Afternoon
                } else {
                    eduflow_domain::entities::group::Shift::Morning
                }),
                student_count: fg.student_count,
                parent_group_id: None,
                notes: None,
                created_at: now,
                updated_at: now,
                is_deleted: false,
            });
        }

        let mut subjects = Vec::with_capacity(request.subjects.len());
        for fs in &request.subjects {
            let subj_uuid = get_or_create_uuid(&fs.id);
            subjects.push(eduflow_domain::entities::subject::Subject {
                id: subj_uuid,
                institution_id: inst_id,
                name: fs.name.clone(),
                short_name: Some(fs.short_name.clone()),
                code: None,
                subject_type: parse_subject_type(&fs.r#type),
                default_duration: 1,
                required_room_features: vec![],
                color: None,
                notes: None,
                created_at: now,
                updated_at: now,
                is_deleted: false,
            });
        }

        let time_slots = build_time_slots(inst_id, now, &request.slot_times);

        let _ = window_clone.emit("generate-progress", "BUILDING_CONSTRAINT_MODEL");

        let mut lesson_map = HashMap::new();
        for l in &lessons { lesson_map.insert(l.id, l.clone()); }
        let mut room_map = HashMap::new();
        for r in &rooms { room_map.insert(r.id, r.clone()); }
        let mut group_map = HashMap::new();
        for g in &groups { group_map.insert(g.id, g.clone()); }
        let mut subject_map = HashMap::new();
        for s in &subjects { subject_map.insert(s.id, s.clone()); }
        let mut slot_map = HashMap::new();
        let mut slot_id_by_num = HashMap::new();
        for ts in &time_slots {
            slot_map.insert(ts.id, ts.clone());
            slot_id_by_num.insert(ts.slot_number, ts.id);
        }

        // Default to smart mode: fill 1..3-para FIRST, and automatically overflow ONLY excess paras to 4-para.
        let allow_fourth_para_auto = request.allow_fourth_para_auto.unwrap_or(true);
        let max_auto_pairs_per_day = if !allow_fourth_para_auto && time_slots.len() > 3 {
            Some(3)
        } else {
            None
        };
        let mut auto_time_slots = time_slots.clone();
        auto_time_slots.sort_by_key(|s| (s.slot_number, s.id));
        if let Some(max_p) = max_auto_pairs_per_day {
            if auto_time_slots.len() > max_p {
                auto_time_slots.truncate(max_p);
            }
        }

        let closed_days: Vec<DayOfWeek> = request
            .closed_days
            .iter()
            .copied()
            .filter(|&d| (0..=5).contains(&d))
            .map(day_from_i32)
            .collect();
        let active_days: Vec<DayOfWeek> = ALL_WEEK_DAYS
            .iter()
            .copied()
            .filter(|d| !closed_days.contains(d))
            .collect();
        let prefer_early_days = request.prefer_early_days.unwrap_or(true);

        let group_shift_by_id: HashMap<Uuid, i32> = groups
            .iter()
            .map(|g| {
                (
                    g.id,
                    if matches!(g.shift, Some(eduflow_domain::entities::group::Shift::Afternoon | eduflow_domain::entities::group::Shift::Evening)) {
                        2
                    } else {
                        1
                    },
                )
            })
            .collect();
        let mut teacher_unavailable: HashMap<Uuid, Vec<(DayOfWeek, Uuid)>> = HashMap::new();
        let mut teacher_group_unavailable: HashMap<(Uuid, Uuid), Vec<(DayOfWeek, Uuid)>> = HashMap::new();
        for bs in &request.blocked_teacher_slots {
            if let Some(&sid) = slot_id_by_num.get(&bs.slot) {
                if (0..=5).contains(&bs.day) {
                    let tids: Vec<Uuid> = if let Some(mapped) = teacher_row_to_uuids.get(&bs.id) {
                        mapped.clone()
                    } else if let Some(&tid) = id_map.get(&bs.id) {
                        vec![tid]
                    } else {
                        vec![]
                    };
                    if let Some(sh) = bs.shift.filter(|&x| x == 1 || x == 2) {
                        for tid in tids {
                            for (&gid, &gsh) in &group_shift_by_id {
                                if gsh == sh {
                                    teacher_group_unavailable.entry((tid, gid)).or_default().push((day_from_i32(bs.day), sid));
                                }
                            }
                        }
                    } else {
                        for tid in tids {
                            teacher_unavailable.entry(tid).or_default().push((day_from_i32(bs.day), sid));
                        }
                    }
                }
            }
        }

        for bs in &request.blocked_teacher_group_slots {
            if let (Some(&gid), Some(&sid)) = (id_map.get(&bs.group_id), slot_id_by_num.get(&bs.slot)) {
                if (0..=5).contains(&bs.day) {
                    if let Some(mapped) = teacher_row_to_uuids.get(&bs.teacher_id) {
                        for &tid in mapped {
                            teacher_group_unavailable.entry((tid, gid)).or_default().push((day_from_i32(bs.day), sid));
                        }
                    } else if let Some(&tid) = id_map.get(&bs.teacher_id) {
                        teacher_group_unavailable.entry((tid, gid)).or_default().push((day_from_i32(bs.day), sid));
                    }
                }
            }
        }

        let mut subject_unavailable: HashMap<Uuid, Vec<(DayOfWeek, Uuid)>> = HashMap::new();
        let mut subject_shift_unavailable: HashMap<(Uuid, i32), Vec<(DayOfWeek, Uuid)>> = HashMap::new();
        for bs in &request.blocked_subject_slots {
            if let (Some(&sub_id), Some(&sid)) = (id_map.get(&bs.id), slot_id_by_num.get(&bs.slot)) {
                if (0..=5).contains(&bs.day) {
                    if let Some(sh) = bs.shift.filter(|&x| x == 1 || x == 2) {
                        subject_shift_unavailable.entry((sub_id, sh)).or_default().push((day_from_i32(bs.day), sid));
                    } else {
                        subject_unavailable.entry(sub_id).or_default().push((day_from_i32(bs.day), sid));
                    }
                }
            }
        }

        let mut group_unavailable: HashMap<Uuid, Vec<(DayOfWeek, Uuid)>> = HashMap::new();
        if !closed_days.is_empty() {
            for g in &groups {
                let list = group_unavailable.entry(g.id).or_default();
                for &cd in &closed_days {
                    for ts in &time_slots {
                        list.push((cd, ts.id));
                    }
                }
            }
        }

        for bs in &request.blocked_group_slots {
            if let (Some(&gid), Some(&sid)) = (id_map.get(&bs.id), slot_id_by_num.get(&bs.slot)) {
                if (0..=5).contains(&bs.day) {
                    group_unavailable.entry(gid).or_default().push((day_from_i32(bs.day), sid));
                }
            }
        }

        let mut group_slot_times: HashMap<Uuid, Vec<(i32, i32)>> = HashMap::new();
        for (raw_gid, raw_slots) in &request.group_slot_times {
            if let Some(&gid) = id_map.get(raw_gid) {
                let parsed: Vec<(i32, i32)> = raw_slots
                    .iter()
                    .filter_map(|st| {
                        let s = eduflow_constraints::rules::time_utils::parse_hhmm_minutes(&st.start)?;
                        let e = eduflow_constraints::rules::time_utils::parse_hhmm_minutes(&st.end)?;
                        if e > s { Some((s, e)) } else { None }
                    })
                    .collect();
                if !parsed.is_empty() {
                    group_slot_times.insert(gid, parsed);
                }
            }
        }

        // Prevent placing lessons past a group's own configured pair count (e.g. custom 2-para group).
        for g in &groups {
            if let Some(gs) = group_slot_times.get(&g.id) {
                if gs.len() < time_slots.len() {
                    let list = group_unavailable.entry(g.id).or_default();
                    for &d in &active_days {
                        for ts in &time_slots {
                            if (ts.slot_number as usize) >= gs.len() {
                                list.push((d, ts.id));
                            }
                        }
                    }
                }
            }
        }

        struct SubjectShiftAvailabilityRule {
            lessons: HashMap<Uuid, eduflow_domain::entities::lesson::Lesson>,
            group_shifts: HashMap<Uuid, i32>,
            unavailable: HashMap<(Uuid, i32), Vec<(DayOfWeek, Uuid)>>,
        }
        impl ConstraintRule for SubjectShiftAvailabilityRule {
            fn evaluate(
                &self,
                entry: &TimetableEntry,
                _timetable: &[TimetableEntry],
                _args: &serde_json::Value,
            ) -> eduflow_constraints::evaluator::EvaluationResult {
                if let Some(l) = self.lessons.get(&entry.lesson_id) {
                    let sh = self.group_shifts.get(&l.group_id).copied().unwrap_or(1);
                    if let Some(list) = self.unavailable.get(&(l.subject_id, sh)) {
                        if list.iter().any(|(d, sid)| *d == entry.day_of_week && *sid == entry.slot_id) {
                            return eduflow_constraints::evaluator::EvaluationResult::HardViolation(
                                eduflow_domain::entities::conflict::ConflictContext {
                                    rule_id: "subject_availability".into(),
                                    description: format!("Subject {} blocked for shift {}", l.subject_id, sh),
                                    lesson_ids: vec![entry.lesson_id],
                                    teacher_ids: vec![],
                                    group_id: Some(l.group_id),
                                    room_id: None,
                                    day: Some(entry.day_of_week),
                                    time_interval: None,
                                    candidate_slot_id: Some(entry.slot_id),
                                    conflicting_lesson_ids: vec![],
                                    conflicting_teacher_ids: vec![],
                                    conflicting_group_id: None,
                                    conflicting_room_id: None,
                                    severity: eduflow_domain::entities::conflict::Severity::Critical,
                                    penalty: None,
                                    rejection_reason: Some("Subject unavailable for shift".into()),
                                    affected_resource: Some(eduflow_domain::entities::conflict::ResourceType::Subject),
                                    suggested_action: Some("Choose an open slot for this shift.".into()),
                                },
                            );
                        }
                    }
                }
                eduflow_constraints::evaluator::EvaluationResult::Valid
            }
        }

        // Room-free scheduling: no room overlap, capacity, or room distribution bottlenecks.
        let mut hard_constraints: Vec<Box<dyn ConstraintRule>> = vec![
            Box::new(TeacherOverlapRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), group_slot_times: group_slot_times.clone() }),
            Box::new(GroupOverlapRule { lessons: lesson_map.clone(), time_slots: slot_map.clone() }),
            Box::new(TeacherAvailabilityRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), unavailable_slots: teacher_unavailable }),
            Box::new(TeacherGroupAvailabilityRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), unavailable_slots: teacher_group_unavailable }),
            Box::new(GroupAvailabilityRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), unavailable_slots: group_unavailable }),
            Box::new(SubjectAvailabilityRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), unavailable_slots: subject_unavailable }),
        ];
        if !subject_shift_unavailable.is_empty() {
            hard_constraints.push(Box::new(SubjectShiftAvailabilityRule {
                lessons: lesson_map.clone(),
                group_shifts: group_shift_by_id,
                unavailable: subject_shift_unavailable,
            }));
        }

        let allow_consecutive_subjects: HashSet<Uuid> = request
            .consecutive_subject_ids
            .iter()
            .filter_map(|sid| id_map.get(sid).copied())
            .collect();

        let soft_constraints: Vec<Box<dyn ConstraintRule>> = vec![
            Box::new(MaxConsecutiveLessonsRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), max_consecutive: 3, weight: 1.5, group_slot_times: group_slot_times.clone() }),
            Box::new(TeacherGapRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), weight: 2.0, group_slot_times: group_slot_times.clone() }),
            Box::new(GroupGapRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), weight: 3.5 }),
            Box::new(SubjectSpreadRule { lessons: lesson_map.clone(), allow_consecutive_subjects, weight: 3.5 }),
            Box::new(BalancedThreePairDaysRule {
                lessons: lesson_map.clone(),
                time_slots: slot_map.clone(),
                active_days: active_days.clone(),
                target_per_day: 3,
                weight: 8.0,
            }),
        ];

        let ctx = SchedulerContext {
            lessons,
            rooms,
            time_slots: auto_time_slots,
            hard_constraints,
            soft_constraints,
            soft_configs: vec![],
        };

        let sched_opts = ScheduleOptions {
            closed_days,
            prefer_early_days,
            max_auto_pairs_per_day,
            group_slot_times,
        };
        
        let _ = window_clone.emit("generate-progress", "GENERATING_CANDIDATE");
        let engine = SchedulingEngine::new();
        let (initial, unplaced_domain_ids) = engine
            .generate_best_effort_candidate_with_options(&ctx, &sched_opts)
            .map_err(|e| {
                let _ = window_clone.emit("generate-progress", "UNFEASIBLE");
                let msg = match e {
                    eduflow_domain::errors::DomainError::Unfeasible {
                        affected_lessons,
                        affected_groups,
                        rejections_by_rule,
                        ..
                    } => {
                        let subj_name = affected_lessons
                            .first()
                            .and_then(|lid| lesson_map.get(lid))
                            .and_then(|l| subject_map.get(&l.subject_id))
                            .map(|s| s.name.as_str())
                            .unwrap_or("Noma'lum fan");
                        let group_name = affected_groups
                            .first()
                            .and_then(|gid| group_map.get(gid))
                            .map(|g| g.name.as_str())
                            .unwrap_or("Noma'lum guruh");

                        let mut top_rules: Vec<(&String, &usize)> = rejections_by_rule.iter().collect();
                        top_rules.sort_by(|a, b| b.1.cmp(a.1));
                        let reasons = top_rules
                            .into_iter()
                            .take(3)
                            .map(|(k, v)| format!("{} ({} marta)", rule_id_to_uz(k), v))
                            .collect::<Vec<_>>()
                            .join(", ");

                        format!(
                            "Jadval tuzish imkonsiz (Unfeasible): \"{}\" — {} darsi uchun bo'sh joy topilmadi. Asosiy sabablar: {}.",
                            subj_name,
                            group_name,
                            if reasons.is_empty() { "bo'sh slot qolmagan".to_string() } else { reasons }
                        )
                    }
                    other => format!("Jadval tuzib bo'lmadi (Unfeasible): {:?}", other),
                };
                AppError::Internal(msg)
            })?;

        let unplaced_count = unplaced_domain_ids.len();
        let grid_capacity = active_days.len() * ctx.time_slots.len();
        let mut group_placed_counts: HashMap<Uuid, usize> = HashMap::new();
        let mut group_subject_placed_counts: HashMap<(Uuid, Uuid), usize> = HashMap::new();
        for e in &initial {
            if let Some(l) = lesson_map.get(&e.lesson_id) {
                *group_placed_counts.entry(l.group_id).or_insert(0) += 1;
                *group_subject_placed_counts.entry((l.group_id, l.subject_id)).or_insert(0) += 1;
            }
        }
        let mut unplaced_counts: HashMap<String, (String, String, usize, String)> = HashMap::new();
        for dlid in &unplaced_domain_ids {
            if let Some(lesson) = lesson_map.get(dlid) {
                let orig_id = lesson_origin_map
                    .get(dlid)
                    .cloned()
                    .unwrap_or_default();
                let g_name = group_map
                    .get(&lesson.group_id)
                    .map(|g| g.name.clone())
                    .unwrap_or_else(|| "Guruh".to_string());
                let s_name = subject_map
                    .get(&lesson.subject_id)
                    .map(|s| s.name.clone())
                    .unwrap_or_else(|| "Fan".to_string());
                let g_placed = group_placed_counts.get(&lesson.group_id).copied().unwrap_or(0);
                let subj_placed = group_subject_placed_counts
                    .get(&(lesson.group_id, lesson.subject_id))
                    .copied()
                    .unwrap_or(0);
                let reason = if subj_placed > 0 && max_auto_pairs_per_day == Some(3) {
                    format!(
                        "Jadvalda {} parasi bor — barcha fanlar sig‘ishi uchun ortiqcha para qisqartirildi (4-paraga qo‘lda qo‘shish mumkin).",
                        subj_placed
                    )
                } else if subj_placed > 0 {
                    format!(
                        "Jadvalda {} parasi bor — barcha fanlar jadvalga kirishi uchun ko‘p parali dars qisqartirildi.",
                        subj_placed
                    )
                } else if max_auto_pairs_per_day == Some(3) && g_placed >= grid_capacity {
                    format!(
                        "1–3-paralardagi {} ta joy yagona fanlar bilan to‘ldi — Muharrirda 4-paraga qo‘yish mumkin.",
                        grid_capacity
                    )
                } else if g_placed >= grid_capacity {
                    format!("Guruhdagi {} ta bo‘sh joy yagona fanlar bilan to‘lgan.", grid_capacity)
                } else if max_auto_pairs_per_day == Some(3) {
                    "O‘qituvchi bandligi yoki yopilgan kun/para tufayli 1–3-parada joy topilmadi — Muharrirda 4-paraga qo‘yish mumkin.".to_string()
                } else {
                    "O‘qituvchi bandligi yoki yopilgan kun/para tufayli bo‘sh joy topilmadi.".to_string()
                };
                let entry = unplaced_counts
                    .entry(orig_id)
                    .or_insert_with(|| (g_name, s_name, 0, reason));
                entry.2 += 1;
            }
        }
        let mut unplaced_lessons: Vec<FrontendUnplacedLesson> = unplaced_counts
            .into_iter()
            .map(|(lesson_id, (group_name, subject_name, count, reason))| FrontendUnplacedLesson {
                lesson_id,
                group_name,
                subject_name,
                count,
                reason,
            })
            .collect();
        unplaced_lessons.sort_by(|a, b| a.group_name.cmp(&b.group_name).then_with(|| a.subject_name.cmp(&b.subject_name)));
        
        let _ = window_clone.emit("generate-progress", "OPTIMIZING");
        let optimizer = Optimizer::new(seed);
        let (mut best, _) = optimizer.optimize_with_options(initial, &ctx, 600, &active_days);
        // Final morning compaction pass so optimizer NEVER leaves 1-para empty while 2..4-para has lessons!
        SchedulingEngine::compact_schedule_gaps(&ctx, &mut best, &active_days, prefer_early_days, max_auto_pairs_per_day);
        let best_score = optimizer.calculate_score(&best, &ctx);
        
        let _ = window_clone.emit("generate-progress", "FINAL_VALIDATION");
        let _ = window_clone.emit("generate-progress", "SAVING");
        
        let timetable_id = Uuid::new_v4();
        let reverse_map: HashMap<Uuid, String> = id_map.iter().map(|(k, v)| (*v, k.clone())).collect();
        
        let frontend_entries: Vec<FrontendEntry> = best.iter().map(|entry| {
            let original_lesson_id = lesson_origin_map
                .get(&entry.lesson_id)
                .cloned()
                .unwrap_or_default();
            
            let room_str = reverse_map.get(&entry.room_id).cloned().unwrap_or_default();
            let slot_number = slot_map.get(&entry.slot_id).map(|s| s.slot_number).unwrap_or(0);
            
            FrontendEntry {
                id: Uuid::new_v4().to_string(),
                day: entry.day_of_week as i32,
                slot: slot_number,
                lesson_id: original_lesson_id,
                room_id: room_str,
            }
        }).collect();
        
        let _ = window_clone.emit("generate-progress", "COMPLETED");
        
        Ok::<GenerateResult, AppError>(GenerateResult {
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
            unplaced_count,
            unplaced_lessons,
        })
    }).await.map_err(|e| AppError::Internal(format!("Generation thread panicked: {:?}", e)))??;

    Ok(result)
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

    let inst_id = timetable.institution_id;
    let lessons = LessonRepository::new(&state.pool).list_by_institution(inst_id).await?;
    let rooms = RoomRepository::new(&state.pool).list_by_institution(inst_id).await?;
    let _groups = GroupRepository::new(&state.pool).list_by_institution(inst_id).await?;
    let _subjects = SubjectRepository::new(&state.pool).list_by_institution(inst_id).await?;
    let time_slots = TimeSlotRepository::new(&state.pool).list_by_institution(inst_id).await?;

    let mut lesson_map = HashMap::new();
    for l in &lessons { lesson_map.insert(l.id, l.clone()); }
    let mut slot_map = HashMap::new();
    for ts in &time_slots { slot_map.insert(ts.id, ts.clone()); }
    let empty_unavail = HashMap::new();

    // Room rules excluded: Xonalar section removed.
    let hard_constraints: Vec<Box<dyn ConstraintRule>> = vec![
        Box::new(TeacherOverlapRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), group_slot_times: HashMap::new() }),
        Box::new(GroupOverlapRule { lessons: lesson_map.clone(), time_slots: slot_map.clone() }),
        Box::new(TeacherAvailabilityRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), unavailable_slots: empty_unavail.clone() }),
        Box::new(GroupAvailabilityRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), unavailable_slots: empty_unavail.clone() }),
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

    let inst_id = timetable.institution_id;
    let lessons = LessonRepository::new(&state.pool).list_by_institution(inst_id).await?;
    let _rooms = RoomRepository::new(&state.pool).list_by_institution(inst_id).await?;
    let _groups = GroupRepository::new(&state.pool).list_by_institution(inst_id).await?;
    let _subjects = SubjectRepository::new(&state.pool).list_by_institution(inst_id).await?;
    let time_slots = TimeSlotRepository::new(&state.pool).list_by_institution(inst_id).await?;

    let mut lesson_map = HashMap::new();
    for l in &lessons { lesson_map.insert(l.id, l.clone()); }
    let mut slot_map = HashMap::new();
    for ts in &time_slots { slot_map.insert(ts.id, ts.clone()); }
    let empty_unavail = HashMap::new();

    // Room rules excluded: Xonalar section removed.
    let hard_constraints: Vec<Box<dyn ConstraintRule>> = vec![
        Box::new(TeacherOverlapRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), group_slot_times: HashMap::new() }),
        Box::new(GroupOverlapRule { lessons: lesson_map.clone(), time_slots: slot_map.clone() }),
        Box::new(TeacherAvailabilityRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), unavailable_slots: empty_unavail.clone() }),
        Box::new(GroupAvailabilityRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), unavailable_slots: empty_unavail.clone() }),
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
    id: Option<String>,
    path: String,
    snapshot: Option<LiveScheduleSnapshot>,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    let safe_path = crate::persistence::validate_xlsx_output_path(&path)
        .map_err(AppError::Validation)?;
    let path = safe_path.to_string_lossy().to_string();
    let engine = eduflow_export::ExportEngine::new();

    if let Some(snap) = snapshot {
        let dom = build_domain_from_snapshot(&snap);
        let group_times_by_str: HashMap<String, Vec<(i32, i32)>> = dom
            .group_slot_times
            .iter()
            .map(|(k, v)| (k.to_string(), v.clone()))
            .collect();
        engine
            .generate_excel_timetable_with_group_times(
                &path,
                &dom.entries,
                &dom.lessons,
                &dom.subjects,
                &dom.teachers,
                &dom.groups,
                &dom.rooms,
                &dom.time_slots,
                &group_times_by_str,
            )
            .map_err(|e| AppError::ExportError(e.to_string()))?;
        return Ok(());
    }

    let raw_id = id.ok_or_else(|| AppError::Validation("Jadval ma'lumotlari yuborilmadi".into()))?;
    let parsed_id = Uuid::parse_str(&raw_id).map_err(|_| AppError::Validation("Noto'g'ri Timetable ID".into()))?;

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
    let teachers = eduflow_database::repositories::TeacherRepository::new(&state.pool).list_by_institution(inst_id).await?;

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

#[tauri::command]
pub async fn export_schedule_xlsx(
    doc: eduflow_export::ScheduleDoc,
    path: String,
) -> Result<(), String> {
    let safe_path = crate::persistence::validate_xlsx_output_path(&path)?;
    let path_str = safe_path.to_string_lossy().to_string();
    eduflow_export::write_xlsx(&doc, &path_str).map_err(|e| e.to_string())
}

#[cfg(test)]
mod group_block_tests {
    use super::*;

    #[test]
    fn group_day_block_applies_only_to_that_group() {
        let blocked: Vec<_> = (0..4)
            .map(|slot| serde_json::json!({ "id": "a", "day": 0, "slot": slot }))
            .collect();
        let snapshot: LiveScheduleSnapshot = serde_json::from_value(serde_json::json!({
            "entries": [],
            "lessons": [
                { "id": "l1", "subjectId": "s", "teacherIds": ["t1"], "groupId": "a", "weeklyHours": 6, "isSplit": false },
                { "id": "l2", "subjectId": "s", "teacherIds": ["t2"], "groupId": "b", "weeklyHours": 6, "isSplit": false }
            ],
            "teachers": [{ "id": "t1", "name": "A" }, { "id": "t2", "name": "B" }],
            "groups": [
                { "id": "a", "name": "1-26", "studentCount": 25 },
                { "id": "b", "name": "2-26", "studentCount": 25 }
            ],
            "rooms": [],
            "subjects": [{ "id": "s", "name": "Fizika", "shortName": "fiz", "weeklyHours": 6, "type": "lecture" }],
            "blockedGroupSlots": blocked
        }))
        .unwrap();

        let dom = build_domain_from_snapshot(&snapshot);
        let group_a = dom.lessons[0].group_id;
        let group_b = dom.lessons[1].group_id;
        assert_eq!(dom.group_unavailable.get(&group_a).map(Vec::len), Some(4));
        assert!(dom.group_unavailable.get(&group_b).is_none());
    }
}
