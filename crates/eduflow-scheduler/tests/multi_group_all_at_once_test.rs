use chrono::Utc;
use std::collections::{HashMap, HashSet};
use uuid::Uuid;

use eduflow_constraints::evaluator::ConstraintRule;
use eduflow_constraints::rules::hard::{
    GroupOverlapRule, RoomCapacityRule, RoomOverlapRule, TeacherOverlapRule,
};
use eduflow_constraints::rules::soft::{
    GroupGapRule, MaxConsecutiveLessonsRule, RoomCapacityEfficiencyRule,
    RoomDistributionBalanceRule, SubjectSpreadRule, TeacherGapRule,
};
use eduflow_constraints::scoring::ScoringEngine;
use eduflow_domain::entities::group::Group;
use eduflow_domain::entities::lesson::{Lesson, TeachingMode, WorkloadMode};
use eduflow_domain::entities::room::{Room, RoomType};
use eduflow_domain::entities::subject::{Subject, SubjectType};
use eduflow_domain::entities::time_slot::{SlotType, TimeSlot};
use eduflow_optimizer::Optimizer;
use eduflow_scheduler::{SchedulerContext, SchedulingEngine};

fn build_slots(inst_id: Uuid) -> Vec<TimeSlot> {
    let times = [
        ("08:00", "08:45"),
        ("08:55", "09:40"),
        ("09:50", "10:35"),
        ("10:50", "11:35"),
        ("11:45", "12:30"),
        ("12:40", "13:25"),
        ("13:35", "14:20"),
    ];
    times
        .iter()
        .enumerate()
        .map(|(i, (s, e))| TimeSlot {
            id: Uuid::new_v4(),
            institution_id: inst_id,
            slot_number: i as i32,
            start_time: s.to_string(),
            end_time: e.to_string(),
            slot_type: SlotType::Lesson,
            label: Some(format!("{}-soat", i + 1)),
            created_at: Utc::now(),
        })
        .collect()
}

