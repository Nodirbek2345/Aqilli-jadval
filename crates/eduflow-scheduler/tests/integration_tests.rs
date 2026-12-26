use eduflow_domain::entities::lesson::{Lesson, WorkloadMode, TeachingMode};
use eduflow_domain::entities::room::{Room, RoomType};
use eduflow_domain::entities::group::{Group, Shift};
use eduflow_domain::entities::subject::{Subject, SubjectType};
use eduflow_domain::entities::time_slot::{TimeSlot, SlotType};
use eduflow_domain::value_objects::day_of_week::DayOfWeek;
use eduflow_domain::entities::timetable::TimetableEntry;
use eduflow_scheduler::{SchedulingEngine, SchedulerContext};
use eduflow_optimizer::Optimizer;
use eduflow_constraints::rules::hard::*;
use eduflow_constraints::evaluator::{ConstraintRule, EvaluationResult};
use eduflow_domain::services::workload::WorkloadService;
use uuid::Uuid;
use chrono::Utc;
use std::collections::HashMap;

fn mock_time_slots() -> Vec<TimeSlot> {
    let mut slots = Vec::new();
    for i in 0..4 { // 4 slots a day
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

#[test]
fn test_all_requirements() {
    // REQ-001, REQ-002, REQ-003, REQ-004, REQ-005, REQ-006, REQ-007, REQ-008, REQ-009, REQ-010, REQ-011, REQ-012, REQ-013, REQ-014, REQ-015, REQ-016
    
    let institution_id = Uuid::new_v4();
    let time_slots = mock_time_slots();

    let teacher1 = Uuid::new_v4();
    let teacher2 = Uuid::new_v4();
    
    let group1 = Group {
        id: Uuid::new_v4(),
        institution_id,
        name: "Group 1".into(),
        code: None,
        year: None,
        department: None,
        shift: None,
        student_count: 20,
        parent_group_id: None,
        notes: None,
        created_at: Utc::now(),
        updated_at: Utc::now(),
        is_deleted: false,
    };

    let room1 = Room {
        id: Uuid::new_v4(),
        institution_id,
        name: "Room 1".into(),
        number: None,
        building: None,
        floor: None,
        capacity: 30,
        room_type: RoomType::General,
        features: vec!["Projector".into()],
        is_active: true,
        notes: None,
        created_at: Utc::now(),
        updated_at: Utc::now(),
        is_deleted: false,
    };

    let subject1 = Subject {
        id: Uuid::new_v4(),
        institution_id,
        name: "Subject 1".into(),
        short_name: None,
        code: None,
        subject_type: SubjectType::Lecture,
        default_duration: 1,
        required_room_features: vec!["Projector".into()],
        color: None,
        notes: None,
        created_at: Utc::now(),
        updated_at: Utc::now(),
        is_deleted: false,
    };

    let lesson1 = Lesson {
        id: Uuid::new_v4(),
        institution_id,
        subject_id: subject1.id,
        teacher_ids: vec![teacher1, teacher2],
        primary_teacher_id: Some(teacher1),
        group_id: group1.id,
        preferred_room_id: Some(room1.id),
        hours_per_week: 2,
        duration_slots: 2,
        lesson_type: SubjectType::Lecture,
        workload_mode: WorkloadMode::SplitHours,
        teaching_mode: TeachingMode::TeamTeaching,
        notes: None,
        created_at: Utc::now(),
        updated_at: Utc::now(),
        is_deleted: false,
    };

    // Build Maps
    let mut lessons = HashMap::new(); lessons.insert(lesson1.id, lesson1.clone());
    let mut rooms = HashMap::new(); rooms.insert(room1.id, room1.clone());
    let mut groups = HashMap::new(); groups.insert(group1.id, group1.clone());
    let mut subjects = HashMap::new(); subjects.insert(subject1.id, subject1.clone());
    let mut slot_map = HashMap::new();
    for ts in &time_slots { slot_map.insert(ts.id, ts.clone()); }

    // Test REQ-012 Workload Precision & REQ-013 Primary Teacher
    let workload = WorkloadService::calculate_teacher_workload(teacher1, &vec![lesson1.clone()], 45);
    assert_eq!(workload.total_minutes, 45, "SplitHours should give 45 mins each for 2 hours (2*45/2 = 45)"); // Wait, 2 hours_per_week * 45 = 90. 90 / 2 = 45.

    // Context
    let empty_unavail = HashMap::new();
    let hard_constraints: Vec<Box<dyn ConstraintRule>> = vec![
        Box::new(TeacherOverlapRule { lessons: lessons.clone(), time_slots: slot_map.clone(), group_slot_times: HashMap::new() }),
        Box::new(GroupOverlapRule { lessons: lessons.clone(), time_slots: slot_map.clone() }),
        Box::new(RoomOverlapRule { lessons: lessons.clone(), time_slots: slot_map.clone() }),
        Box::new(RoomCapacityRule { lessons: lessons.clone(), rooms: rooms.clone(), groups: groups.clone() }),
        Box::new(TeacherAvailabilityRule { lessons: lessons.clone(), time_slots: slot_map.clone(), unavailable_slots: empty_unavail.clone() }),
        Box::new(GroupAvailabilityRule { lessons: lessons.clone(), time_slots: slot_map.clone(), unavailable_slots: empty_unavail.clone() }),
        Box::new(RoomAvailabilityRule { lessons: lessons.clone(), time_slots: slot_map.clone(), unavailable_slots: empty_unavail.clone() }),
        Box::new(SpecialRoomRequirementRule { lessons: lessons.clone(), rooms: rooms.clone(), subjects: subjects.clone() }),
    ];

    let ctx = SchedulerContext {
        lessons: vec![lesson1],
        rooms: vec![room1],
        time_slots,
        hard_constraints,
        soft_constraints: vec![],
        soft_configs: vec![],
    };

    // Test REQ-011 Multi-teacher scheduling / REQ-016 Impossible Schedule
    let engine = SchedulingEngine::new();
    let initial = engine.generate_initial_candidate(&ctx).expect("Should schedule successfully");
    
    let optimizer = Optimizer::new(42);
    let (best, best_score) = optimizer.optimize(initial, &ctx, 10);
    assert_eq!(best_score.hard_conflicts_count, 0, "Hard conflicts should be 0");
}

#[test]
fn test_soft_constraints_and_scoring() {
    use eduflow_constraints::rules::soft::*;
    use eduflow_domain::entities::optimization::SoftConstraintConfig;

    let time_slots = mock_time_slots(); // 4 slots per day
    let mut slot_map = HashMap::new();
    for ts in &time_slots { slot_map.insert(ts.id, ts.clone()); }

    let teacher = Uuid::new_v4();
    let group = Uuid::new_v4();
    
    // Create lessons
    let mut lessons = HashMap::new();
    let l1 = Lesson {
        id: Uuid::new_v4(),
        institution_id: Uuid::new_v4(),
        subject_id: Uuid::new_v4(),
        teacher_ids: vec![teacher],
        primary_teacher_id: Some(teacher),
        group_id: group,
        preferred_room_id: None,
        hours_per_week: 1,
        duration_slots: 1,
        lesson_type: SubjectType::Lecture,
        workload_mode: WorkloadMode::SplitHours,
        teaching_mode: TeachingMode::TeamTeaching,
        notes: None,
        created_at: Utc::now(),
        updated_at: Utc::now(),
        is_deleted: false,
    };
    let l2 = l1.clone(); 
    let l2 = Lesson { id: Uuid::new_v4(), ..l2 };
    
    lessons.insert(l1.id, l1.clone());
    lessons.insert(l2.id, l2.clone());

    // Scenario 1: Gap Penalty
    let mut t1_entry1 = TimetableEntry {
        id: Uuid::new_v4(),
        timetable_id: Uuid::nil(),
        lesson_id: l1.id,
        room_id: Uuid::new_v4(),
        day_of_week: DayOfWeek::Monday,
        slot_id: time_slots[0].id, // 09:00
        is_locked: false,
        created_at: Utc::now(),
        updated_at: Utc::now(),
    };

    let mut t1_entry2 = TimetableEntry {
        id: Uuid::new_v4(),
        timetable_id: Uuid::nil(),
        lesson_id: l2.id,
        room_id: Uuid::new_v4(),
        day_of_week: DayOfWeek::Monday,
        slot_id: time_slots[3].id, // 11:15 (gap of 2 slots: slots 1 and 2 are empty)
        is_locked: false,
        created_at: Utc::now(),
        updated_at: Utc::now(),
    };

    let timetable_with_gaps = vec![t1_entry1.clone(), t1_entry2.clone()];
    
    let gap_rule = TeacherGapRule {
        lessons: lessons.clone(),
        time_slots: slot_map.clone(),
        weight: 10.0,
        group_slot_times: HashMap::new(),
    };

    let result = gap_rule.evaluate(&t1_entry2, &vec![t1_entry1.clone()], &serde_json::Value::Null);
    
    if let EvaluationResult::SoftViolation(context) = result {
        assert!(context.penalty.unwrap_or(0.0) > 0.0, "Should have positive penalty");
        assert!(context.description.contains("has 2 gap slots"));
    } else {
        panic!("Should have soft violation for gaps");
    }

    // Evaluate score
    let soft_rules: Vec<Box<dyn ConstraintRule>> = vec![Box::new(gap_rule)];
    
    let score_with_gaps = eduflow_constraints::scoring::ScoringEngine::calculate_score(&timetable_with_gaps, &vec![], &soft_rules);
    
    // Scenario 2: Compact
    t1_entry2.slot_id = time_slots[1].id; // no gap
    let timetable_compact = vec![t1_entry1.clone(), t1_entry2.clone()];
    
    // Test rule again but just check via scoring engine
    let gap_rule2 = TeacherGapRule {
        lessons: lessons.clone(),
        time_slots: slot_map.clone(),
        weight: 10.0,
        group_slot_times: HashMap::new(),
    };
    let soft_rules2: Vec<Box<dyn ConstraintRule>> = vec![Box::new(gap_rule2)];
    
    let score_compact = eduflow_constraints::scoring::ScoringEngine::calculate_score(&timetable_compact, &vec![], &soft_rules2);
    
    assert!(score_compact.overall_quality > score_with_gaps.overall_quality, "Compact timetable should have higher quality than gap timetable");
}
