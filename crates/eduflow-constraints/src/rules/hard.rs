use crate::evaluator::{ConstraintRule, EvaluationResult};
use crate::rules::time_utils::{entries_overlap_for_teacher, resolve_group_interval_minutes};
use eduflow_domain::entities::timetable::TimetableEntry;
use eduflow_domain::entities::lesson::Lesson;
use eduflow_domain::entities::time_slot::TimeSlot;
use std::collections::HashMap;
use uuid::Uuid;

pub struct TeacherOverlapRule {
    pub lessons: HashMap<Uuid, Lesson>,
    pub time_slots: HashMap<Uuid, TimeSlot>,
    /// Optional per-group `(start_min, end_min)` schedules indexed by `slot_number`.
    /// When present for both compared groups, overlap is checked by actual clock time.
    pub group_slot_times: HashMap<Uuid, Vec<(i32, i32)>>,
}

impl ConstraintRule for TeacherOverlapRule {
    fn evaluate(&self, entry: &TimetableEntry, timetable: &[TimetableEntry], _args: &serde_json::Value) -> EvaluationResult {
        let entry_lesson = match self.lessons.get(&entry.lesson_id) {
            Some(l) => l,
            None => return EvaluationResult::Valid,
        };
        let entry_slot = match self.time_slots.get(&entry.slot_id) {
            Some(s) => s,
            None => return EvaluationResult::Valid,
        };

        let entry_teacher_ids = &entry_lesson.teacher_ids;
        let entry_time_str = resolve_group_interval_minutes(
            entry_lesson.group_id,
            entry_slot.slot_number,
            entry_lesson.duration_slots,
            &self.group_slot_times,
        )
        .map(|(s, e)| format!(" ({:02}:{:02}-{:02}:{:02})", s / 60, s % 60, e / 60, e % 60))
        .unwrap_or_default();

        for existing in timetable {
            if existing.id == entry.id || existing.day_of_week != entry.day_of_week {
                continue;
            }
            if let Some(existing_lesson) = self.lessons.get(&existing.lesson_id) {
                if let Some(existing_slot) = self.time_slots.get(&existing.slot_id) {
                    if entries_overlap_for_teacher(
                        entry_lesson,
                        entry_slot,
                        existing_lesson,
                        existing_slot,
                        &self.group_slot_times,
                    ) {
                        for teacher_id in entry_teacher_ids {
                            if existing_lesson.teacher_ids.contains(teacher_id) {
                                return EvaluationResult::HardViolation(eduflow_domain::entities::conflict::ConflictContext {
                                    rule_id: "teacher_overlap".into(),
                                    description: format!("Teacher {} is already booked at this time{}.", teacher_id, entry_time_str),
                                    lesson_ids: vec![entry.lesson_id, existing.lesson_id],
                                    teacher_ids: vec![*teacher_id],
                                    group_id: None,
                                    room_id: None,
                                    day: Some(entry.day_of_week),
                                    time_interval: None,
                                    candidate_slot_id: Some(entry.slot_id),
                                    conflicting_lesson_ids: vec![existing.lesson_id],
                                    conflicting_teacher_ids: vec![*teacher_id],
                                    conflicting_group_id: None,
                                    conflicting_room_id: None,
                                    severity: eduflow_domain::entities::conflict::Severity::Critical,
                                    penalty: None,
                                    rejection_reason: Some("Hard overlap for teacher".into()),
                                    affected_resource: Some(eduflow_domain::entities::conflict::ResourceType::Teacher),
                                    suggested_action: Some("Reschedule one of the overlapping lessons.".into()),
                                });
                            }
                        }
                    }
                }
            }
        }
        EvaluationResult::Valid
    }
}

pub struct GroupOverlapRule {
    pub lessons: HashMap<Uuid, Lesson>,
    pub time_slots: HashMap<Uuid, TimeSlot>,
}

