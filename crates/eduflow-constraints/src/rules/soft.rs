use crate::evaluator::{ConstraintRule, EvaluationResult};
use eduflow_domain::entities::timetable::TimetableEntry;
use eduflow_domain::entities::lesson::Lesson;
use eduflow_domain::entities::time_slot::TimeSlot;
use eduflow_domain::entities::conflict::{ConflictContext, Severity, ResourceType};
use std::collections::HashMap;
use uuid::Uuid;

pub struct MaxConsecutiveLessonsRule {
    pub lessons: HashMap<Uuid, Lesson>,
    pub time_slots: HashMap<Uuid, TimeSlot>,
    pub max_consecutive: i32,
    pub weight: f64,
}

impl ConstraintRule for MaxConsecutiveLessonsRule {
    fn evaluate(&self, entry: &TimetableEntry, timetable: &[TimetableEntry], _args: &serde_json::Value) -> EvaluationResult {
        let entry_lesson = match self.lessons.get(&entry.lesson_id) {
            Some(l) => l,
            None => return EvaluationResult::Valid,
        };

        let mut max_penalty = 0.0;
        let mut max_excess_teacher = None;
        let mut max_found_global = 0;

        for teacher_id in &entry_lesson.teacher_ids {
            let mut teacher_slots = Vec::new();
            
            for existing in timetable {
                if existing.day_of_week == entry.day_of_week {
                    if let Some(l) = self.lessons.get(&existing.lesson_id) {
                        if l.teacher_ids.contains(teacher_id) {
                            if let Some(slot) = self.time_slots.get(&existing.slot_id) {
                                for i in 0..l.duration_slots {
                                    teacher_slots.push(slot.slot_number + i);
                                }
                            }
                        }
                    }
                }
            }
            
            if let Some(slot) = self.time_slots.get(&entry.slot_id) {
                for i in 0..entry_lesson.duration_slots {
                    teacher_slots.push(slot.slot_number + i);
                }
            }

            teacher_slots.sort_unstable();
            teacher_slots.dedup();

            let mut current_consecutive = 0;
            let mut max_found = 0;
            let mut last_slot = -2;

            for s in teacher_slots {
                if s == last_slot + 1 {
                    current_consecutive += 1;
                } else {
                    current_consecutive = 1;
                }
                if current_consecutive > max_found {
                    max_found = current_consecutive;
                }
                last_slot = s;
            }

            if max_found > self.max_consecutive {
                let excess = (max_found - self.max_consecutive) as f64;
                let penalty = (excess * excess) * self.weight;
                if penalty > max_penalty {
                    max_penalty = penalty;
                    max_excess_teacher = Some(*teacher_id);
                    max_found_global = max_found;
                }
            }
        }

        if max_penalty > 0.0 {
            EvaluationResult::SoftViolation(ConflictContext {
                rule_id: "max_consecutive".into(),
                description: format!("Teacher has {} consecutive slots (max allowed {})", max_found_global, self.max_consecutive),
                lesson_ids: vec![entry.lesson_id],
                teacher_ids: max_excess_teacher.map(|t| vec![t]).unwrap_or_default(),
                group_id: None,
                room_id: None,
                day: Some(entry.day_of_week),
                time_interval: None,
                candidate_slot_id: Some(entry.slot_id),
                conflicting_lesson_ids: vec![],
                conflicting_teacher_ids: vec![],
                conflicting_group_id: None,
                conflicting_room_id: None,
                severity: Severity::Warning,
                penalty: Some(max_penalty),
                rejection_reason: Some("Excessive consecutive classes".into()),
                affected_resource: Some(ResourceType::Teacher),
                suggested_action: Some("Move lesson to a different day or time to break the sequence.".into()),
            })
        } else {
            EvaluationResult::Valid
        }
    }
}

pub struct TeacherGapRule {
    pub lessons: HashMap<Uuid, Lesson>,
    pub time_slots: HashMap<Uuid, TimeSlot>,
    pub weight: f64,
}

