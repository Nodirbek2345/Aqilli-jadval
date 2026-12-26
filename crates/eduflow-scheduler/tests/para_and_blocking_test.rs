use chrono::Utc;
use std::collections::{HashMap, HashSet};
use uuid::Uuid;

use eduflow_constraints::evaluator::ConstraintRule;
use eduflow_constraints::rules::hard::{
    GroupAvailabilityRule, GroupOverlapRule, RoomCapacityRule, RoomOverlapRule,
    SubjectAvailabilityRule, TeacherAvailabilityRule, TeacherOverlapRule,
};
use eduflow_constraints::rules::soft::{
    BalancedThreePairDaysRule, GroupGapRule, MaxConsecutiveLessonsRule, RoomCapacityEfficiencyRule,
    RoomDistributionBalanceRule, SubjectSpreadRule, TeacherGapRule,
};
use eduflow_constraints::scoring::ScoringEngine;
use eduflow_domain::entities::group::Group;
use eduflow_domain::entities::lesson::{Lesson, TeachingMode, WorkloadMode};
use eduflow_domain::entities::room::{Room, RoomType};
use eduflow_domain::entities::subject::{Subject, SubjectType};
use eduflow_domain::entities::time_slot::{SlotType, TimeSlot};
use eduflow_domain::value_objects::day_of_week::DayOfWeek;
use eduflow_optimizer::Optimizer;
use eduflow_scheduler::{ScheduleOptions, SchedulerContext, SchedulingEngine};

fn det_uuid(tag: u128) -> Uuid {
    Uuid::from_u128(0x0000_0000_0000_4000_8000_0000_0000_0000 | tag)
}

fn build_four_80min_slots(inst_id: Uuid) -> Vec<TimeSlot> {
    let times = [
        ("08:00", "09:20"),
        ("09:30", "10:50"),
        ("11:00", "12:20"),
        ("12:30", "13:50"),
    ];
    times
        .iter()
        .enumerate()
        .map(|(i, (s, e))| TimeSlot {
            id: det_uuid(100 + i as u128),
            institution_id: inst_id,
            slot_number: i as i32,
            start_time: s.to_string(),
            end_time: e.to_string(),
            slot_type: SlotType::Lesson,
            label: Some(format!("{}-para", i + 1)),
            created_at: Utc::now(),
        })
        .collect()
}