impl ConstraintRule for GroupOverlapRule {
    fn evaluate(&self, entry: &TimetableEntry, timetable: &[TimetableEntry], _args: &serde_json::Value) -> EvaluationResult {
        let entry_lesson = match self.lessons.get(&entry.lesson_id) {
            Some(l) => l,
            None => return EvaluationResult::Valid,
        };
        let entry_slot = match self.time_slots.get(&entry.slot_id) {
            Some(s) => s,
            None => return EvaluationResult::Valid,
        };
        
        let group_id = entry_lesson.group_id;
        let entry_start = entry_slot.slot_number;
        let entry_end = entry_start + entry_lesson.duration_slots;

        for existing in timetable {
            if existing.id == entry.id || existing.day_of_week != entry.day_of_week {
                continue;
            }
            if let Some(existing_lesson) = self.lessons.get(&existing.lesson_id) {
                if let Some(existing_slot) = self.time_slots.get(&existing.slot_id) {
                    let existing_start = existing_slot.slot_number;
                    let existing_end = existing_start + existing_lesson.duration_slots;

                    if entry_start < existing_end && existing_start < entry_end && existing_lesson.group_id == group_id {
                        let is_split = matches!(
                            (&entry_lesson.teaching_mode, &existing_lesson.teaching_mode),
                            (eduflow_domain::entities::lesson::TeachingMode::SplitTeaching, eduflow_domain::entities::lesson::TeachingMode::SplitTeaching)
                        ) && entry_lesson.subject_id == existing_lesson.subject_id;
                        if !is_split {
                            return EvaluationResult::HardViolation(eduflow_domain::entities::conflict::ConflictContext {
                                rule_id: "group_overlap".into(),
                                description: format!("Group {} is already booked at this time.", group_id),
                                lesson_ids: vec![entry.lesson_id, existing.lesson_id],
                                teacher_ids: vec![],
                                group_id: Some(group_id),
                                room_id: None,
                                day: Some(entry.day_of_week),
                                time_interval: None,
                                candidate_slot_id: Some(entry.slot_id),
                                conflicting_lesson_ids: vec![existing.lesson_id],
                                conflicting_teacher_ids: vec![],
                                conflicting_group_id: Some(group_id),
                                conflicting_room_id: None,
                                severity: eduflow_domain::entities::conflict::Severity::Critical,
                                penalty: None,
                                rejection_reason: Some("Hard overlap for group".into()),
                                affected_resource: Some(eduflow_domain::entities::conflict::ResourceType::Group),
                                suggested_action: Some("Reschedule one of the overlapping lessons.".into()),
                            });
                        }
                    }
                }
            }
        }
        EvaluationResult::Valid
    }
}

pub struct RoomOverlapRule {
    pub lessons: HashMap<Uuid, Lesson>,
    pub time_slots: HashMap<Uuid, TimeSlot>,
}

impl ConstraintRule for RoomOverlapRule {
    fn evaluate(&self, entry: &TimetableEntry, timetable: &[TimetableEntry], _args: &serde_json::Value) -> EvaluationResult {
        let entry_lesson = match self.lessons.get(&entry.lesson_id) {
            Some(l) => l,
            None => return EvaluationResult::Valid,
        };
        let entry_slot = match self.time_slots.get(&entry.slot_id) {
            Some(s) => s,
            None => return EvaluationResult::Valid,
        };
        
        let entry_start = entry_slot.slot_number;
        let entry_end = entry_start + entry_lesson.duration_slots;

        if entry.room_id == Uuid::nil() {
            return EvaluationResult::Valid;
        }

        for existing in timetable {
            if existing.id == entry.id || existing.day_of_week != entry.day_of_week || existing.room_id != entry.room_id {
                continue;
            }
            if let Some(existing_lesson) = self.lessons.get(&existing.lesson_id) {
                if let Some(existing_slot) = self.time_slots.get(&existing.slot_id) {
                    let existing_start = existing_slot.slot_number;
                    let existing_end = existing_start + existing_lesson.duration_slots;

                    if entry_start < existing_end && existing_start < entry_end {
                        return EvaluationResult::HardViolation(eduflow_domain::entities::conflict::ConflictContext {
                            rule_id: "room_overlap".into(),
                            description: format!("Room {} is already booked at this time.", entry.room_id),
                            lesson_ids: vec![entry.lesson_id, existing.lesson_id],
                            teacher_ids: vec![],
                            group_id: None,
                            room_id: Some(entry.room_id),
                            day: Some(entry.day_of_week),
                            time_interval: None,
                            candidate_slot_id: Some(entry.slot_id),
                            conflicting_lesson_ids: vec![existing.lesson_id],
                            conflicting_teacher_ids: vec![],
                            conflicting_group_id: None,
                            conflicting_room_id: Some(entry.room_id),
                            severity: eduflow_domain::entities::conflict::Severity::Critical,
                            penalty: None,
                            rejection_reason: Some("Hard overlap for room".into()),
                            affected_resource: Some(eduflow_domain::entities::conflict::ResourceType::Room),
                            suggested_action: Some("Reschedule to a different room or time.".into()),
                        });
                    }
                }
            }
        }
        EvaluationResult::Valid
    }
}