impl ConstraintRule for TeacherGapRule {
    fn evaluate(&self, entry: &TimetableEntry, timetable: &[TimetableEntry], _args: &serde_json::Value) -> EvaluationResult {
        let entry_lesson = match self.lessons.get(&entry.lesson_id) {
            Some(l) => l,
            None => return EvaluationResult::Valid,
        };

        let mut max_penalty = 0.0;
        let mut max_gaps = 0;
        let mut max_gap_teacher = None;

        for teacher_id in &entry_lesson.teacher_ids {
            let mut teacher_slots = Vec::new();
            
            for existing in timetable {
                if existing.day_of_week == entry.day_of_week {
                    if let Some(l) = self.lessons.get(&existing.lesson_id) {
                        if l.teacher_ids.contains(teacher_id) {
                            if let Some(slot) = self.time_slots.get(&existing.slot_id) {
                                for i in 0..l.duration_slots {
                                    teacher_slots.push(slot.slot_number + i);
                                }
                            }
                        }
                    }
                }
            }
            
            if let Some(slot) = self.time_slots.get(&entry.slot_id) {
                for i in 0..entry_lesson.duration_slots {
                    teacher_slots.push(slot.slot_number + i);
                }
            }

            if teacher_slots.len() < 2 { continue; }

            teacher_slots.sort_unstable();
            teacher_slots.dedup();

            let first = *teacher_slots.first().unwrap();
            let last = *teacher_slots.last().unwrap();
            let total_span = (last - first + 1) as usize;
            let gaps = total_span - teacher_slots.len();

            if gaps > 0 {
                let penalty = (gaps as f64) * self.weight;
                if penalty > max_penalty {
                    max_penalty = penalty;
                    max_gaps = gaps;
                    max_gap_teacher = Some(*teacher_id);
                }
            }
        }

        if max_penalty > 0.0 {
            EvaluationResult::SoftViolation(ConflictContext {
                rule_id: "teacher_gap".into(),
                description: format!("Teacher has {} gap slots", max_gaps),
                lesson_ids: vec![entry.lesson_id],
                teacher_ids: max_gap_teacher.map(|t| vec![t]).unwrap_or_default(),
                group_id: None,
                room_id: None,
                day: Some(entry.day_of_week),
                time_interval: None,
                candidate_slot_id: Some(entry.slot_id),
                conflicting_lesson_ids: vec![],
                conflicting_teacher_ids: vec![],
                conflicting_group_id: None,
                conflicting_room_id: None,
                severity: Severity::Warning,
                penalty: Some(max_penalty),
                rejection_reason: Some("Too many gaps".into()),
                affected_resource: Some(ResourceType::Teacher),
                suggested_action: Some("Compact schedule by moving lesson adjacent to existing blocks.".into()),
            })
        } else {
            EvaluationResult::Valid
        }
    }
}

pub struct GroupGapRule {
    pub lessons: HashMap<Uuid, Lesson>,
    pub time_slots: HashMap<Uuid, TimeSlot>,
    pub weight: f64,
}

impl ConstraintRule for GroupGapRule {
    fn evaluate(&self, entry: &TimetableEntry, timetable: &[TimetableEntry], _args: &serde_json::Value) -> EvaluationResult {
        let entry_lesson = match self.lessons.get(&entry.lesson_id) {
            Some(l) => l,
            None => return EvaluationResult::Valid,
        };

        let group_id = entry_lesson.group_id;
        let mut group_slots = Vec::new();
        
        for existing in timetable {
            if existing.day_of_week == entry.day_of_week {
                if let Some(l) = self.lessons.get(&existing.lesson_id) {
                    if l.group_id == group_id {
                        if let Some(slot) = self.time_slots.get(&existing.slot_id) {
                            for i in 0..l.duration_slots {
                                group_slots.push(slot.slot_number + i);
                            }
                        }
                    }
                }
            }
        }
        
        if let Some(slot) = self.time_slots.get(&entry.slot_id) {
            for i in 0..entry_lesson.duration_slots {
                group_slots.push(slot.slot_number + i);
            }
        }

        if group_slots.len() < 2 {
            return EvaluationResult::Valid;
        }

        group_slots.sort_unstable();
        group_slots.dedup();

        let first = *group_slots.first().unwrap();
        let last = *group_slots.last().unwrap();
        let total_span = (last - first + 1) as usize;
        let gaps = total_span - group_slots.len();

        if gaps > 0 {
            let penalty = (gaps as f64) * self.weight;
            EvaluationResult::SoftViolation(ConflictContext {
                rule_id: "group_gap".into(),
                description: format!("Group has {} gap slots", gaps),
                lesson_ids: vec![entry.lesson_id],
                teacher_ids: vec![],
                group_id: Some(group_id),
                room_id: None,
                day: Some(entry.day_of_week),
                time_interval: None,
                candidate_slot_id: Some(entry.slot_id),
                conflicting_lesson_ids: vec![],
                conflicting_teacher_ids: vec![],
                conflicting_group_id: None,
                conflicting_room_id: None,
                severity: Severity::Warning,
                penalty: Some(penalty),
                rejection_reason: Some("Gaps for students".into()),
                affected_resource: Some(ResourceType::Group),
                suggested_action: Some("Compact student schedule by closing the gap.".into()),
            })
        } else {
            EvaluationResult::Valid
        }
    }
}

pub struct RoomTimeUtilizationRule {
    pub time_slots: HashMap<Uuid, TimeSlot>,
    pub weight: f64,
    pub ideal_utilization_ratio: f64,
}

