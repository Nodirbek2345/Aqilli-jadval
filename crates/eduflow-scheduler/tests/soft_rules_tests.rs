use eduflow_domain::entities::lesson::{Lesson, WorkloadMode, TeachingMode};
use eduflow_domain::entities::time_slot::{TimeSlot, SlotType};
use eduflow_domain::value_objects::day_of_week::DayOfWeek;
use eduflow_domain::entities::timetable::TimetableEntry;
use eduflow_domain::entities::subject::SubjectType;
use eduflow_constraints::rules::soft::*;
use eduflow_constraints::evaluator::{ConstraintRule, EvaluationResult};
use eduflow_constraints::scoring::ScoringEngine;
use uuid::Uuid;
use chrono::Utc;
use std::collections::HashMap;

fn mock_time_slots() -> Vec<TimeSlot> {
    let mut slots = Vec::new();
    for i in 0..6 {
        slots.push(TimeSlot {
            id: Uuid::new_v4(),
            institution_id: Uuid::new_v4(),
            slot_number: i,
            start_time: format!("0{}:00", 9 + i),
            end_time: format!("0{}:45", 9 + i),
            slot_type: SlotType::Lesson,
            label: None,
            created_at: Utc::now(),
        });
    }
    slots
}

fn mock_lesson(teacher_ids: Vec<Uuid>, group_id: Uuid, duration_slots: i32) -> Lesson {
    Lesson {
        id: Uuid::new_v4(),
        institution_id: Uuid::new_v4(),
        subject_id: Uuid::new_v4(),
        teacher_ids: teacher_ids.clone(),
        primary_teacher_id: teacher_ids.first().copied(),
        group_id,
        preferred_room_id: None,
        hours_per_week: duration_slots,
        duration_slots,
        lesson_type: SubjectType::Lecture,
        workload_mode: WorkloadMode::SplitHours,
        teaching_mode: TeachingMode::TeamTeaching,
        notes: None,
        created_at: Utc::now(),
        updated_at: Utc::now(),
        is_deleted: false,
    }
}

#[test]
fn test_teacher_consecutive_penalty() {
    let t1 = Uuid::new_v4();
    let group = Uuid::new_v4();
    let l1 = mock_lesson(vec![t1], group, 1);
    let mut lessons = HashMap::new();
    lessons.insert(l1.id, l1.clone());

    let slots = mock_time_slots();
    let mut slot_map = HashMap::new();
    for s in &slots { slot_map.insert(s.id, s.clone()); }

    let e1 = TimetableEntry { id: Uuid::new_v4(), timetable_id: Uuid::nil(), lesson_id: l1.id, room_id: Uuid::new_v4(), day_of_week: DayOfWeek::Monday, slot_id: slots[0].id, is_locked: false, created_at: Utc::now(), updated_at: Utc::now() };
    let e2 = TimetableEntry { id: Uuid::new_v4(), timetable_id: Uuid::nil(), lesson_id: l1.id, room_id: Uuid::new_v4(), day_of_week: DayOfWeek::Monday, slot_id: slots[1].id, is_locked: false, created_at: Utc::now(), updated_at: Utc::now() };
    let e3 = TimetableEntry { id: Uuid::new_v4(), timetable_id: Uuid::nil(), lesson_id: l1.id, room_id: Uuid::new_v4(), day_of_week: DayOfWeek::Monday, slot_id: slots[2].id, is_locked: false, created_at: Utc::now(), updated_at: Utc::now() };
    let e4 = TimetableEntry { id: Uuid::new_v4(), timetable_id: Uuid::nil(), lesson_id: l1.id, room_id: Uuid::new_v4(), day_of_week: DayOfWeek::Monday, slot_id: slots[3].id, is_locked: false, created_at: Utc::now(), updated_at: Utc::now() };

    let rule = MaxConsecutiveLessonsRule { lessons, time_slots: slot_map, max_consecutive: 3, weight: 10.0, group_slot_times: HashMap::new() };
    
    // Evaluate e4 given e1, e2, e3 are already there
    let res = rule.evaluate(&e4, &vec![e1, e2, e3], &serde_json::Value::Null);
    
    if let EvaluationResult::SoftViolation(ctx) = res {
        assert!(ctx.description.contains("4 consecutive"));
    } else {
        panic!("Should have flagged max consecutive");
    }
}