fn build_8_group_context(
    hours_per_subject: i32,
    use_split_english: bool,
) -> (
    SchedulerContext,
    Vec<Group>,
    Vec<Room>,
    Vec<TimeSlot>,
    Vec<Lesson>,
) {
    let inst_id = Uuid::new_v4();
    let now = Utc::now();

    let groups: Vec<Group> = (1..=8)
        .map(|i| Group {
            id: Uuid::new_v4(),
            institution_id: inst_id,
            name: format!("{}-26", i),
            code: None,
            year: Some(10),
            department: None,
            shift: None,
            student_count: 30,
            parent_group_id: None,
            notes: None,
            created_at: now,
            updated_at: now,
            is_deleted: false,
        })
        .collect();

    let rooms: Vec<Room> = (1..=9)
        .map(|i| Room {
            id: Uuid::new_v4(),
            institution_id: inst_id,
            name: format!("{}-xona", 100 + i),
            number: None,
            building: None,
            floor: None,
            capacity: 30,
            room_type: RoomType::General,
            features: vec![],
            is_active: true,
            notes: None,
            created_at: now,
            updated_at: now,
            is_deleted: false,
        })
        .collect();

    let subject_names = [
        "matematika",
        "informatika",
        "ingliz tili",
        "fizika",
        "tarix",
        "rus tili",
        "Jismoniy Tarbiya",
        "Ona tili va adabiyot",
        "Axborot texnologiyalari",
    ];
    let subjects: Vec<Subject> = subject_names
        .iter()
        .map(|name| Subject {
            id: Uuid::new_v4(),
            institution_id: inst_id,
            name: name.to_string(),
            short_name: Some(name.chars().take(3).collect()),
            code: None,
            subject_type: SubjectType::Lecture,
            default_duration: 1,
            required_room_features: vec![],
            color: None,
            notes: None,
            created_at: now,
            updated_at: now,
            is_deleted: false,
        })
        .collect();

    let teacher_ids: Vec<Uuid> = (0..10).map(|_| Uuid::new_v4()).collect();
    let mut lessons: Vec<Lesson> = Vec::new();

    for g in &groups {
        for (s_idx, subj) in subjects.iter().enumerate() {
            let is_split = use_split_english && s_idx == 2; // ingliz tili split between 2 teachers
            for _ in 0..hours_per_subject {
                if is_split {
                    for t_id in [teacher_ids[2], teacher_ids[9]] {
                        lessons.push(Lesson {
                            id: Uuid::new_v4(),
                            institution_id: inst_id,
                            subject_id: subj.id,
                            teacher_ids: vec![t_id],
                            primary_teacher_id: Some(t_id),
                            group_id: g.id,
                            preferred_room_id: None,
                            hours_per_week: 1,
                            duration_slots: 1,
                            lesson_type: SubjectType::Lecture,
                            workload_mode: WorkloadMode::EachTeacherFull,
                            teaching_mode: TeachingMode::SplitTeaching,
                            notes: None,
                            created_at: now,
                            updated_at: now,
                            is_deleted: false,
                        });
                    }
                } else {
                    let t_id = teacher_ids[s_idx];
                    lessons.push(Lesson {
                        id: Uuid::new_v4(),
                        institution_id: inst_id,
                        subject_id: subj.id,
                        teacher_ids: vec![t_id],
                        primary_teacher_id: Some(t_id),
                        group_id: g.id,
                        preferred_room_id: None,
                        hours_per_week: 1,
                        duration_slots: 1,
                        lesson_type: SubjectType::Lecture,
                        workload_mode: WorkloadMode::EachTeacherFull,
                        teaching_mode: TeachingMode::TeamTeaching,
                        notes: None,
                        created_at: now,
                        updated_at: now,
                        is_deleted: false,
                    });
                }
            }
        }
    }

    let time_slots = build_slots(inst_id);
    let lesson_map: HashMap<Uuid, Lesson> = lessons.iter().map(|l| (l.id, l.clone())).collect();
    let room_map: HashMap<Uuid, Room> = rooms.iter().map(|r| (r.id, r.clone())).collect();
    let group_map: HashMap<Uuid, Group> = groups.iter().map(|g| (g.id, g.clone())).collect();
    let slot_map: HashMap<Uuid, TimeSlot> = time_slots.iter().map(|ts| (ts.id, ts.clone())).collect();

    let hard_constraints: Vec<Box<dyn ConstraintRule>> = vec![
        Box::new(TeacherOverlapRule {
            lessons: lesson_map.clone(),
            time_slots: slot_map.clone(),
            group_slot_times: HashMap::new(),
        }),
        Box::new(GroupOverlapRule {
            lessons: lesson_map.clone(),
            time_slots: slot_map.clone(),
        }),
        Box::new(RoomOverlapRule {
            lessons: lesson_map.clone(),
            time_slots: slot_map.clone(),
        }),
        Box::new(RoomCapacityRule {
            lessons: lesson_map.clone(),
            rooms: room_map.clone(),
            groups: group_map.clone(),
        }),
    ];

    let soft_constraints: Vec<Box<dyn ConstraintRule>> = vec![
        Box::new(MaxConsecutiveLessonsRule {
            lessons: lesson_map.clone(),
            time_slots: slot_map.clone(),
            max_consecutive: 4,
            weight: 1.5,
            group_slot_times: HashMap::new(),
        }),
        Box::new(TeacherGapRule {
            lessons: lesson_map.clone(),
            time_slots: slot_map.clone(),
            weight: 2.0,
            group_slot_times: HashMap::new(),
        }),
        Box::new(GroupGapRule {
            lessons: lesson_map.clone(),
            time_slots: slot_map.clone(),
            weight: 2.5,
        }),
        Box::new(RoomCapacityEfficiencyRule {
            lessons: lesson_map.clone(),
            rooms: room_map.clone(),
            groups: group_map.clone(),
            weight: 0.5,
        }),
        Box::new(RoomDistributionBalanceRule {
            rooms: room_map.clone(),
            weight: 0.5,
        }),
        Box::new(SubjectSpreadRule {
            lessons: lesson_map.clone(),
            allow_consecutive_subjects: HashSet::new(),
            weight: 3.0,
        }),
    ];

    let ctx = SchedulerContext {
        lessons: lessons.clone(),
        rooms: rooms.clone(),
        time_slots: time_slots.clone(),
        hard_constraints,
        soft_constraints,
        soft_configs: vec![],
    };

    (ctx, groups, rooms, time_slots, lessons)
}

