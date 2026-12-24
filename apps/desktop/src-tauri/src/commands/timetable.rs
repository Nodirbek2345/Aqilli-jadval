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
use eduflow_scheduler::{SchedulingEngine, SchedulerContext};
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
    RoomOverlapRule,
    RoomCapacityRule,
    TeacherAvailabilityRule,
    GroupAvailabilityRule,
    RoomAvailabilityRule,
    SpecialRoomRequirementRule,
};
use eduflow_constraints::rules::soft::{
    MaxConsecutiveLessonsRule,
    TeacherGapRule,
    GroupGapRule,
    RoomCapacityEfficiencyRule,
    RoomDistributionBalanceRule,
    SubjectSpreadRule,
};
use eduflow_constraints::evaluator::ConstraintRule;
use std::collections::{HashMap, HashSet};

pub const DEFAULT_SLOT_TIMES: [(&str, &str); 7] = [
    ("08:00", "08:45"),
    ("08:55", "09:40"),
    ("09:50", "10:35"),
    ("10:50", "11:35"),
    ("11:45", "12:30"),
    ("12:40", "13:25"),
    ("13:35", "14:20"),
];

pub const TOTAL_WEEK_SLOTS: i32 = 6 * DEFAULT_SLOT_TIMES.len() as i32; // 42

pub fn rule_id_to_uz(rule_id: &str) -> &'static str {
    match rule_id {
        "teacher_overlap" => "O'qituvchi bandligi to'qnashuvi",
        "group_overlap" => "Guruh bandligi to'qnashuvi",
        "room_overlap" => "Xona bandligi to'qnashuvi",
        "room_capacity" => "Xona sig'imi yetarli emas",
        "teacher_availability" => "O'qituvchi bo'sh emas",
        "group_availability" => "Guruh bo'sh emas",
        "room_availability" => "Xona bo'sh emas",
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

fn day_from_i32(day: i32) -> DayOfWeek {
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

pub fn default_time_slots(inst_id: Uuid, now: chrono::DateTime<chrono::Utc>) -> Vec<eduflow_domain::entities::time_slot::TimeSlot> {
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
            label: Some(format!("{}-soat", slot_num + 1)),
            created_at: now,
        })
        .collect()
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
}

pub struct DomainSnapshot {
    pub entries: Vec<TimetableEntry>,
    pub lessons: Vec<eduflow_domain::entities::lesson::Lesson>,
    pub subjects: Vec<eduflow_domain::entities::subject::Subject>,
    pub teachers: Vec<eduflow_domain::entities::teacher::Teacher>,
    pub groups: Vec<eduflow_domain::entities::group::Group>,
    pub rooms: Vec<eduflow_domain::entities::room::Room>,
    pub time_slots: Vec<eduflow_domain::entities::time_slot::TimeSlot>,
    pub allow_consecutive_subjects: HashSet<Uuid>,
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
            shift: None,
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

    let time_slots = default_time_slots(inst_id, now);
    let slot_id_by_num: HashMap<i32, Uuid> = time_slots.iter().map(|ts| (ts.slot_number, ts.id)).collect();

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