fn build_para_context(
    num_groups: usize,
    num_subjects: usize,
    hours_per_subject: i32,
    closed_days: &[DayOfWeek],
    blocked_teacher_days: &[(usize, DayOfWeek)],
    blocked_subject_days: &[(usize, DayOfWeek)],
    prefer_early_days: bool,
) -> (
    SchedulerContext,
    Vec<Group>,
    Vec<TimeSlot>,
    Vec<Lesson>,
    Vec<Uuid>,
    Vec<Uuid>,
) {
    let inst_id = det_uuid(1);
    let now = Utc::now();

    let groups: Vec<Group> = (0..num_groups)
        .map(|i| Group {
            id: det_uuid(200 + i as u128),
            institution_id: inst_id,
            name: format!("{}-26", i + 1),
            code: None,
            year: Some(1),
            department: None,
            shift: None,
            student_count: 25,
            parent_group_id: None,
            notes: None,
            created_at: now,
            updated_at: now,
            is_deleted: false,
        })
        .collect();

    let rooms: Vec<Room> = (0..9)
        .map(|i| Room {
            id: det_uuid(300 + i as u128),
            institution_id: inst_id,
            name: format!("{}-xona", 101 + i),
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

    let subjects: Vec<Subject> = (0..num_subjects)
        .map(|i| Subject {
            id: det_uuid(400 + i as u128),
            institution_id: inst_id,
            name: format!("Fan-{}", i + 1),
            short_name: Some(format!("F{}", i + 1)),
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

    let teacher_ids: Vec<Uuid> = (0..num_subjects).map(|i| det_uuid(500 + i as u128)).collect();
    let subject_ids: Vec<Uuid> = subjects.iter().map(|s| s.id).collect();

    let mut lessons: Vec<Lesson> = Vec::new();
    let mut lesson_seq: u128 = 1000;
    for g in &groups {
        for (s_idx, subj) in subjects.iter().enumerate() {
            let t_id = teacher_ids[s_idx];
            for _ in 0..hours_per_subject {
                lessons.push(Lesson {
                    id: det_uuid(lesson_seq),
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
                lesson_seq += 1;
            }
        }
    }

    let time_slots = build_four_80min_slots(inst_id);
    let lesson_map: HashMap<Uuid, Lesson> = lessons.iter().map(|l| (l.id, l.clone())).collect();
    let room_map: HashMap<Uuid, Room> = rooms.iter().map(|r| (r.id, r.clone())).collect();
    let group_map: HashMap<Uuid, Group> = groups.iter().map(|g| (g.id, g.clone())).collect();
    let slot_map: HashMap<Uuid, TimeSlot> = time_slots.iter().map(|ts| (ts.id, ts.clone())).collect();

    let mut group_unavail: HashMap<Uuid, Vec<(DayOfWeek, Uuid)>> = HashMap::new();
    for g in &groups {
        let mut list = Vec::new();
        for &d in closed_days {
            for ts in &time_slots {
                list.push((d, ts.id));
            }
        }
        if !list.is_empty() {
            group_unavail.insert(g.id, list);
        }
    }

    let mut teacher_unavail: HashMap<Uuid, Vec<(DayOfWeek, Uuid)>> = HashMap::new();
    for &(t_idx, d) in blocked_teacher_days {
        let tid = teacher_ids[t_idx];
        let entry = teacher_unavail.entry(tid).or_default();
        for ts in &time_slots {
            entry.push((d, ts.id));
        }
    }

    let mut subject_unavail: HashMap<Uuid, Vec<(DayOfWeek, Uuid)>> = HashMap::new();
    for &(s_idx, d) in blocked_subject_days {
        let sid = subject_ids[s_idx];
        let entry = subject_unavail.entry(sid).or_default();
        for ts in &time_slots {
            entry.push((d, ts.id));
        }
    }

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
        Box::new(TeacherAvailabilityRule {
            lessons: lesson_map.clone(),
            time_slots: slot_map.clone(),
            unavailable_slots: teacher_unavail,
        }),
        Box::new(GroupAvailabilityRule {
            lessons: lesson_map.clone(),
            time_slots: slot_map.clone(),
            unavailable_slots: group_unavail,
        }),
        Box::new(SubjectAvailabilityRule {
            lessons: lesson_map.clone(),
            time_slots: slot_map.clone(),
            unavailable_slots: subject_unavail,
        }),
    ];

    let active_days: Vec<DayOfWeek> = [
        DayOfWeek::Monday,
        DayOfWeek::Tuesday,
        DayOfWeek::Wednesday,
        DayOfWeek::Thursday,
        DayOfWeek::Friday,
        DayOfWeek::Saturday,
    ]
    .into_iter()
    .filter(|d| !closed_days.contains(d))
    .collect();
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
        Box::new(BalancedThreePairDaysRule {
            lessons: lesson_map.clone(),
            time_slots: slot_map.clone(),
            active_days,
            target_per_day: 3,
            weight: 6.0,
        }),
    ];
    let _ = prefer_early_days;

    let ctx = SchedulerContext {
        lessons: lessons.clone(),
        rooms,
        time_slots: time_slots.clone(),
        hard_constraints,
        soft_constraints,
        soft_configs: vec![],
    };

    (ctx, groups, time_slots, lessons, teacher_ids, subject_ids)
}

#[test]
fn test_four_80min_para_with_closed_saturday() {
    let closed = vec![DayOfWeek::Saturday];
    let (ctx, _groups, time_slots, _lessons, _tids, _sids) =
        build_para_context(8, 9, 2, &closed, &[], &[], true);
    let slot_num: HashMap<Uuid, i32> = time_slots.iter().map(|ts| (ts.id, ts.slot_number)).collect();

    let engine = SchedulingEngine::new();
    let entries = engine
        .generate_initial_candidate_with_options(
            &ctx,
            &ScheduleOptions {
                closed_days: closed.clone(),
                prefer_early_days: true,
                max_auto_pairs_per_day: None,
                ..Default::default()
            },
        )
        .expect("8 groups × 18 para must fit into 5 open days × 4 para (20 para max)");

    assert_eq!(entries.len(), 8 * 9 * 2);
    for e in &entries {
        assert_ne!(e.day_of_week, DayOfWeek::Saturday, "No lesson may be placed on closed Saturday");
        let sn = slot_num[&e.slot_id];
        assert!((0..4).contains(&sn), "Only 4 pairs (0..4) allowed per day, got {}", sn);
    }

    let score = ScoringEngine::calculate_score(&entries, &ctx.hard_constraints, &ctx.soft_constraints);
    assert_eq!(score.hard_conflicts_count, 0, "Expected 0 hard conflicts, got {}", score.hard_conflicts_count);
}

#[test]
fn test_blocked_teacher_and_subject_days() {
    let closed = vec![DayOfWeek::Saturday];
    let blocked_teachers = vec![(0usize, DayOfWeek::Friday)];
    let blocked_subjects = vec![(1usize, DayOfWeek::Monday)];
    let (ctx, _groups, _time_slots, lessons, teacher_ids, subject_ids) = build_para_context(
        8,
        8,
        2,
        &closed,
        &blocked_teachers,
        &blocked_subjects,
        true,
    );
    let lesson_map: HashMap<Uuid, &Lesson> = lessons.iter().map(|l| (l.id, l)).collect();

    let engine = SchedulingEngine::new();
    let entries = engine
        .generate_initial_candidate_with_options(
            &ctx,
            &ScheduleOptions {
                closed_days: closed,
                prefer_early_days: true,
                max_auto_pairs_per_day: None,
                ..Default::default()
            },
        )
        .expect("Schedule with blocked teacher Friday & blocked subject Monday must succeed");

    let blocked_tid = teacher_ids[0];
    let blocked_sid = subject_ids[1];
    for e in &entries {
        let l = lesson_map[&e.lesson_id];
        assert_ne!(e.day_of_week, DayOfWeek::Saturday, "Closed Saturday violated");
        if l.teacher_ids.contains(&blocked_tid) {
            assert_ne!(e.day_of_week, DayOfWeek::Friday, "Teacher 0 must not teach on blocked Friday");
        }
        if l.subject_id == blocked_sid {
            assert_ne!(e.day_of_week, DayOfWeek::Monday, "Subject 1 must not be scheduled on blocked Monday");
        }
    }

    let score = ScoringEngine::calculate_score(&entries, &ctx.hard_constraints, &ctx.soft_constraints);
    assert_eq!(score.hard_conflicts_count, 0, "Expected 0 hard conflicts, got {}", score.hard_conflicts_count);
}

#[test]
fn test_fills_three_paras_per_day_first_across_all_open_days() {
    // 8 groups × 9 subjects × 2 para = 18 para/group across 6 open days => EXACTLY 3 paras EVERY day, 0 in 4th para!
    let (ctx, groups, time_slots, lessons, _tids, _sids) =
        build_para_context(8, 9, 2, &[], &[], &[], true);
    let lesson_map: HashMap<Uuid, &Lesson> = lessons.iter().map(|l| (l.id, l)).collect();
    let slot_num: HashMap<Uuid, i32> = time_slots.iter().map(|ts| (ts.id, ts.slot_number)).collect();

    let engine = SchedulingEngine::new();
    let initial = engine
        .generate_initial_candidate_with_options(
            &ctx,
            &ScheduleOptions {
                closed_days: vec![],
                prefer_early_days: true,
                max_auto_pairs_per_day: None,
                ..Default::default()
            },
        )
        .expect("8 groups × 18 para must succeed across 6 open days");

    let active_days = [
        DayOfWeek::Monday,
        DayOfWeek::Tuesday,
        DayOfWeek::Wednesday,
        DayOfWeek::Thursday,
        DayOfWeek::Friday,
        DayOfWeek::Saturday,
    ];
    let optimizer = Optimizer::new(42);
    let (entries, score) = optimizer.optimize_with_options(initial, &ctx, 200, &active_days);

    let mut slot3_count = 0usize;
    for g in &groups {
        let mut by_day: HashMap<DayOfWeek, usize> = HashMap::new();
        for e in &entries {
            if lesson_map[&e.lesson_id].group_id == g.id {
                *by_day.entry(e.day_of_week).or_insert(0) += 1;
                if slot_num[&e.slot_id] >= 3 {
                    slot3_count += 1;
                }
            }
        }
        for &d in &active_days {
            assert_eq!(
                by_day.get(&d).copied().unwrap_or(0),
                3,
                "Expected EXACTLY 3 paras on {:?} for group {}, got {:?}",
                d,
                g.name,
                by_day
            );
        }
    }
    assert!(
        slot3_count <= 16,
        "Expected minimal 4th-para usage (only when parallel teacher conflicts force it), got {}",
        slot3_count
    );
    assert_eq!(score.hard_conflicts_count, 0, "Expected 0 hard conflicts, got {}", score.hard_conflicts_count);
}

#[test]
fn test_optimizer_respects_closed_days() {
    let closed = vec![DayOfWeek::Saturday];
    let active_days = [
        DayOfWeek::Monday,
        DayOfWeek::Tuesday,
        DayOfWeek::Wednesday,
        DayOfWeek::Thursday,
        DayOfWeek::Friday,
    ];
    let (ctx, _groups, _time_slots, _lessons, _tids, _sids) =
        build_para_context(8, 9, 2, &closed, &[], &[], true);

    let engine = SchedulingEngine::new();
    let initial = engine
        .generate_initial_candidate_with_options(
            &ctx,
            &ScheduleOptions {
                closed_days: closed,
                prefer_early_days: true,
                max_auto_pairs_per_day: None,
                ..Default::default()
            },
        )
        .expect("Initial candidate must succeed");

    let optimizer = Optimizer::new(42);
    let (optimized, score) = optimizer.optimize_with_options(initial, &ctx, 200, &active_days);

    for e in &optimized {
        assert_ne!(
            e.day_of_week,
            DayOfWeek::Saturday,
            "Optimizer moved a lesson onto closed Saturday!"
        );
    }
    assert_eq!(score.hard_conflicts_count, 0, "Expected 0 hard conflicts after optimization");
}

#[test]
fn test_overflow_to_fourth_para_when_load_exceeds_three_per_day() {
    // 2 groups × 10 subjects × 2 para = 20 para/group across 6 open days
    // => Every open day gets AT LEAST 3 paras first, and only the extra 2 overflow to 4-para (4-4-3-3-3-3)!
    let (ctx, groups, _time_slots, lessons, _tids, _sids) =
        build_para_context(2, 10, 2, &[], &[], &[], true);
    let lesson_map: HashMap<Uuid, &Lesson> = lessons.iter().map(|l| (l.id, l)).collect();

    let engine = SchedulingEngine::new();
    let (initial, unplaced) = engine
        .generate_best_effort_candidate_with_options(
            &ctx,
            &ScheduleOptions {
                closed_days: vec![],
                prefer_early_days: true,
                max_auto_pairs_per_day: None,
                ..Default::default()
            },
        )
        .expect("20 para/group must succeed with 4th-para overflow");
    assert!(unplaced.is_empty(), "Expected all 20 paras per group to fit in 6×4=24 slots");

    let active_days = [
        DayOfWeek::Monday,
        DayOfWeek::Tuesday,
        DayOfWeek::Wednesday,
        DayOfWeek::Thursday,
        DayOfWeek::Friday,
        DayOfWeek::Saturday,
    ];
    let optimizer = Optimizer::new(42);
    let (entries, score) = optimizer.optimize_with_options(initial, &ctx, 200, &active_days);

    for g in &groups {
        let mut by_day: HashMap<DayOfWeek, usize> = HashMap::new();
        for e in &entries {
            if lesson_map[&e.lesson_id].group_id == g.id {
                *by_day.entry(e.day_of_week).or_insert(0) += 1;
            }
        }
        let mut counts: Vec<usize> = active_days.iter().map(|d| by_day.get(d).copied().unwrap_or(0)).collect();
        counts.sort();
        assert_eq!(counts, vec![3, 3, 3, 3, 4, 4], "Expected 4-4-3-3-3-3 distribution for {}, got {:?}", g.name, by_day);
    }
    assert_eq!(score.hard_conflicts_count, 0, "Expected 0 hard conflicts, got {}", score.hard_conflicts_count);
}

#[test]
fn test_best_effort_handles_25_paras_without_weekly_limit_error() {
    // 1 group × 25 subjects × 1 para = 25 paras across 6 open days × 4 paras = 24 slots
    // => MUST NOT error; places 24 paras (4 per day), returns 1 unplaced lesson, 0 hard conflicts!
    let (ctx, _groups, _time_slots, _lessons, _tids, _sids) =
        build_para_context(1, 25, 1, &[], &[], &[], true);

    let engine = SchedulingEngine::new();
    let (initial, unplaced) = engine
        .generate_best_effort_candidate_with_options(
            &ctx,
            &ScheduleOptions {
                closed_days: vec![],
                prefer_early_days: true,
                max_auto_pairs_per_day: None,
                ..Default::default()
            },
        )
        .expect("25 paras on 6×4 grid must return best-effort 24-para schedule instead of error");

    assert_eq!(initial.len(), 24, "Expected all 24 open slots filled");
    assert_eq!(unplaced.len(), 1, "Expected exactly 1 overflow para returned as unplaced");

    let active_days = [
        DayOfWeek::Monday,
        DayOfWeek::Tuesday,
        DayOfWeek::Wednesday,
        DayOfWeek::Thursday,
        DayOfWeek::Friday,
        DayOfWeek::Saturday,
    ];
    let optimizer = Optimizer::new(42);
    let (entries, score) = optimizer.optimize_with_options(initial, &ctx, 200, &active_days);

    let mut by_day: HashMap<DayOfWeek, usize> = HashMap::new();
    for e in &entries {
        *by_day.entry(e.day_of_week).or_insert(0) += 1;
    }
    for &d in &active_days {
        assert_eq!(by_day.get(&d).copied().unwrap_or(0), 4, "Expected 4 paras on {:?}, got {:?}", d, by_day);
    }
    assert_eq!(score.hard_conflicts_count, 0, "Expected 0 hard conflicts, got {}", score.hard_conflicts_count);
}

#[test]
fn test_blocked_shared_teachers_placed_cleanly_with_priority_and_swap_repair() {
    // 8 groups × 9 shared teachers × 2 para = 144 paras across 6×4 slots,
    // with 3 shared teachers blocked on specific full days (mimicking the real tight schedule).
    let (ctx, _groups, _time_slots, _lessons, _tids, _sids) = build_para_context(
        8,
        9,
        2,
        &[],
        &[
            (0, DayOfWeek::Monday),
            (1, DayOfWeek::Wednesday),
            (2, DayOfWeek::Friday),
        ],
        &[],
        true,
    );

    let engine = SchedulingEngine::new();
    let (initial, unplaced) = engine
        .generate_best_effort_candidate_with_options(
            &ctx,
            &ScheduleOptions {
                closed_days: vec![],
                prefer_early_days: true,
                max_auto_pairs_per_day: None,
                ..Default::default()
            },
        )
        .expect("Tight schedule with blocked shared teachers must succeed");

    assert!(
        unplaced.is_empty(),
        "Expected 0 unplaced lessons after blocked-slot MRV + swap repair, got {} unplaced",
        unplaced.len()
    );
    assert_eq!(initial.len(), 144, "Expected all 144 lessons placed");

    let active_days = [
        DayOfWeek::Monday,
        DayOfWeek::Tuesday,
        DayOfWeek::Wednesday,
        DayOfWeek::Thursday,
        DayOfWeek::Friday,
        DayOfWeek::Saturday,
    ];
    let optimizer = Optimizer::new(42);
    let (_entries, score) = optimizer.optimize_with_options(initial, &ctx, 200, &active_days);
    assert_eq!(score.hard_conflicts_count, 0, "Expected 0 hard conflicts, got {}", score.hard_conflicts_count);
}

#[test]
fn test_max_auto_pairs_3_keeps_4th_para_empty_and_no_morning_gaps() {
    // 8 groups × 9 subjects × 2 para = 18 para/group.
    // With max_auto_pairs_per_day = Some(3): 4-para MUST stay 100% empty,
    // and NO group day may have an empty 1-para/2-para while a later para is occupied!
    let (ctx, groups, time_slots, lessons, _tids, _sids) =
        build_para_context(8, 9, 2, &[], &[], &[], true);
    let lesson_map: HashMap<Uuid, &Lesson> = lessons.iter().map(|l| (l.id, l)).collect();
    let slot_num: HashMap<Uuid, i32> = time_slots.iter().map(|ts| (ts.id, ts.slot_number)).collect();
    let active_days = [
        DayOfWeek::Monday,
        DayOfWeek::Tuesday,
        DayOfWeek::Wednesday,
        DayOfWeek::Thursday,
        DayOfWeek::Friday,
        DayOfWeek::Saturday,
    ];

    let engine = SchedulingEngine::new();
    let (mut entries, _unplaced) = engine
        .generate_best_effort_candidate_with_options(
            &ctx,
            &ScheduleOptions {
                closed_days: vec![],
                prefer_early_days: true,
                max_auto_pairs_per_day: Some(3),
                ..Default::default()
            },
        )
        .expect("Best-effort 1..3-para generation must succeed");

    // Final compaction pass matching timetable.rs
    SchedulingEngine::compact_schedule_gaps(&ctx, &mut entries, &active_days, true, Some(3));

    for g in &groups {
        let mut by_day: HashMap<DayOfWeek, Vec<i32>> = HashMap::new();
        for e in &entries {
            if lesson_map[&e.lesson_id].group_id == g.id {
                let sn = slot_num[&e.slot_id];
                assert!(
                    sn < 3,
                    "Group {} got slot {} (4-para) even though max_auto_pairs_per_day = Some(3)!",
                    g.name,
                    sn + 1
                );
                by_day.entry(e.day_of_week).or_default().push(sn);
            }
        }
        for (d, mut slots) in by_day {
            slots.sort_unstable();
            slots.dedup();
            // Must start at slot 0 (1-para) with ZERO empty morning holes!
            for (expected, &actual) in slots.iter().enumerate() {
                assert_eq!(
                    actual, expected as i32,
                    "Group {} on {:?} has empty morning/internal para! Expected {:?}, got {:?}",
                    g.name, d, (0..slots.len()).collect::<Vec<_>>(), slots
                );
            }
        }
    }

    let score = ScoringEngine::calculate_score(&entries, &ctx.hard_constraints, &ctx.soft_constraints);
    assert_eq!(score.hard_conflicts_count, 0, "Expected 0 hard conflicts, got {}", score.hard_conflicts_count);
}

#[test]
fn test_compact_schedule_gaps_closes_empty_first_para() {
    // Reproduces exact Screenshot 1 bug: [1, 2, 3] (1-para empty, 2..4-para filled) MUST shift to [0, 1, 2]!
    let (ctx, _groups, time_slots, lessons, _tids, _sids) =
        build_para_context(1, 3, 1, &[], &[], &[], true);
    let slot_num: HashMap<Uuid, i32> = time_slots.iter().map(|ts| (ts.id, ts.slot_number)).collect();
    let active_days = [DayOfWeek::Wednesday];
    let now = Utc::now();

    let mut entries = vec![
        eduflow_domain::entities::timetable::TimetableEntry {
            id: Uuid::new_v4(),
            timetable_id: Uuid::nil(),
            lesson_id: lessons[0].id,
            room_id: ctx.rooms[0].id,
            day_of_week: DayOfWeek::Wednesday,
            slot_id: time_slots[1].id, // 2-para
            is_locked: false,
            created_at: now,
            updated_at: now,
        },
        eduflow_domain::entities::timetable::TimetableEntry {
            id: Uuid::new_v4(),
            timetable_id: Uuid::nil(),
            lesson_id: lessons[1].id,
            room_id: ctx.rooms[0].id,
            day_of_week: DayOfWeek::Wednesday,
            slot_id: time_slots[2].id, // 3-para
            is_locked: false,
            created_at: now,
            updated_at: now,
        },
        eduflow_domain::entities::timetable::TimetableEntry {
            id: Uuid::new_v4(),
            timetable_id: Uuid::nil(),
            lesson_id: lessons[2].id,
            room_id: ctx.rooms[0].id,
            day_of_week: DayOfWeek::Wednesday,
            slot_id: time_slots[3].id, // 4-para
            is_locked: false,
            created_at: now,
            updated_at: now,
        },
    ];

    SchedulingEngine::compact_schedule_gaps(&ctx, &mut entries, &active_days, true, None);

    let mut placed: Vec<i32> = entries.iter().map(|e| slot_num[&e.slot_id]).collect();
    placed.sort_unstable();
    assert_eq!(
        placed,
        vec![0, 1, 2],
        "Expected [1, 2, 3] (empty 1-para) to compact cleanly to [0, 1, 2], got {:?}",
        placed
    );
}

#[test]
fn test_all_assigned_subjects_represented_by_reducing_multi_para_subjects() {
    // 1 group with 10 subjects totaling 22 paras on 6 open days × 3 paras = 18 slots:
    // Subjects 0..=2 have 4, 3, 3 paras (10 paras) and Subjects 3..=9 have 2,2,2,2,2,1,1 (12 paras).
    // In strict 3-para mode (18 slots < 22 paras), ALL 10 distinct subjects MUST appear >= 1 time,
    // by reducing ONLY multi-para subjects!
    let (mut ctx, groups, _time_slots, _lessons, _tids, _sids) =
        build_para_context(1, 10, 1, &[], &[], &[], true);
    let hours = [4, 3, 3, 2, 2, 2, 2, 2, 1, 1];
    for (i, l) in ctx.lessons.iter_mut().enumerate() {
        l.hours_per_week = hours[i];
    }

    let engine = SchedulingEngine::new();
    let (entries, unplaced) = engine
        .generate_best_effort_candidate_with_options(
            &ctx,
            &ScheduleOptions {
                closed_days: vec![],
                prefer_early_days: true,
                max_auto_pairs_per_day: Some(3),
                ..Default::default()
            },
        )
        .expect("Best-effort 3-para schedule with 22 paras across 10 subjects must succeed");

    assert_eq!(entries.len(), 18, "Expected all 18 slots filled");
    assert_eq!(unplaced.len(), 4, "Expected exactly 4 multi-para excesses reduced");

    let lesson_map: HashMap<Uuid, &Lesson> = ctx.lessons.iter().map(|l| (l.id, l)).collect();
    let mut by_subj: HashMap<Uuid, usize> = HashMap::new();
    for e in &entries {
        let l = lesson_map[&e.lesson_id];
        assert_eq!(l.group_id, groups[0].id);
        *by_subj.entry(l.subject_id).or_insert(0) += 1;
    }

    assert_eq!(
        by_subj.len(),
        10,
        "Expected ALL 10 assigned subjects to appear in timetable, got only {}: {:?}",
        by_subj.len(),
        by_subj
    );
    for l in &ctx.lessons {
        let cnt = by_subj.get(&l.subject_id).copied().unwrap_or(0);
        assert!(cnt >= 1, "Subject {} has 0 placed paras!", l.subject_id);
        assert!(cnt <= l.hours_per_week as usize, "Subject {} exceeded assigned hours!", l.subject_id);
    }
}

#[test]
fn test_shift_times_no_conflict_same_para_different_shifts() {
    // Criterion 2: Same teacher in Shift 1 para 1 (08:00-09:20) and Shift 2 para 1 (14:00-15:20) -> NO conflict
    let inst_id = det_uuid(1);
    let now = Utc::now();
    let t1 = det_uuid(9001);
    let g1 = det_uuid(9101);
    let g2 = det_uuid(9102);
    let time_slots = build_four_80min_slots(inst_id);

    let l1 = Lesson {
        id: det_uuid(9201),
        institution_id: inst_id,
        subject_id: det_uuid(9301),
        teacher_ids: vec![t1],
        primary_teacher_id: Some(t1),
        group_id: g1,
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
    };
    let l2 = Lesson {
        id: det_uuid(9202),
        group_id: g2,
        ..l1.clone()
    };

    let mut lessons = HashMap::new();
    lessons.insert(l1.id, l1.clone());
    lessons.insert(l2.id, l2.clone());
    let slot_map: HashMap<Uuid, TimeSlot> = time_slots.iter().map(|ts| (ts.id, ts.clone())).collect();

    let mut group_slot_times: HashMap<Uuid, Vec<(i32, i32)>> = HashMap::new();
    group_slot_times.insert(g1, vec![(480, 560), (565, 645), (650, 730), (735, 815)]); // 08:00..13:35
    group_slot_times.insert(g2, vec![(840, 920), (925, 1005), (1010, 1090), (1095, 1175)]); // 14:00..19:35

    let rule = TeacherOverlapRule {
        lessons: lessons.clone(),
        time_slots: slot_map.clone(),
        group_slot_times: group_slot_times.clone(),
    };

    let e1 = eduflow_domain::entities::timetable::TimetableEntry {
        id: det_uuid(9401),
        timetable_id: Uuid::nil(),
        lesson_id: l1.id,
        room_id: Uuid::nil(),
        day_of_week: DayOfWeek::Monday,
        slot_id: time_slots[0].id, // 08:00-09:20
        is_locked: false,
        created_at: now,
        updated_at: now,
    };
    let e2 = eduflow_domain::entities::timetable::TimetableEntry {
        id: det_uuid(9402),
        timetable_id: Uuid::nil(),
        lesson_id: l2.id,
        room_id: Uuid::nil(),
        day_of_week: DayOfWeek::Monday,
        slot_id: time_slots[0].id, // 14:00-15:20
        is_locked: false,
        created_at: now,
        updated_at: now,
    };

    assert!(
        matches!(rule.evaluate(&e2, &[e1], &serde_json::Value::Null), eduflow_constraints::EvaluationResult::Valid),
        "Shift 1 para 1 (08:00-09:20) and Shift 2 para 1 (14:00-15:20) MUST NOT conflict!"
    );

    // Criterion 3: Overlapping real times on DIFFERENT para numbers -> HardViolation!
    // g1 4-para = 12:15-13:35 (735..815), g2 custom 1-para = 13:00-14:20 (780..860)
    group_slot_times.insert(g2, vec![(780, 860), (865, 945), (950, 1030), (1035, 1115)]);
    let rule_overlap = TeacherOverlapRule {
        lessons,
        time_slots: slot_map,
        group_slot_times,
    };
    let e1_p4 = eduflow_domain::entities::timetable::TimetableEntry {
        id: det_uuid(9403),
        timetable_id: Uuid::nil(),
        lesson_id: l1.id,
        room_id: Uuid::nil(),
        day_of_week: DayOfWeek::Monday,
        slot_id: time_slots[3].id, // 12:15-13:35
        is_locked: false,
        created_at: now,
        updated_at: now,
    };
    let e2_p1 = eduflow_domain::entities::timetable::TimetableEntry {
        id: det_uuid(9404),
        timetable_id: Uuid::nil(),
        lesson_id: l2.id,
        room_id: Uuid::nil(),
        day_of_week: DayOfWeek::Monday,
        slot_id: time_slots[0].id, // 13:00-14:20
        is_locked: false,
        created_at: now,
        updated_at: now,
    };

    assert!(
        matches!(
            rule_overlap.evaluate(&e2_p1, &[e1_p4], &serde_json::Value::Null),
            eduflow_constraints::EvaluationResult::HardViolation(_)
        ),
        "Overlapping clock intervals on DIFFERENT para numbers MUST conflict!"
    );
}

#[test]
fn test_generator_mixed_shifts_zero_teacher_time_overlaps() {
    // Criterion 4: Scheduler + Optimizer on mixed Shift 1 (08:00), Shift 2 (14:00), and
    // custom overlapping group (13:00) sharing the same teachers produces ZERO time overlaps!
    let inst_id = det_uuid(1);
    let now = Utc::now();
    let time_slots = build_four_80min_slots(inst_id);
    let slot_map: HashMap<Uuid, TimeSlot> = time_slots.iter().map(|ts| (ts.id, ts.clone())).collect();
    let room = Room {
        id: Uuid::nil(),
        institution_id: inst_id,
        name: "Virtual".into(),
        number: None,
        building: None,
        floor: None,
        capacity: 999,
        room_type: RoomType::General,
        features: vec![],
        is_active: true,
        notes: None,
        created_at: now,
        updated_at: now,
        is_deleted: false,
    };

    let groups: Vec<Uuid> = (0..3).map(|i| det_uuid(8100 + i)).collect();
    let teachers: Vec<Uuid> = (0..2).map(|i| det_uuid(8200 + i)).collect();
    let mut lessons: Vec<Lesson> = Vec::new();
    let mut seq = 8300u128;
    for &gid in &groups {
        for (si, &tid) in teachers.iter().enumerate() {
            for _ in 0..4 {
                lessons.push(Lesson {
                    id: det_uuid(seq),
                    institution_id: inst_id,
                    subject_id: det_uuid(8400 + si as u128),
                    teacher_ids: vec![tid],
                    primary_teacher_id: Some(tid),
                    group_id: gid,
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
                seq += 1;
            }
        }
    }
    let lesson_map: HashMap<Uuid, Lesson> = lessons.iter().map(|l| (l.id, l.clone())).collect();

    let mut group_slot_times: HashMap<Uuid, Vec<(i32, i32)>> = HashMap::new();
    // Group 0: Shift 1 (08:00..13:35)
    group_slot_times.insert(groups[0], vec![(480, 560), (565, 645), (650, 730), (735, 815)]);
    // Group 1: Shift 2 (14:00..19:35)
    group_slot_times.insert(groups[1], vec![(840, 920), (925, 1005), (1010, 1090), (1095, 1175)]);
    // Group 2: Custom overlapping across Shift 1 para 4 and Shift 2 para 1 (12:45..18:20)
    group_slot_times.insert(groups[2], vec![(765, 845), (850, 930), (935, 1015), (1020, 1100)]);

    let hard_constraints: Vec<Box<dyn ConstraintRule>> = vec![
        Box::new(TeacherOverlapRule {
            lessons: lesson_map.clone(),
            time_slots: slot_map.clone(),
            group_slot_times: group_slot_times.clone(),
        }),
        Box::new(GroupOverlapRule {
            lessons: lesson_map.clone(),
            time_slots: slot_map.clone(),
        }),
    ];
    let soft_constraints: Vec<Box<dyn ConstraintRule>> = vec![
        Box::new(TeacherGapRule {
            lessons: lesson_map.clone(),
            time_slots: slot_map.clone(),
            weight: 2.0,
            group_slot_times: group_slot_times.clone(),
        }),
        Box::new(MaxConsecutiveLessonsRule {
            lessons: lesson_map.clone(),
            time_slots: slot_map.clone(),
            max_consecutive: 3,
            weight: 1.5,
            group_slot_times: group_slot_times.clone(),
        }),
    ];
    let ctx = SchedulerContext {
        lessons,
        rooms: vec![room],
        time_slots: time_slots.clone(),
        hard_constraints,
        soft_constraints,
        soft_configs: vec![],
    };
    let active_days = [
        DayOfWeek::Monday,
        DayOfWeek::Tuesday,
        DayOfWeek::Wednesday,
        DayOfWeek::Thursday,
        DayOfWeek::Friday,
        DayOfWeek::Saturday,
    ];

    let engine = SchedulingEngine::new();
    let (initial, unplaced) = engine
        .generate_best_effort_candidate_with_options(
            &ctx,
            &ScheduleOptions {
                closed_days: vec![],
                prefer_early_days: true,
                max_auto_pairs_per_day: None,
                group_slot_times: group_slot_times.clone(),
            },
        )
        .expect("Mixed-shift schedule must succeed");
    assert!(unplaced.is_empty(), "Expected all mixed-shift lessons placed");

    let optimizer = Optimizer::new(7);
    let (mut best, _) = optimizer.optimize_with_options(initial, &ctx, 200, &active_days);
    SchedulingEngine::compact_schedule_gaps(&ctx, &mut best, &active_days, true, None);
    let score = optimizer.calculate_score(&best, &ctx);
    assert_eq!(score.hard_conflicts_count, 0, "Generator must have ZERO teacher time overlaps");

    // Independent raw clock-interval verification
    for i in 0..best.len() {
        for j in (i + 1)..best.len() {
            let a = &best[i];
            let b = &best[j];
            if a.day_of_week != b.day_of_week {
                continue;
            }
            let la = &lesson_map[&a.lesson_id];
            let lb = &lesson_map[&b.lesson_id];
            let shares_t = la.teacher_ids.iter().any(|t| lb.teacher_ids.contains(t));
            if !shares_t {
                continue;
            }
            let sa = slot_map[&a.slot_id].slot_number as usize;
            let sb = slot_map[&b.slot_id].slot_number as usize;
            let iv_a = group_slot_times[&la.group_id][sa];
            let iv_b = group_slot_times[&lb.group_id][sb];
            assert!(
                !(iv_a.0 < iv_b.1 && iv_b.0 < iv_a.1),
                "Raw clock overlap detected: {:?} vs {:?} on {:?}",
                iv_a,
                iv_b,
                a.day_of_week
            );
        }
    }
}
