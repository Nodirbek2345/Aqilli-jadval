use crate::evaluator::{ConstraintRule, EvaluationResult};
use crate::rules::time_utils::{
    count_time_gaps, max_consecutive_by_time, resolve_group_interval_minutes,
    MAX_BREAK_MINUTES_BEFORE_GAP,
};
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
    pub group_slot_times: HashMap<Uuid, Vec<(i32, i32)>>,
}

impl ConstraintRule for MaxConsecutiveLessonsRule {
    fn evaluate(&self, entry: &TimetableEntry, timetable: &[TimetableEntry], _args: &serde_json::Value) -> EvaluationResult {
        let entry_lesson = match self.lessons.get(&entry.lesson_id) {
            Some(l) => l,
            None => return EvaluationResult::Valid,
        };

        let use_times = !self.group_slot_times.is_empty();
        let mut max_penalty = 0.0;
        let mut max_excess_teacher = None;
        let mut max_found_global = 0;

        for teacher_id in &entry_lesson.teacher_ids {
            let max_found = if use_times {
                let mut intervals: Vec<(i32, i32)> = Vec::new();
                let mut all_resolved = true;
                for existing in timetable {
                    if existing.day_of_week == entry.day_of_week {
                        if let Some(l) = self.lessons.get(&existing.lesson_id) {
                            if l.teacher_ids.contains(teacher_id) {
                                if let Some(slot) = self.time_slots.get(&existing.slot_id) {
                                    if let Some(iv) = resolve_group_interval_minutes(
                                        l.group_id,
                                        slot.slot_number,
                                        l.duration_slots,
                                        &self.group_slot_times,
                                    ) {
                                        intervals.push(iv);
                                    } else {
                                        all_resolved = false;
                                    }
                                }
                            }
                        }
                    }
                }
                if let Some(slot) = self.time_slots.get(&entry.slot_id) {
                    if let Some(iv) = resolve_group_interval_minutes(
                        entry_lesson.group_id,
                        slot.slot_number,
                        entry_lesson.duration_slots,
                        &self.group_slot_times,
                    ) {
                        if !intervals.contains(&iv) {
                            intervals.push(iv);
                        }
                    } else {
                        all_resolved = false;
                    }
                }
                if all_resolved {
                    max_consecutive_by_time(&mut intervals, MAX_BREAK_MINUTES_BEFORE_GAP)
                } else {
                    self.max_consecutive_by_slot(entry, entry_lesson, timetable, teacher_id)
                }
            } else {
                self.max_consecutive_by_slot(entry, entry_lesson, timetable, teacher_id)
            };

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

impl MaxConsecutiveLessonsRule {
    fn max_consecutive_by_slot(
        &self,
        entry: &TimetableEntry,
        entry_lesson: &Lesson,
        timetable: &[TimetableEntry],
        teacher_id: &Uuid,
    ) -> i32 {
        let mut mask = 0u64;
        let mut overflow_slots: Option<Vec<i32>> = None;

        for existing in timetable {
            if existing.day_of_week == entry.day_of_week {
                if let Some(l) = self.lessons.get(&existing.lesson_id) {
                    if l.teacher_ids.contains(teacher_id) {
                        if let Some(slot) = self.time_slots.get(&existing.slot_id) {
                            for i in 0..l.duration_slots {
                                let s = slot.slot_number + i;
                                if (0..64).contains(&s) && overflow_slots.is_none() {
                                    mask |= 1u64 << s;
                                } else {
                                    overflow_slots.get_or_insert_with(|| bitmask_to_vec(mask)).push(s);
                                }
                            }
                        }
                    }
                }
            }
        }

        if let Some(slot) = self.time_slots.get(&entry.slot_id) {
            for i in 0..entry_lesson.duration_slots {
                let s = slot.slot_number + i;
                if (0..64).contains(&s) && overflow_slots.is_none() {
                    mask |= 1u64 << s;
                } else {
                    overflow_slots.get_or_insert_with(|| bitmask_to_vec(mask)).push(s);
                }
            }
        }

        match overflow_slots {
            None => max_consecutive_from_mask(mask),
            Some(mut teacher_slots) => {
                teacher_slots.sort_unstable();
                teacher_slots.dedup();
                let mut current_consecutive = 0;
                let mut best = 0;
                let mut last_slot = -2;
                for s in teacher_slots {
                    if s == last_slot + 1 {
                        current_consecutive += 1;
                    } else {
                        current_consecutive = 1;
                    }
                    if current_consecutive > best {
                        best = current_consecutive;
                    }
                    last_slot = s;
                }
                best
            }
        }
    }
}

pub struct TeacherGapRule {
    pub lessons: HashMap<Uuid, Lesson>,
    pub time_slots: HashMap<Uuid, TimeSlot>,
    pub weight: f64,
    pub group_slot_times: HashMap<Uuid, Vec<(i32, i32)>>,
}

impl ConstraintRule for TeacherGapRule {
    fn evaluate(&self, entry: &TimetableEntry, timetable: &[TimetableEntry], _args: &serde_json::Value) -> EvaluationResult {
        let entry_lesson = match self.lessons.get(&entry.lesson_id) {
            Some(l) => l,
            None => return EvaluationResult::Valid,
        };

        let use_times = !self.group_slot_times.is_empty();
        let mut max_penalty = 0.0;
        let mut max_gaps = 0;
        let mut max_gap_teacher = None;

        for teacher_id in &entry_lesson.teacher_ids {
            let gaps = if use_times {
                let mut intervals: Vec<(i32, i32)> = Vec::new();
                let mut all_resolved = true;
                for existing in timetable {
                    if existing.day_of_week == entry.day_of_week {
                        if let Some(l) = self.lessons.get(&existing.lesson_id) {
                            if l.teacher_ids.contains(teacher_id) {
                                if let Some(slot) = self.time_slots.get(&existing.slot_id) {
                                    if let Some(iv) = resolve_group_interval_minutes(
                                        l.group_id,
                                        slot.slot_number,
                                        l.duration_slots,
                                        &self.group_slot_times,
                                    ) {
                                        intervals.push(iv);
                                    } else {
                                        all_resolved = false;
                                    }
                                }
                            }
                        }
                    }
                }
                if let Some(slot) = self.time_slots.get(&entry.slot_id) {
                    if let Some(iv) = resolve_group_interval_minutes(
                        entry_lesson.group_id,
                        slot.slot_number,
                        entry_lesson.duration_slots,
                        &self.group_slot_times,
                    ) {
                        if !intervals.contains(&iv) {
                            intervals.push(iv);
                        }
                    } else {
                        all_resolved = false;
                    }
                }
                if all_resolved {
                    count_time_gaps(&mut intervals, MAX_BREAK_MINUTES_BEFORE_GAP)
                } else {
                    self.gaps_by_slot(entry, entry_lesson, timetable, teacher_id)
                }
            } else {
                self.gaps_by_slot(entry, entry_lesson, timetable, teacher_id)
            };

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

impl TeacherGapRule {
    fn gaps_by_slot(
        &self,
        entry: &TimetableEntry,
        entry_lesson: &Lesson,
        timetable: &[TimetableEntry],
        teacher_id: &Uuid,
    ) -> usize {
        let mut mask = 0u64;
        let mut overflow_slots: Option<Vec<i32>> = None;

        for existing in timetable {
            if existing.day_of_week == entry.day_of_week {
                if let Some(l) = self.lessons.get(&existing.lesson_id) {
                    if l.teacher_ids.contains(teacher_id) {
                        if let Some(slot) = self.time_slots.get(&existing.slot_id) {
                            for i in 0..l.duration_slots {
                                let s = slot.slot_number + i;
                                if (0..64).contains(&s) && overflow_slots.is_none() {
                                    mask |= 1u64 << s;
                                } else {
                                    overflow_slots.get_or_insert_with(|| bitmask_to_vec(mask)).push(s);
                                }
                            }
                        }
                    }
                }
            }
        }

        if let Some(slot) = self.time_slots.get(&entry.slot_id) {
            for i in 0..entry_lesson.duration_slots {
                let s = slot.slot_number + i;
                if (0..64).contains(&s) && overflow_slots.is_none() {
                    mask |= 1u64 << s;
                } else {
                    overflow_slots.get_or_insert_with(|| bitmask_to_vec(mask)).push(s);
                }
            }
        }

        match overflow_slots {
            None => gaps_from_mask(mask),
            Some(mut teacher_slots) => {
                teacher_slots.sort_unstable();
                teacher_slots.dedup();
                if teacher_slots.len() < 2 {
                    0
                } else {
                    let first = teacher_slots[0];
                    let last = teacher_slots[teacher_slots.len() - 1];
                    ((last - first + 1) as usize) - teacher_slots.len()
                }
            }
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
        let mut mask = 0u64;
        let mut overflow_slots: Option<Vec<i32>> = None;

        for existing in timetable {
            if existing.day_of_week == entry.day_of_week {
                if let Some(l) = self.lessons.get(&existing.lesson_id) {
                    if l.group_id == group_id {
                        if let Some(slot) = self.time_slots.get(&existing.slot_id) {
                            for i in 0..l.duration_slots {
                                let s = slot.slot_number + i;
                                if (0..64).contains(&s) && overflow_slots.is_none() {
                                    mask |= 1u64 << s;
                                } else {
                                    overflow_slots.get_or_insert_with(|| bitmask_to_vec(mask)).push(s);
                                }
                            }
                        }
                    }
                }
            }
        }

        if let Some(slot) = self.time_slots.get(&entry.slot_id) {
            for i in 0..entry_lesson.duration_slots {
                let s = slot.slot_number + i;
                if (0..64).contains(&s) && overflow_slots.is_none() {
                    mask |= 1u64 << s;
                } else {
                    overflow_slots.get_or_insert_with(|| bitmask_to_vec(mask)).push(s);
                }
            }
        }

        let gaps = match overflow_slots {
            None => gaps_from_mask(mask),
            Some(mut group_slots) => {
                group_slots.sort_unstable();
                group_slots.dedup();
                if group_slots.len() < 2 {
                    0
                } else {
                    let first = group_slots[0];
                    let last = group_slots[group_slots.len() - 1];
                    ((last - first + 1) as usize) - group_slots.len()
                }
            }
        };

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

        // Count comparable rooms & usages with zero heap allocations
        let target_type = target_room.room_type;
        let target_cap = target_room.capacity as isize;
        let comparable_count = self.rooms.values()
            .filter(|r| r.room_type == target_type && (r.capacity as isize - target_cap).abs() <= 10)
            .count();

        if comparable_count <= 1 {
            return EvaluationResult::Valid;
        }

        let mut total_usage = 1usize; // candidate entry
        let mut target_usage = 1usize; // candidate entry
        for existing in timetable {
            if let Some(r) = self.rooms.get(&existing.room_id) {
                if r.room_type == target_type && (r.capacity as isize - target_cap).abs() <= 10 {
                    total_usage += 1;
                    if existing.room_id == entry.room_id {
                        target_usage += 1;
                    }
                }
            }
        }

        let mean = total_usage as f64 / comparable_count as f64;
        let target_usage = target_usage as f64;
        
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

        let mut daily_counts = [0usize; 7];
        for existing in timetable {
            if let Some(l) = self.lessons.get(&existing.lesson_id) {
                if l.subject_id == subject_id && l.group_id == group_id {
                    let day_idx = existing.day_of_week.to_i32() as usize;
                    if day_idx < 7 {
                        daily_counts[day_idx] += 1;
                    }
                }
            }
        }
        let entry_day_idx = entry.day_of_week.to_i32() as usize;
        if entry_day_idx < 7 {
            daily_counts[entry_day_idx] += 1;
        }

        let total_lessons: usize = daily_counts.iter().sum();
        if total_lessons <= 1 {
            return EvaluationResult::Valid;
        }

        if let Some(pattern) = &self.pattern {
            let mut actual_counts = daily_counts;
            actual_counts.sort_unstable_by(|a, b| b.cmp(a)); // Descending
            let actual_slice: Vec<usize> = actual_counts.into_iter().filter(|&c| c > 0).collect();

            let mut ideal_counts: Vec<usize> = pattern.daily_counts.iter().map(|&x| x as usize).collect();
            ideal_counts.sort_unstable_by(|a, b| b.cmp(a));

            let max_len = std::cmp::max(actual_slice.len(), ideal_counts.len());
            let mut diff = 0isize;
            for i in 0..max_len {
                let a = *actual_slice.get(i).unwrap_or(&0) as isize;
                let b = *ideal_counts.get(i).unwrap_or(&0) as isize;
                diff += (a - b).abs();
            }

            // diff/2 is the number of "moved" lessons to fix the pattern
            if diff > 0 {
                let mut padded_actual = actual_slice;
                padded_actual.resize(max_len, 0);
                ideal_counts.resize(max_len, 0);
                let penalty = (diff as f64 / 2.0) * self.weight * pattern.penalty;
                return EvaluationResult::SoftViolation(ConflictContext {
                    rule_id: "subject_distribution".into(),
                    description: format!("Subject distribution {:?} deviates from ideal pattern {:?}", padded_actual, ideal_counts),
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

#[inline]
fn bitmask_to_vec(mut mask: u64) -> Vec<i32> {
    let mut v = Vec::with_capacity(mask.count_ones() as usize);
    while mask != 0 {
        let tz = mask.trailing_zeros();
        v.push(tz as i32);
        mask &= mask - 1;
    }
    v
}

#[inline]
fn max_consecutive_from_mask(mut mask: u64) -> i32 {
    let mut max_found = 0;
    while mask != 0 {
        mask >>= mask.trailing_zeros();
        let run = mask.trailing_ones() as i32;
        if run > max_found {
            max_found = run;
        }
        mask = mask.checked_shr(run as u32).unwrap_or(0);
    }
    max_found
}

#[inline]
fn gaps_from_mask(mask: u64) -> usize {
    let count = mask.count_ones() as usize;
    if count < 2 {
        return 0;
    }
    let first = mask.trailing_zeros() as usize;
    let last = 63 - mask.leading_zeros() as usize;
    (last - first + 1) - count
}

/// Zero-allocation soft rule that penalizes placing the same (subject, group)
/// multiple times on the same day, unless that subject is explicitly allowed
/// to appear consecutively ("para") in `allow_consecutive_subjects`.
pub struct SubjectSpreadRule {
    pub lessons: HashMap<Uuid, Lesson>,
    pub allow_consecutive_subjects: std::collections::HashSet<Uuid>,
    pub weight: f64,
}

impl ConstraintRule for SubjectSpreadRule {
    fn evaluate(&self, entry: &TimetableEntry, timetable: &[TimetableEntry], _args: &serde_json::Value) -> EvaluationResult {
        let entry_lesson = match self.lessons.get(&entry.lesson_id) {
            Some(l) => l,
            None => return EvaluationResult::Valid,
        };

        if self.allow_consecutive_subjects.contains(&entry_lesson.subject_id) {
            return EvaluationResult::Valid;
        }

        let subject_id = entry_lesson.subject_id;
        let group_id = entry_lesson.group_id;
        let mut same_day_count = 0usize;

        for existing in timetable {
            if existing.day_of_week == entry.day_of_week {
                if let Some(l) = self.lessons.get(&existing.lesson_id) {
                    if l.subject_id == subject_id && l.group_id == group_id {
                        same_day_count += 1;
                    }
                }
            }
        }

        if same_day_count > 1 {
            let extra = (same_day_count - 1) as f64;
            let penalty = extra * extra * self.weight;
            return EvaluationResult::SoftViolation(ConflictContext {
                rule_id: "subject_same_day".into(),
                description: format!("Same subject appears {} times on the same day for this group", same_day_count),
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
                suggested_action: Some("Spread the subject across different days of the week.".into()),
            });
        }

        EvaluationResult::Valid
    }
}

/// Soft rule that prefers placing lessons on earlier weekdays (Monday -> Saturday),
/// keeping late days lighter or completely free when weekly load fits earlier in the week.
pub struct EarlyWeekPreferenceRule {
    pub weight: f64,
}

impl ConstraintRule for EarlyWeekPreferenceRule {
    fn evaluate(&self, entry: &TimetableEntry, _timetable: &[TimetableEntry], _args: &serde_json::Value) -> EvaluationResult {
        let day_idx = entry.day_of_week.to_i32().clamp(0, 6);
        if day_idx > 0 && self.weight > 0.0 {
            return EvaluationResult::SoftViolation(ConflictContext {
                rule_id: "early_week_preference".into(),
                description: format!("Lesson placed on day {} instead of earlier in the week.", day_idx + 1),
                lesson_ids: vec![entry.lesson_id],
                teacher_ids: vec![],
                group_id: None,
                room_id: None,
                day: Some(entry.day_of_week),
                time_interval: None,
                candidate_slot_id: Some(entry.slot_id),
                conflicting_lesson_ids: vec![],
                conflicting_teacher_ids: vec![],
                conflicting_group_id: None,
                conflicting_room_id: None,
                severity: Severity::Info,
                penalty: Some((day_idx as f64) * self.weight),
                rejection_reason: None,
                affected_resource: Some(ResourceType::Group),
                suggested_action: Some("Move lesson to an earlier day if open.".into()),
            });
        }
        EvaluationResult::Valid
    }
}

/// Soft rule enforcing "3 paras per open day FIRST":
/// penalizes placing a 4th+ lesson on any day while any other open day for the same group has < target_per_day lessons,
/// and penalizes using the 4th+ slot when the group's entire week fits within `active_days.len() * target_per_day`.
pub struct BalancedThreePairDaysRule {
    pub lessons: HashMap<Uuid, Lesson>,
    pub time_slots: HashMap<Uuid, TimeSlot>,
    pub active_days: Vec<eduflow_domain::value_objects::day_of_week::DayOfWeek>,
    pub target_per_day: usize,
    pub weight: f64,
}

impl ConstraintRule for BalancedThreePairDaysRule {
    fn evaluate(&self, entry: &TimetableEntry, timetable: &[TimetableEntry], _args: &serde_json::Value) -> EvaluationResult {
        if self.active_days.is_empty() || self.target_per_day == 0 {
            return EvaluationResult::Valid;
        }
        let Some(entry_lesson) = self.lessons.get(&entry.lesson_id) else {
            return EvaluationResult::Valid;
        };
        let group_id = entry_lesson.group_id;
        let mut day_counts = [0usize; 7];
        let mut total_group_entries = 0usize;
        for existing in timetable {
            if let Some(l) = self.lessons.get(&existing.lesson_id) {
                if l.group_id == group_id {
                    let di = existing.day_of_week.to_i32();
                    if (0..7).contains(&di) {
                        day_counts[di as usize] += 1;
                        total_group_entries += 1;
                    }
                }
            }
        }
        let entry_day_idx = entry.day_of_week.to_i32();
        if !(0..7).contains(&entry_day_idx) {
            return EvaluationResult::Valid;
        }
        let cur_day_cnt = day_counts[entry_day_idx as usize];
        let any_under_target = self.active_days.len() > 1
            && self.active_days.iter().any(|d| {
                let di = d.to_i32();
                (0..7).contains(&di) && day_counts[di as usize] < self.target_per_day
            });
        let fits_in_target = total_group_entries <= self.active_days.len() * self.target_per_day;
        let slot_num = self.time_slots.get(&entry.slot_id).map(|s| s.slot_number).unwrap_or(0);

        let mut penalty = 0.0;
        let mut reason = String::new();
        if cur_day_cnt > self.target_per_day && any_under_target {
            penalty += ((cur_day_cnt - self.target_per_day) as f64) * self.weight;
            reason = format!(
                "Group has {} lessons on this day while another open day has fewer than {}.",
                cur_day_cnt, self.target_per_day
            );
        }
        if fits_in_target && slot_num >= self.target_per_day as i32 {
            penalty += self.weight * 0.8;
            if reason.is_empty() {
                reason = format!(
                    "Lesson uses slot {} while weekly load fits in the first {} pairs per day.",
                    slot_num + 1, self.target_per_day
                );
            }
        }
        if penalty > 0.0 {
            return EvaluationResult::SoftViolation(ConflictContext {
                rule_id: "balanced_three_pairs".into(),
                description: reason,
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
                affected_resource: Some(ResourceType::Group),
                suggested_action: Some("Fill every open day to 3 lessons (slots 1-3) before using the 4th.".into()),
            });
        }
        EvaluationResult::Valid
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::Utc;
    use eduflow_domain::entities::lesson::{TeachingMode, WorkloadMode};
    use eduflow_domain::entities::subject::SubjectType;
    use eduflow_domain::value_objects::day_of_week::DayOfWeek;

    fn make_lesson(id: Uuid, subject_id: Uuid, group_id: Uuid) -> Lesson {
        let now = Utc::now();
        Lesson {
            id,
            institution_id: Uuid::nil(),
            subject_id,
            teacher_ids: vec![],
            primary_teacher_id: None,
            group_id,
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
        }
    }

    fn make_entry(lesson_id: Uuid, day: DayOfWeek) -> TimetableEntry {
        let now = Utc::now();
        TimetableEntry {
            id: Uuid::new_v4(),
            timetable_id: Uuid::nil(),
            lesson_id,
            room_id: Uuid::new_v4(),
            day_of_week: day,
            slot_id: Uuid::new_v4(),
            is_locked: false,
            created_at: now,
            updated_at: now,
        }
    }

    #[test]
    fn test_subject_spread_penalizes_same_day_duplicate() {
        let l1 = Uuid::new_v4();
        let l2 = Uuid::new_v4();
        let subj = Uuid::new_v4();
        let grp = Uuid::new_v4();
        let mut lessons = HashMap::new();
        lessons.insert(l1, make_lesson(l1, subj, grp));
        lessons.insert(l2, make_lesson(l2, subj, grp));

        let rule = SubjectSpreadRule {
            lessons,
            allow_consecutive_subjects: std::collections::HashSet::new(),
            weight: 3.0,
        };
        let e1 = make_entry(l1, DayOfWeek::Monday);
        let e2 = make_entry(l2, DayOfWeek::Monday);
        let tt = vec![e1.clone(), e2.clone()];

        match rule.evaluate(&e1, &tt, &serde_json::Value::Null) {
            EvaluationResult::SoftViolation(ctx) => {
                assert_eq!(ctx.rule_id, "subject_same_day");
                assert_eq!(ctx.penalty, Some(3.0));
            }
            _ => panic!("Expected soft violation for same-day duplicate subject"),
        }
    }

    #[test]
    fn test_subject_spread_allows_consecutive_override() {
        let l1 = Uuid::new_v4();
        let l2 = Uuid::new_v4();
        let subj = Uuid::new_v4();
        let grp = Uuid::new_v4();
        let mut lessons = HashMap::new();
        lessons.insert(l1, make_lesson(l1, subj, grp));
        lessons.insert(l2, make_lesson(l2, subj, grp));
        let mut allowed = std::collections::HashSet::new();
        allowed.insert(subj);

        let rule = SubjectSpreadRule {
            lessons,
            allow_consecutive_subjects: allowed,
            weight: 3.0,
        };
        let e1 = make_entry(l1, DayOfWeek::Monday);
        let e2 = make_entry(l2, DayOfWeek::Monday);
        let tt = vec![e1.clone(), e2.clone()];

        assert!(matches!(rule.evaluate(&e1, &tt, &serde_json::Value::Null), EvaluationResult::Valid));
    }
}