    DomainSnapshot {
        entries,
        lessons,
        subjects,
        teachers,
        groups,
        rooms,
        time_slots,
        allow_consecutive_subjects,
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GenerateTimetableRequest {
    pub institution_id: Uuid,
    pub seed: u64,
    pub lessons: Vec<FrontendLesson>,
    #[serde(default)]
    pub teachers: Vec<FrontendTeacher>,
    pub rooms: Vec<FrontendRoom>,
    pub groups: Vec<FrontendGroup>,
    pub subjects: Vec<FrontendSubject>,
    #[serde(default)]
    pub consecutive_subject_ids: Vec<String>,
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
    mut request: GenerateTimetableRequest,
    window: tauri::Window,
    _state: State<'_, AppState>,
) -> Result<GenerateResult, AppError> {
    let _ = window.emit("generate-progress", "VALIDATING_DATA");
    
    if request.lessons.is_empty() {
        return Err(AppError::Validation("Darslar ro'yxati bo'sh".into()));
    }

    let using_virtual_room = request.rooms.is_empty();
    if using_virtual_room {
        request.rooms.push(FrontendRoom {
            id: "no-room".to_string(),
            name: "Biriktirilmagan".to_string(),
            capacity: 999,
            r#type: "classroom".to_string(),
        });
    }

    // ── Pre-flight feasibility validation across ALL groups simultaneously ──
    let group_name_by_id: HashMap<&str, &str> = request.groups.iter().map(|g| (g.id.as_str(), g.name.as_str())).collect();
    let teacher_name_by_id: HashMap<&str, &str> = request.teachers.iter().map(|t| (t.id.as_str(), t.name.as_str())).collect();

    let mut group_hours: HashMap<&str, i32> = HashMap::new();
    let mut teacher_hours: HashMap<&str, i32> = HashMap::new();
    let mut total_room_slots_needed: i32 = 0;

    for fl in &request.lessons {
        let h = fl.weekly_hours.max(0);
        *group_hours.entry(fl.group_id.as_str()).or_insert(0) += h;
        for tid in &fl.teacher_ids {
            *teacher_hours.entry(tid.as_str()).or_insert(0) += h;
        }
        if fl.is_split && fl.teacher_ids.len() > 1 {
            total_room_slots_needed += h * fl.teacher_ids.len() as i32;
        } else {
            total_room_slots_needed += h;
        }
    }

    for (gid, hrs) in &group_hours {
        if *hrs > TOTAL_WEEK_SLOTS {
            let g_name = group_name_by_id.get(gid).copied().unwrap_or(gid);
            return Err(AppError::Validation(format!(
                "Jadval tuzish imkonsiz: \"{}\" guruhida haftalik dars soati {} ta (> {} max). Dars yuklamasini kamaytiring.",
                g_name, hrs, TOTAL_WEEK_SLOTS
            )));
        }
    }

    for (tid, hrs) in &teacher_hours {
        if *hrs > TOTAL_WEEK_SLOTS {
            let t_name = teacher_name_by_id.get(tid).copied().unwrap_or("O'qituvchi");
            return Err(AppError::Validation(format!(
                "Jadval tuzish imkonsiz: \"{}\" o'qituvchisining barcha guruhlardagi jami yuklamasi {} soat (> {} max). Ba'zi guruhlarni boshqa o'qituvchiga taqsimlang.",
                t_name, hrs, TOTAL_WEEK_SLOTS
            )));
        }
    }

    if !using_virtual_room {
        let max_room_capacity = request.rooms.iter().map(|r| r.capacity).max().unwrap_or(0);
        for fg in &request.groups {
            if group_hours.get(fg.id.as_str()).copied().unwrap_or(0) > 0 && fg.student_count > max_room_capacity {
                return Err(AppError::Validation(format!(
                    "Jadval tuzish imkonsiz: \"{}\" guruhida {} ta o'quvchi bor, lekin eng katta xona sig'imi {} ta.",
                    fg.name, fg.student_count, max_room_capacity
                )));
            }
        }

        let total_room_capacity_slots = request.rooms.len() as i32 * TOTAL_WEEK_SLOTS;
        if total_room_slots_needed > total_room_capacity_slots {
            return Err(AppError::Validation(format!(
                "Jadval tuzish imkonsiz: barcha guruhlar uchun {} soat kerak, lekin {} ta xonada haftasiga jami {} ta slot mavjud. Qo'shimcha xona qo'shing.",
                total_room_slots_needed,
                request.rooms.len(),
                total_room_capacity_slots
            )));
        }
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

        let estimated_lessons: usize = request.lessons.iter().map(|fl| fl.weekly_hours.max(0) as usize).sum();
        let mut lessons = Vec::with_capacity(estimated_lessons);
        let mut lesson_origin_map: HashMap<Uuid, String> = HashMap::with_capacity(estimated_lessons);
        for fl in &request.lessons {
            let subject_uuid = get_or_create_uuid(&fl.subject_id);
            let group_uuid = get_or_create_uuid(&fl.group_id);
            let teacher_uuids: Vec<Uuid> = fl.teacher_ids.iter().map(|t| get_or_create_uuid(t)).collect();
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
                shift: None,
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

        let time_slots = default_time_slots(inst_id, now);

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

        let allow_consecutive_subjects: HashSet<Uuid> = request
            .consecutive_subject_ids
            .iter()
            .filter_map(|sid| id_map.get(sid).copied())
            .collect();

        let soft_constraints: Vec<Box<dyn ConstraintRule>> = vec![
            Box::new(MaxConsecutiveLessonsRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), max_consecutive: 4, weight: 1.5 }),
            Box::new(TeacherGapRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), weight: 2.0 }),
            Box::new(GroupGapRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), weight: 2.5 }),
            Box::new(RoomCapacityEfficiencyRule { lessons: lesson_map.clone(), rooms: room_map.clone(), groups: group_map.clone(), weight: 0.5 }),
            Box::new(RoomDistributionBalanceRule { rooms: room_map.clone(), weight: 0.5 }),
            Box::new(SubjectSpreadRule { lessons: lesson_map.clone(), allow_consecutive_subjects, weight: 3.0 }),
        ];

        let ctx = SchedulerContext {
            lessons,
            rooms,
            time_slots,
            hard_constraints,
            soft_constraints,
            soft_configs: vec![],
        };
        
        let _ = window_clone.emit("generate-progress", "GENERATING_CANDIDATE");
        let engine = SchedulingEngine::new();
        let initial = engine.generate_initial_candidate(&ctx).map_err(|e| {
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
                        "Jadval tuzish imkonsiz (Unfeasible): \"{}\" — {} darsi uchun bo'sh joy topilmadi. Asosiy sabablar: {}. Xonalar/sig'imni tekshiring yoki dars yuklamasini kamaytiring.",
                        subj_name,
                        group_name,
                        if reasons.is_empty() { "bo'sh slot qolmagan".to_string() } else { reasons }
                    )
                }
                other => format!("Jadval tuzib bo'lmadi (Unfeasible): {:?}", other),
            };
            AppError::Internal(msg)
        })?;
        
        let _ = window_clone.emit("generate-progress", "OPTIMIZING");
        let optimizer = Optimizer::new(seed);
        let (best, best_score) = optimizer.optimize(initial, &ctx, 600);
        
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
    id: Option<String>,
    path: String,
    snapshot: Option<LiveScheduleSnapshot>,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    let engine = eduflow_export::ExportEngine::new();

    if let Some(snap) = snapshot {
        let dom = build_domain_from_snapshot(&snap);
        engine
            .generate_excel_timetable(
                &path,
                &dom.entries,
                &dom.lessons,
                &dom.subjects,
                &dom.teachers,
                &dom.groups,
                &dom.rooms,
                &dom.time_slots,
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
    eduflow_export::write_xlsx(&doc, &path).map_err(|e| e.to_string())
}