impl ConstraintRule for RoomTimeUtilizationRule {
    fn evaluate(&self, entry: &TimetableEntry, timetable: &[TimetableEntry], _args: &serde_json::Value) -> EvaluationResult {
        let mut used_slots = 1;
        for existing in timetable {
            if existing.room_id == entry.room_id { used_slots += 1; }
        }
        
        let total_available = self.time_slots.len() * 6; 
        let ratio = (used_slots as f64) / (total_available as f64).max(1.0);
        
        if ratio < self.ideal_utilization_ratio {
            let diff = self.ideal_utilization_ratio - ratio;
            let penalty = diff * self.weight;
            EvaluationResult::SoftViolation(ConflictContext {
                rule_id: "room_time_utilization".into(),
                description: format!("Room utilization is {:.1}%, below ideal {:.1}%", ratio * 100.0, self.ideal_utilization_ratio * 100.0),
                lesson_ids: vec![entry.lesson_id],
                teacher_ids: vec![],
                group_id: None,
                room_id: Some(entry.room_id),
                day: Some(entry.day_of_week),
                time_interval: None,
                candidate_slot_id: Some(entry.slot_id),
                conflicting_lesson_ids: vec![],
                conflicting_teacher_ids: vec![],
                conflicting_group_id: None,
                conflicting_room_id: None,
                severity: Severity::Info,
                penalty: Some(penalty),
                rejection_reason: None,
                affected_resource: Some(ResourceType::Room),
                suggested_action: Some("Assign more classes to this room to increase utilization.".into()),
            })
        } else {
            EvaluationResult::Valid
        }
    }
}

pub struct RoomCapacityEfficiencyRule {
    pub lessons: HashMap<Uuid, Lesson>,
    pub rooms: HashMap<Uuid, eduflow_domain::entities::room::Room>,
    pub groups: HashMap<Uuid, eduflow_domain::entities::group::Group>,
    pub weight: f64,
}

impl ConstraintRule for RoomCapacityEfficiencyRule {
    fn evaluate(&self, entry: &TimetableEntry, _timetable: &[TimetableEntry], _args: &serde_json::Value) -> EvaluationResult {
        let lesson = match self.lessons.get(&entry.lesson_id) {
            Some(l) => l, None => return EvaluationResult::Valid,
        };
        let group = match self.groups.get(&lesson.group_id) {
            Some(g) => g, None => return EvaluationResult::Valid,
        };
        let room = match self.rooms.get(&entry.room_id) {
            Some(r) => r, None => return EvaluationResult::Valid,
        };

        if group.student_count <= room.capacity {
            let unused_seats = room.capacity - group.student_count;
            if unused_seats > 10 { // Threshold for inefficiency
                let penalty = (unused_seats as f64) * 0.1 * self.weight;
                return EvaluationResult::SoftViolation(ConflictContext {
                    rule_id: "room_capacity_efficiency".into(),
                    description: format!("{} unused seats in room", unused_seats),
                    lesson_ids: vec![entry.lesson_id],
                    teacher_ids: vec![],
                    group_id: Some(lesson.group_id),
                    room_id: Some(entry.room_id),
                    day: Some(entry.day_of_week),
                    time_interval: None,
                    candidate_slot_id: Some(entry.slot_id),
                    conflicting_lesson_ids: vec![],
                    conflicting_teacher_ids: vec![],
                    conflicting_group_id: None,
                    conflicting_room_id: None,
                    severity: Severity::Info,
                    penalty: Some(penalty),
                    rejection_reason: None,
                    affected_resource: Some(ResourceType::Room),
                    suggested_action: Some("Consider placing this class in a smaller room.".into()),
                });
            }
        }
        EvaluationResult::Valid
    }
}

pub struct RoomDistributionBalanceRule {
    pub rooms: HashMap<Uuid, eduflow_domain::entities::room::Room>,
    pub weight: f64,
}