#[test]
fn test_multi_teacher_gap() {
    let t1 = Uuid::new_v4();
    let t2 = Uuid::new_v4();
    let group = Uuid::new_v4();
    let l1 = mock_lesson(vec![t1, t2], group, 1);
    let mut lessons = HashMap::new();
    lessons.insert(l1.id, l1.clone());

    let slots = mock_time_slots();
    let mut slot_map = HashMap::new();
    for s in &slots { slot_map.insert(s.id, s.clone()); }

    let e1 = TimetableEntry { id: Uuid::new_v4(), timetable_id: Uuid::nil(), lesson_id: l1.id, room_id: Uuid::new_v4(), day_of_week: DayOfWeek::Monday, slot_id: slots[0].id, is_locked: false, created_at: Utc::now(), updated_at: Utc::now() };
    let e2 = TimetableEntry { id: Uuid::new_v4(), timetable_id: Uuid::nil(), lesson_id: l1.id, room_id: Uuid::new_v4(), day_of_week: DayOfWeek::Monday, slot_id: slots[2].id, is_locked: false, created_at: Utc::now(), updated_at: Utc::now() };

    let rule = TeacherGapRule { lessons, time_slots: slot_map, weight: 5.0, group_slot_times: HashMap::new() };
    
    let res = rule.evaluate(&e2, &vec![e1], &serde_json::Value::Null);
    
    if let EvaluationResult::SoftViolation(ctx) = res {
        assert!(ctx.description.contains("1 gap"));
        assert_eq!(ctx.penalty.unwrap(), 5.0);
    } else {
        panic!("Should have gap");
    }
}

#[test]
fn test_impossible_schedule_diagnostics() {
    use eduflow_scheduler::{SchedulerContext, SchedulingEngine};
    use eduflow_domain::entities::room::{Room, RoomType};
    use eduflow_constraints::rules::hard::RoomOverlapRule;
    
    let t1 = Uuid::new_v4();
    let group = Uuid::new_v4();
    let room_id = Uuid::new_v4();
    
    let l1 = mock_lesson(vec![t1], group, 24); // 24 hours per week - impossible to fit in 1 room with only 4 slots/day!
    
    let slots = mock_time_slots(); // 6 slots
    
    let room = Room {
        id: room_id, institution_id: Uuid::new_v4(), name: "Room".into(), number: None, building: None, floor: None, capacity: 30, room_type: RoomType::General, features: vec![], is_active: true, notes: None, created_at: Utc::now(), updated_at: Utc::now(), is_deleted: false,
    };
    
    let mut lessons = HashMap::new(); lessons.insert(l1.id, l1.clone());
    let mut slot_map = HashMap::new(); for s in &slots { slot_map.insert(s.id, s.clone()); }

    let hard_rules: Vec<Box<dyn ConstraintRule>> = vec![
        Box::new(RoomOverlapRule { lessons: lessons.clone(), time_slots: slot_map }),
    ];

    let ctx = SchedulerContext {
        lessons: vec![l1],
        rooms: vec![room],
        time_slots: slots,
        hard_constraints: hard_rules,
        soft_constraints: vec![],
        soft_configs: vec![],
    };

    let engine = SchedulingEngine::new();
    let result = engine.generate_initial_candidate(&ctx);
    
    match result {
        Err(eduflow_domain::errors::DomainError::Unfeasible { reason, blocking_constraints, .. }) => {
            assert!(reason.contains("Exhausted domain"));
            assert!(blocking_constraints.contains(&"room_overlap".to_string()));
        }
        _ => panic!("Expected unfeasible error"),
    }
}