pub struct TeacherAvailabilityRule {
    pub lessons: HashMap<Uuid, Lesson>,
    pub time_slots: HashMap<Uuid, TimeSlot>,
    pub unavailable_slots: HashMap<Uuid, Vec<(eduflow_domain::value_objects::day_of_week::DayOfWeek, Uuid)>>,
}

impl ConstraintRule for TeacherAvailabilityRule {
    fn evaluate(&self, entry: &TimetableEntry, _timetable: &[TimetableEntry], _args: &serde_json::Value) -> EvaluationResult {
        let entry_lesson = match self.lessons.get(&entry.lesson_id) {
            Some(l) => l,
            None => return EvaluationResult::Valid,
        };
        let entry_slot = match self.time_slots.get(&entry.slot_id) {
            Some(s) => s,
            None => return EvaluationResult::Valid,
        };

        let entry_start = entry_slot.slot_number;
        let entry_end = entry_start + entry_lesson.duration_slots;

        // Find all slot_ids that fall into this interval on the same day
        let mut involved_slot_ids = Vec::new();
        for slot in self.time_slots.values() {
            if slot.slot_number >= entry_start && slot.slot_number < entry_end {
                involved_slot_ids.push(slot.id);
            }
        }

        for teacher_id in &entry_lesson.teacher_ids {
            if let Some(unavailables) = self.unavailable_slots.get(teacher_id) {
                for slot_id in &involved_slot_ids {
                    if unavailables.iter().any(|(d, s)| d == &entry.day_of_week && s == slot_id) {
                        return EvaluationResult::HardViolation(eduflow_domain::entities::conflict::ConflictContext {
                            rule_id: "teacher_availability".into(),
                            description: format!("Teacher {} is not available for the full duration.", teacher_id),
                            lesson_ids: vec![entry.lesson_id],
                            teacher_ids: vec![*teacher_id],
                            group_id: None,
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
                            rejection_reason: Some("Teacher unavailable".into()),
                            affected_resource: Some(eduflow_domain::entities::conflict::ResourceType::Teacher),
                            suggested_action: Some("Choose an available time slot for this teacher.".into()),
                        });
                    }
                }
            }
        }
        EvaluationResult::Valid
    }
}

use eduflow_domain::entities::room::Room;
use eduflow_domain::entities::group::Group;

pub struct RoomCapacityRule {
    pub lessons: HashMap<Uuid, Lesson>,
    pub rooms: HashMap<Uuid, Room>,
    pub groups: HashMap<Uuid, Group>,
}

impl ConstraintRule for RoomCapacityRule {
    fn evaluate(&self, entry: &TimetableEntry, _timetable: &[TimetableEntry], _args: &serde_json::Value) -> EvaluationResult {
        let entry_lesson = match self.lessons.get(&entry.lesson_id) {
            Some(l) => l,
            None => return EvaluationResult::Valid,
        };
        let room = match self.rooms.get(&entry.room_id) {
            Some(r) => r,
            None => return EvaluationResult::Valid,
        };
        let group = match self.groups.get(&entry_lesson.group_id) {
            Some(g) => g,
            None => return EvaluationResult::Valid,
        };

        if group.student_count > room.capacity {
            return EvaluationResult::HardViolation(eduflow_domain::entities::conflict::ConflictContext {
                rule_id: "room_capacity".into(),
                description: format!("Room capacity ({}) is smaller than group size ({}).", room.capacity, group.student_count),
                lesson_ids: vec![entry.lesson_id],
                teacher_ids: vec![],
                group_id: Some(entry_lesson.group_id),
                room_id: Some(entry.room_id),
                day: Some(entry.day_of_week),
                time_interval: None,
                candidate_slot_id: Some(entry.slot_id),
                conflicting_lesson_ids: vec![],
                conflicting_teacher_ids: vec![],
                conflicting_group_id: None,
                conflicting_room_id: None,
                severity: eduflow_domain::entities::conflict::Severity::Critical,
                penalty: None,
                rejection_reason: Some("Room capacity exceeded".into()),
                affected_resource: Some(eduflow_domain::entities::conflict::ResourceType::Room),
                suggested_action: Some("Assign a larger room.".into()),
            });
        }
        EvaluationResult::Valid
    }
}