#[test]
fn test_all_8_groups_integrated_zero_conflicts_and_balanced() {
    let (ctx, groups, _rooms, time_slots, lessons) = build_8_group_context(2, false);
    let slot_num: HashMap<Uuid, i32> = time_slots.iter().map(|s| (s.id, s.slot_number)).collect();
    let lesson_map: HashMap<Uuid, &Lesson> = lessons.iter().map(|l| (l.id, l)).collect();

    let engine = SchedulingEngine::new();
    let initial = engine
        .generate_initial_candidate(&ctx)
        .expect("All 8 groups (144 lesson-hours) must be feasible with zero conflicts");
    assert_eq!(initial.len(), 8 * 9 * 2);

    let init_score = ScoringEngine::calculate_score(&initial, &ctx.hard_constraints, &ctx.soft_constraints);
    assert_eq!(init_score.hard_conflicts_count, 0, "Initial candidate must have 0 hard conflicts");

    // Verify daily balance and morning compactness for EVERY group
    for g in &groups {
        let mut day_slots: [Vec<i32>; 6] = Default::default();
        let mut subj_days: HashMap<Uuid, HashSet<i32>> = HashMap::new();
        for e in &initial {
            let l = lesson_map[&e.lesson_id];
            if l.group_id != g.id {
                continue;
            }
            let d = e.day_of_week.to_i32();
            day_slots[d as usize].push(slot_num[&e.slot_id]);
            subj_days.entry(l.subject_id).or_default().insert(d);
        }
        let total: usize = day_slots.iter().map(|v| v.len()).sum();
        assert_eq!(total, 18, "Group {} must have 18 placed hours", g.name);
        for (d, slots) in day_slots.iter().enumerate() {
            assert!(
                (2..=4).contains(&slots.len()),
                "Group {} day {} should be evenly balanced (2..=4 lessons, got {} -> {:?})",
                g.name,
                d,
                slots.len(),
                slots
            );
            let min_s = *slots.iter().min().unwrap();
            let max_s = *slots.iter().max().unwrap();
            assert_eq!(max_s - min_s + 1, slots.len() as i32, "Group {} day {} must have no internal gaps (got {:?})", g.name, d, slots);
        }
        for (sid, days) in subj_days {
            assert_eq!(days.len(), 2, "Subject {} in group {} should be on 2 different days", sid, g.name);
        }
    }

    // Verify optimizer strictly keeps zero hard conflicts
    let optimizer = Optimizer::new(42);
    let (best, best_score) = optimizer.optimize(initial, &ctx, 400);
    assert_eq!(best.len(), 8 * 9 * 2);
    assert_eq!(best_score.hard_conflicts_count, 0, "Optimizer must never introduce hard conflicts");
}

#[test]
fn test_all_8_groups_with_split_english_zero_conflicts() {
    let (ctx, groups, _rooms, _time_slots, lessons) = build_8_group_context(2, true);
    let lesson_map: HashMap<Uuid, &Lesson> = lessons.iter().map(|l| (l.id, l)).collect();

    let engine = SchedulingEngine::new();
    let initial = engine
        .generate_initial_candidate(&ctx)
        .expect("All 8 groups with SplitTeaching English must be feasible");
    assert_eq!(initial.len(), 8 * (8 * 2 + 4));

    let score = ScoringEngine::calculate_score(&initial, &ctx.hard_constraints, &ctx.soft_constraints);
    assert_eq!(score.hard_conflicts_count, 0, "SplitTeaching all-group schedule must have 0 hard conflicts");

    // Verify every group got all 20 teacher-room entries (8*2 regular + 2*2 split)
    for g in &groups {
        let count = initial.iter().filter(|e| lesson_map[&e.lesson_id].group_id == g.id).count();
        assert_eq!(count, 20, "Group {} must have 20 split+regular entries", g.name);
    }
}

#[test]
fn test_all_8_groups_heavy_36h_each_no_overlap() {
    // Stress test: 8 groups × 9 subjects × 4h/week = 288 lesson-hours (32h per teacher <= 42h, 288 <= 9*42=378)
    let (ctx, _groups, _rooms, _time_slots, _lessons) = build_8_group_context(4, false);
    let engine = SchedulingEngine::new();
    let initial = engine
        .generate_initial_candidate(&ctx)
        .expect("Stress test 288 lesson-hours across 8 groups must succeed");
    assert_eq!(initial.len(), 8 * 9 * 4);
    let score = ScoringEngine::calculate_score(&initial, &ctx.hard_constraints, &ctx.soft_constraints);
    assert_eq!(score.hard_conflicts_count, 0, "Stress test must have 0 hard conflicts");
}
