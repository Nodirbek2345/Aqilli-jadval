use eduflow_domain::entities::lesson::Lesson;

use eduflow_domain::entities::{Group, Room, Subject, Teacher, TimeSlot};
use eduflow_constraints::rules::hard::*;
use eduflow_constraints::rules::soft::*;
use eduflow_constraints::evaluator::ConstraintRule;
use eduflow_constraints::scoring::ScoringEngine;
use eduflow_scheduler::{SchedulingEngine, SchedulerContext};
use eduflow_optimizer::Optimizer;
use std::collections::HashMap;
use uuid::Uuid;

fn generate_realistic_data() -> SchedulerContext {
    let institution_id = Uuid::new_v4();
    let mut teachers = vec![];
    let mut groups = vec![];
    let mut rooms = vec![];
    let mut subjects = vec![];
    let mut time_slots = vec![];
    let mut lessons = vec![];

    // Generate 30+ teachers
    for i in 0..35 {
        teachers.push(Teacher {
            id: Uuid::new_v4(),
            institution_id,
            full_name: format!("Teacher {}", i),
            short_name: None,
            phone: None,
            email: None,
            department: None,
            min_hours_per_week: 0,
            max_hours_per_week: Some(20),
            preferred_days: vec![],
            notes: None,
            created_at: chrono::Utc::now(),
            updated_at: chrono::Utc::now(),
            is_deleted: false,
        });
    }

    // Generate 15+ rooms
    for i in 0..20 {
        rooms.push(Room {
            id: Uuid::new_v4(),
            institution_id,
            name: format!("Room {}", i),
            number: Some(format!("Room {}", i)),
            building: Some("Main".into()),
            floor: Some(1),
            room_type: eduflow_domain::entities::room::RoomType::General,
            capacity: 30,
            features: vec![],
            is_active: true,
            notes: None,
            created_at: chrono::Utc::now(),
            updated_at: chrono::Utc::now(),
            is_deleted: false,
        });
    }

    // Generate 10+ groups
    for i in 0..12 {
        groups.push(Group {
            id: Uuid::new_v4(),
            institution_id,
            name: format!("Group {}", i),
            code: Some(format!("Group {}", i)),
            year: Some(1),
            student_count: 25,
            department: None,
            shift: None,
            parent_group_id: None,
            notes: None,
            created_at: chrono::Utc::now(),
            updated_at: chrono::Utc::now(),
            is_deleted: false,
        });
    }

    // Generate 20+ subjects
    for i in 0..25 {
        subjects.push(Subject {
            id: Uuid::new_v4(),
            institution_id,
            name: format!("Subject {}", i),
            code: Some(format!("SUB{}", i)),
            short_name: None,
            default_duration: 1,
            subject_type: eduflow_domain::entities::subject::SubjectType::Lecture,
            required_room_features: vec![],
            color: None,
            notes: None,
            is_deleted: false,
            created_at: chrono::Utc::now(),
            updated_at: chrono::Utc::now(),
        });
    }

    // Generate time slots (6 slots total)
    for slot in 0..6 {
        time_slots.push(TimeSlot {
            id: Uuid::new_v4(),
            institution_id,
            slot_number: slot + 1,
            start_time: "08:00".into(),
            end_time: "08:45".into(),
            slot_type: eduflow_domain::entities::time_slot::SlotType::Lesson,
            label: None,
            created_at: chrono::Utc::now(),
        });
    }

    // Generate 200+ lessons
    for i in 0..210 {
        let t_idx = i % teachers.len();
        let g_idx = (i / 2) % groups.len();
        let s_idx = (i / 3) % subjects.len();

        let mut teacher_ids = vec![teachers[t_idx].id];
        if i % 10 == 0 {
            // Team teaching
            teacher_ids.push(teachers[(t_idx + 1) % teachers.len()].id);
        }

        lessons.push(Lesson {
            id: Uuid::new_v4(),
            institution_id,
            subject_id: subjects[s_idx].id,
            group_id: groups[g_idx].id,
            teacher_ids: teacher_ids.clone(),
            primary_teacher_id: Some(teacher_ids[0]),
            preferred_room_id: None,
            hours_per_week: 1,
            duration_slots: if i % 15 == 0 { 2 } else { 1 },
            lesson_type: eduflow_domain::entities::subject::SubjectType::Lecture,
            workload_mode: eduflow_domain::entities::lesson::WorkloadMode::EachTeacherFull,
            teaching_mode: eduflow_domain::entities::lesson::TeachingMode::TeamTeaching,
            notes: None,
            is_deleted: false,
            created_at: chrono::Utc::now(),
            updated_at: chrono::Utc::now(),
        });
    }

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

    let soft_constraints: Vec<Box<dyn ConstraintRule>> = vec![
        Box::new(TeacherGapRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), weight: 1.0, group_slot_times: HashMap::new() }),
        Box::new(GroupGapRule { lessons: lesson_map.clone(), time_slots: slot_map.clone(), weight: 1.0 }),
    ];

    SchedulerContext {
        lessons,
        rooms,
        time_slots,
        hard_constraints,
        soft_constraints,
        soft_configs: vec![],
    }
}

#[test]
fn test_realistic_pilot_pipeline() {
    let ctx = generate_realistic_data();
    
    // Generate
    let engine = SchedulingEngine::new();
    let entries = engine.generate_initial_candidate(&ctx).expect("Should generate candidate");
    
    assert_eq!(entries.len(), 210, "Should schedule all lessons");

    // Optimize
    let optimizer = Optimizer::new(100);
    let (entries, _res) = optimizer.optimize(entries, &ctx, 10);

    // Score
    let score = ScoringEngine::calculate_score(&entries, &ctx.hard_constraints, &ctx.soft_constraints);
    
    // With a simple round-robin generation strategy and 35 teachers for 210 lessons, 
    // it's highly likely we can get 0 hard conflicts.
    // However, if the naive scheduler doesn't guarantee 0, the optimizer should have fixed them
    // or at least reduced them. In a real scenario, the backtrack solver in engine ensures 0 hard conflicts
    // if a feasible schedule exists.
    assert_eq!(score.hard_conflicts_count, 0, "Realistic pilot must have zero hard conflicts");
}