pub struct GroupAvailabilityRule {
    pub lessons: HashMap<Uuid, Lesson>,
    pub time_slots: HashMap<Uuid, TimeSlot>,
    pub unavailable_slots: HashMap<Uuid, Vec<(eduflow_domain::value_objects::day_of_week::DayOfWeek, Uuid)>>,
}

impl ConstraintRule for GroupAvailabilityRule {
    fn evaluate(&self, entry: &TimetableEntry, _timetable: &[TimetableEntry], _args: &serde_json::Value) -> EvaluationResult {
        let entry_lesson = match self.lessons.get(&entry.lesson_id) {
            Some(l) => l,
            None => return EvaluationResult::Valid,
        };
        let entry_slot = match self.time_slots.get(&entry.slot_id) {
            Some(s) => s,
            None => return EvaluationResult::Valid,
        };

        let entry_start = entry_slot.slot_number;
        let entry_end = entry_start + entry_lesson.duration_slots;

        let mut involved_slot_ids = Vec::new();
        for slot in self.time_slots.values() {
            if slot.slot_number >= entry_start && slot.slot_number < entry_end {
                involved_slot_ids.push(slot.id);
            }
        }

        if let Some(unavailables) = self.unavailable_slots.get(&entry_lesson.group_id) {
            for slot_id in &involved_slot_ids {
                if unavailables.iter().any(|(d, s)| d == &entry.day_of_week && s == slot_id) {
                    return EvaluationResult::HardViolation(eduflow_domain::entities::conflict::ConflictContext {
                        rule_id: "group_availability".into(),
                        description: format!("Group {} is not available for the full duration.", entry_lesson.group_id),
                        lesson_ids: vec![entry.lesson_id],
                        teacher_ids: vec![],
                        group_id: Some(entry_lesson.group_id),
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
                        rejection_reason: Some("Group unavailable".into()),
                        affected_resource: Some(eduflow_domain::entities::conflict::ResourceType::Group),
                        suggested_action: Some("Choose an available time slot for this group.".into()),
                    });
                }
            }
        }
        EvaluationResult::Valid
    }
}

pub struct RoomAvailabilityRule {
    pub lessons: HashMap<Uuid, Lesson>,
    pub time_slots: HashMap<Uuid, TimeSlot>,
    pub unavailable_slots: HashMap<Uuid, Vec<(eduflow_domain::value_objects::day_of_week::DayOfWeek, Uuid)>>,
}

impl ConstraintRule for RoomAvailabilityRule {
    fn evaluate(&self, entry: &TimetableEntry, _timetable: &[TimetableEntry], _args: &serde_json::Value) -> EvaluationResult {
        let entry_lesson = match self.lessons.get(&entry.lesson_id) {
            Some(l) => l,
            None => return EvaluationResult::Valid,
        };
        let entry_slot = match self.time_slots.get(&entry.slot_id) {
            Some(s) => s,
            None => return EvaluationResult::Valid,
        };

        let entry_start = entry_slot.slot_number;
        let entry_end = entry_start + entry_lesson.duration_slots;

        let mut involved_slot_ids = Vec::new();
        for slot in self.time_slots.values() {
            if slot.slot_number >= entry_start && slot.slot_number < entry_end {
                involved_slot_ids.push(slot.id);
            }
        }

        if let Some(unavailables) = self.unavailable_slots.get(&entry.room_id) {
            for slot_id in &involved_slot_ids {
                if unavailables.iter().any(|(d, s)| d == &entry.day_of_week && s == slot_id) {
                    return EvaluationResult::HardViolation(eduflow_domain::entities::conflict::ConflictContext {
                        rule_id: "room_availability".into(),
                        description: format!("Room {} is not available for the full duration.", entry.room_id),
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
                        severity: eduflow_domain::entities::conflict::Severity::Critical,
                        penalty: None,
                        rejection_reason: Some("Room unavailable".into()),
                        affected_resource: Some(eduflow_domain::entities::conflict::ResourceType::Room),
                        suggested_action: Some("Choose an available time slot for this room.".into()),
                    });
                }
            }
        }
        EvaluationResult::Valid
    }
}