impl ConstraintRule for RoomDistributionBalanceRule {
    fn evaluate(&self, entry: &TimetableEntry, timetable: &[TimetableEntry], _args: &serde_json::Value) -> EvaluationResult {
        let target_room = match self.rooms.get(&entry.room_id) {
            Some(r) => r,
            None => return EvaluationResult::Valid,
        };

        // Find comparable rooms (same type, and roughly same capacity within +/- 10)
        let comparable_rooms: Vec<&eduflow_domain::entities::room::Room> = self.rooms.values()
            .filter(|r| r.room_type == target_room.room_type && (r.capacity as isize - target_room.capacity as isize).abs() <= 10)
            .collect();
            
        if comparable_rooms.len() <= 1 {
            return EvaluationResult::Valid;
        }

        // Count usages for comparable rooms
        let mut usages = HashMap::new();
        for r in &comparable_rooms {
            usages.insert(r.id, 0);
        }
        
        for existing in timetable {
            if let Some(count) = usages.get_mut(&existing.room_id) {
                *count += 1;
            }
        }
        
        // Add candidate
        if let Some(count) = usages.get_mut(&entry.room_id) {
            *count += 1;
        }
        
        // Calculate mean usage
        let total_usage: usize = usages.values().sum();
        let mean = total_usage as f64 / comparable_rooms.len() as f64;
        
        let target_usage = *usages.get(&entry.room_id).unwrap() as f64;
        
        if target_usage > mean + 1.0 { // Allow some slack
            let deviation = target_usage - mean;
            let penalty = deviation * self.weight;
            return EvaluationResult::SoftViolation(ConflictContext {
                rule_id: "room_distribution_balance".into(),
                description: format!("Room has {} usages, higher than peer average {:.1}", target_usage, mean),
                lesson_ids: vec![entry.lesson_id],
                teacher_ids: vec![],
                group_id: None,
                room_id: Some(entry.room_id),
                day: Some(entry.day_of_week),
                time_interval: None,
                candidate_slot_id: Some(entry.slot_id),
                conflicting_lesson_ids: vec![],
                conflicting_teacher_ids: vec![],
                conflicting_group_id: None,
                conflicting_room_id: None,
                severity: Severity::Info,
                penalty: Some(penalty),
                rejection_reason: None,
                affected_resource: Some(ResourceType::Room),
                suggested_action: Some("Use a less heavily booked comparable room.".into()),
            });
        }

        EvaluationResult::Valid
    }
}

pub struct SubjectDistributionRule {
    pub lessons: HashMap<Uuid, Lesson>,
    pub weight: f64,
    pub pattern: Option<eduflow_domain::entities::optimization::DistributionPattern>,
}

impl ConstraintRule for SubjectDistributionRule {
    fn evaluate(&self, entry: &TimetableEntry, timetable: &[TimetableEntry], _args: &serde_json::Value) -> EvaluationResult {
        let entry_lesson = match self.lessons.get(&entry.lesson_id) {
            Some(l) => l, None => return EvaluationResult::Valid,
        };

        let subject_id = entry_lesson.subject_id;
        let group_id = entry_lesson.group_id;
        
        let mut daily_counts_map: HashMap<eduflow_domain::value_objects::day_of_week::DayOfWeek, usize> = HashMap::new();
        
        for existing in timetable {
            if let Some(l) = self.lessons.get(&existing.lesson_id) {
                if l.subject_id == subject_id && l.group_id == group_id {
                    *daily_counts_map.entry(existing.day_of_week).or_insert(0) += 1;
                }
            }
        }
        
        *daily_counts_map.entry(entry.day_of_week).or_insert(0) += 1;

        if daily_counts_map.values().sum::<usize>() <= 1 {
            return EvaluationResult::Valid;
        }

        if let Some(pattern) = &self.pattern {
            let mut actual_counts: Vec<usize> = daily_counts_map.values().cloned().collect();
            actual_counts.sort_unstable_by(|a, b| b.cmp(a)); // Descending

            let mut ideal_counts: Vec<usize> = pattern.daily_counts.iter().map(|&x| x as usize).collect();
            ideal_counts.sort_unstable_by(|a, b| b.cmp(a));

            let max_len = std::cmp::max(actual_counts.len(), ideal_counts.len());
            actual_counts.resize(max_len, 0);
            ideal_counts.resize(max_len, 0);

            let mut diff = 0;
            for i in 0..max_len {
                diff += (actual_counts[i] as isize - ideal_counts[i] as isize).abs();
            }

            // diff/2 is the number of "moved" lessons to fix the pattern
            if diff > 0 {
                let penalty = (diff as f64 / 2.0) * self.weight * pattern.penalty;
                return EvaluationResult::SoftViolation(ConflictContext {
                    rule_id: "subject_distribution".into(),
                    description: format!("Subject distribution {:?} deviates from ideal pattern {:?}", actual_counts, ideal_counts),
                    lesson_ids: vec![entry.lesson_id],
                    teacher_ids: vec![],
                    group_id: Some(group_id),
                    room_id: None,
                    day: Some(entry.day_of_week),
                    time_interval: None,
                    candidate_slot_id: Some(entry.slot_id),
                    conflicting_lesson_ids: vec![],
                    conflicting_teacher_ids: vec![],
                    conflicting_group_id: None,
                    conflicting_room_id: None,
                    severity: Severity::Info,
                    penalty: Some(penalty),
                    rejection_reason: None,
                    affected_resource: Some(ResourceType::Subject),
                    suggested_action: Some("Distribute the subject according to the target pattern.".into()),
                });
            }
        }

        EvaluationResult::Valid
    }
}