pub struct SpecialRoomRequirementRule {
    pub lessons: HashMap<Uuid, Lesson>,
    pub rooms: HashMap<Uuid, Room>,
    pub subjects: HashMap<Uuid, eduflow_domain::entities::subject::Subject>,
}

impl ConstraintRule for SpecialRoomRequirementRule {
    fn evaluate(&self, entry: &TimetableEntry, _timetable: &[TimetableEntry], _args: &serde_json::Value) -> EvaluationResult {
        let entry_lesson = match self.lessons.get(&entry.lesson_id) {
            Some(l) => l,
            None => return EvaluationResult::Valid,
        };
        let room = match self.rooms.get(&entry.room_id) {
            Some(r) => r,
            None => return EvaluationResult::Valid,
        };
        let subject = match self.subjects.get(&entry_lesson.subject_id) {
            Some(s) => s,
            None => return EvaluationResult::Valid,
        };

        for required_feat in &subject.required_room_features {
            if !room.features.contains(required_feat) {
                return EvaluationResult::HardViolation(eduflow_domain::entities::conflict::ConflictContext {
                    rule_id: "special_room".into(),
                    description: format!("Room does not have required feature: {}", required_feat),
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
                    severity: eduflow_domain::entities::conflict::Severity::Critical,
                    penalty: None,
                    rejection_reason: Some("Missing room feature".into()),
                    affected_resource: Some(eduflow_domain::entities::conflict::ResourceType::Room),
                    suggested_action: Some("Assign a room that satisfies the required features.".into()),
                });
            }
        }
        EvaluationResult::Valid
    }
}

pub struct TeacherGroupAvailabilityRule {
    pub lessons: HashMap<Uuid, Lesson>,
    pub time_slots: HashMap<Uuid, TimeSlot>,
    /// Key: (teacher_id, group_id) -> list of blocked (day, slot_id)
    pub unavailable_slots: HashMap<(Uuid, Uuid), Vec<(eduflow_domain::value_objects::day_of_week::DayOfWeek, Uuid)>>,
}

impl ConstraintRule for TeacherGroupAvailabilityRule {
    fn evaluate(&self, entry: &TimetableEntry, _timetable: &[TimetableEntry], _args: &serde_json::Value) -> EvaluationResult {
        let entry_lesson = match self.lessons.get(&entry.lesson_id) {
            Some(l) => l,
            None => return EvaluationResult::Valid,
        };
        let entry_slot = match self.time_slots.get(&entry.slot_id) {
            Some(s) => s,
            None => return EvaluationResult::Valid,
        };

        let entry_start = entry_slot.slot_number;
        let entry_end = entry_start + entry_lesson.duration_slots;

        for teacher_id in &entry_lesson.teacher_ids {
            if let Some(unavailables) = self.unavailable_slots.get(&(*teacher_id, entry_lesson.group_id)) {
                for slot in self.time_slots.values() {
                    if slot.slot_number >= entry_start
                        && slot.slot_number < entry_end
                        && unavailables.iter().any(|(d, s)| d == &entry.day_of_week && s == &slot.id)
                    {
                        return EvaluationResult::HardViolation(eduflow_domain::entities::conflict::ConflictContext {
                            rule_id: "teacher_group_availability".into(),
                            description: format!("Teacher {} is unavailable for group {} at this time.", teacher_id, entry_lesson.group_id),
                            lesson_ids: vec![entry.lesson_id],
                            teacher_ids: vec![*teacher_id],
                            group_id: Some(entry_lesson.group_id),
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
                            rejection_reason: Some("Teacher unavailable for group".into()),
                            affected_resource: Some(eduflow_domain::entities::conflict::ResourceType::Teacher),
                            suggested_action: Some("Choose an open day/pair for this teacher and group.".into()),
                        });
                    }
                }
            }
        }
        EvaluationResult::Valid
    }
}

pub struct SubjectAvailabilityRule {
    pub lessons: HashMap<Uuid, Lesson>,
    pub time_slots: HashMap<Uuid, TimeSlot>,
    pub unavailable_slots: HashMap<Uuid, Vec<(eduflow_domain::value_objects::day_of_week::DayOfWeek, Uuid)>>,
}

impl ConstraintRule for SubjectAvailabilityRule {
    fn evaluate(&self, entry: &TimetableEntry, _timetable: &[TimetableEntry], _args: &serde_json::Value) -> EvaluationResult {
        let entry_lesson = match self.lessons.get(&entry.lesson_id) {
            Some(l) => l,
            None => return EvaluationResult::Valid,
        };
        let entry_slot = match self.time_slots.get(&entry.slot_id) {
            Some(s) => s,
            None => return EvaluationResult::Valid,
        };

        let entry_start = entry_slot.slot_number;
        let entry_end = entry_start + entry_lesson.duration_slots;

        if let Some(unavailables) = self.unavailable_slots.get(&entry_lesson.subject_id) {
            for slot in self.time_slots.values() {
                if slot.slot_number >= entry_start
                    && slot.slot_number < entry_end
                    && unavailables.iter().any(|(d, s)| d == &entry.day_of_week && s == &slot.id)
                {
                    return EvaluationResult::HardViolation(eduflow_domain::entities::conflict::ConflictContext {
                        rule_id: "subject_availability".into(),
                        description: format!("Subject {} is blocked at this day/pair.", entry_lesson.subject_id),
                        lesson_ids: vec![entry.lesson_id],
                        teacher_ids: vec![],
                        group_id: Some(entry_lesson.group_id),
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
                        rejection_reason: Some("Subject unavailable".into()),
                        affected_resource: Some(eduflow_domain::entities::conflict::ResourceType::Subject),
                        suggested_action: Some("Choose an open day/pair for this subject.".into()),
                    });
                }
            }
        }
        EvaluationResult::Valid
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use uuid::Uuid;
    use eduflow_domain::entities::lesson::{Lesson, WorkloadMode, TeachingMode};
    use eduflow_domain::entities::subject::SubjectType;
    use eduflow_domain::value_objects::day_of_week::DayOfWeek;
    use chrono::Utc;

    fn mock_lesson(id: Uuid, teacher_ids: Vec<Uuid>) -> Lesson {
        let primary_teacher_id = teacher_ids.first().cloned();
        Lesson {
            id,
            institution_id: Uuid::new_v4(),
            subject_id: Uuid::new_v4(),
            teacher_ids,
            primary_teacher_id,
            group_id: Uuid::new_v4(),
            preferred_room_id: None,
            hours_per_week: 2,
            duration_slots: 1,
            lesson_type: SubjectType::Lecture,
            workload_mode: WorkloadMode::EachTeacherFull,
            teaching_mode: TeachingMode::TeamTeaching,
            notes: None,
            created_at: Utc::now(),
            updated_at: Utc::now(),
            is_deleted: false,
        }
    }

    fn mock_time_slots() -> HashMap<Uuid, TimeSlot> {
        let mut slots = HashMap::new();
        slots.insert(Uuid::nil(), TimeSlot {
            id: Uuid::nil(),
            institution_id: Uuid::new_v4(),
            slot_number: 0,
            start_time: "09:00".into(),
            end_time: "09:45".into(),
            slot_type: eduflow_domain::entities::time_slot::SlotType::Lesson,
            label: None,
            created_at: Utc::now(),
        });
        slots
    }

    #[test]
    fn test_multi_teacher_overlap() {
        let t1 = Uuid::new_v4();
        let t2 = Uuid::new_v4();
        let t3 = Uuid::new_v4();

        let l1 = Uuid::new_v4();
        let l2 = Uuid::new_v4();

        let mut lessons = HashMap::new();
        lessons.insert(l1, mock_lesson(l1, vec![t1, t2])); // Lesson A with Teacher 1 and 2
        lessons.insert(l2, mock_lesson(l2, vec![t2, t3])); // Lesson B with Teacher 2 and 3

        let rule = TeacherOverlapRule { lessons, time_slots: mock_time_slots(), group_slot_times: HashMap::new() };

        let timetable = vec![
            TimetableEntry {
                id: Uuid::new_v4(),
                timetable_id: Uuid::new_v4(),
                lesson_id: l1,
                room_id: Uuid::new_v4(),
                day_of_week: DayOfWeek::Monday,
                slot_id: Uuid::nil(), // slot 0
                is_locked: false,
                created_at: Utc::now(),
                updated_at: Utc::now(),
            }
        ];

        let entry_b = TimetableEntry {
            id: Uuid::new_v4(),
            timetable_id: Uuid::new_v4(),
            lesson_id: l2,
            room_id: Uuid::new_v4(),
            day_of_week: DayOfWeek::Monday,
            slot_id: Uuid::nil(),
            is_locked: false,
            created_at: Utc::now(),
            updated_at: Utc::now(),
        };

        // This should fail because t2 is in both lessons and they are on the same slot
        let result = rule.evaluate(&entry_b, &timetable, &serde_json::Value::Null);
        assert!(matches!(result, EvaluationResult::HardViolation { .. }));
    }

    #[test]
    fn test_teacher_availability_intersection() {
        let t1 = Uuid::new_v4();
        let t2 = Uuid::new_v4();
        let l1 = Uuid::new_v4();

        let mut lessons = HashMap::new();
        lessons.insert(l1, mock_lesson(l1, vec![t1, t2]));

        let mut unavailable_slots = HashMap::new();
        // Teacher 1 is unavailable on Monday Slot 0
        unavailable_slots.insert(t1, vec![(DayOfWeek::Monday, Uuid::nil())]);

        let rule = TeacherAvailabilityRule { lessons, time_slots: mock_time_slots(), unavailable_slots };

        let entry = TimetableEntry {
            id: Uuid::new_v4(),
            timetable_id: Uuid::new_v4(),
            lesson_id: l1,
            room_id: Uuid::new_v4(),
            day_of_week: DayOfWeek::Monday,
            slot_id: Uuid::nil(),
            is_locked: false,
            created_at: Utc::now(),
            updated_at: Utc::now(),
        };

        let result = rule.evaluate(&entry, &[], &serde_json::Value::Null);
        assert!(matches!(result, EvaluationResult::HardViolation { .. }));
    }

    #[test]
    fn test_teacher_group_availability_only_blocks_target_group() {
        let t1 = Uuid::new_v4();
        let l_g1 = Uuid::new_v4();
        let l_g2 = Uuid::new_v4();

        let lesson_g1 = mock_lesson(l_g1, vec![t1]);
        let g1 = lesson_g1.group_id;
        let lesson_g2 = mock_lesson(l_g2, vec![t1]);

        let mut lessons = HashMap::new();
        lessons.insert(l_g1, lesson_g1);
        lessons.insert(l_g2, lesson_g2);

        let mut unavailable_slots = HashMap::new();
        unavailable_slots.insert((t1, g1), vec![(DayOfWeek::Monday, Uuid::nil())]);

        let rule = TeacherGroupAvailabilityRule {
            lessons,
            time_slots: mock_time_slots(),
            unavailable_slots,
        };

        let entry_g1 = TimetableEntry {
            id: Uuid::new_v4(),
            timetable_id: Uuid::new_v4(),
            lesson_id: l_g1,
            room_id: Uuid::new_v4(),
            day_of_week: DayOfWeek::Monday,
            slot_id: Uuid::nil(),
            is_locked: false,
            created_at: Utc::now(),
            updated_at: Utc::now(),
        };
        let entry_g2 = TimetableEntry {
            id: Uuid::new_v4(),
            timetable_id: Uuid::new_v4(),
            lesson_id: l_g2,
            room_id: Uuid::new_v4(),
            day_of_week: DayOfWeek::Monday,
            slot_id: Uuid::nil(),
            is_locked: false,
            created_at: Utc::now(),
            updated_at: Utc::now(),
        };

        // Group 1 MUST be blocked, while Group 2 stays completely valid!
        assert!(matches!(rule.evaluate(&entry_g1, &[], &serde_json::Value::Null), EvaluationResult::HardViolation { .. }));
        assert!(matches!(rule.evaluate(&entry_g2, &[], &serde_json::Value::Null), EvaluationResult::Valid));
    }
}
