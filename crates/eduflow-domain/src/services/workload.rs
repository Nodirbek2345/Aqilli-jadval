
use uuid::Uuid;
use crate::entities::lesson::{Lesson, WorkloadMode};

pub struct WorkloadResult {
    pub total_minutes: i32,
}

pub struct WorkloadService;

impl WorkloadService {
    /// Calculate workload for a specific teacher in minutes.
    /// `standard_lesson_minutes` represents the duration of 1 `duration_slot` (e.g. 45 min).
    pub fn calculate_teacher_workload(
        teacher_id: Uuid,
        lessons: &[Lesson],
        standard_lesson_minutes: i32,
    ) -> WorkloadResult {
        let mut total_minutes = 0;

        for lesson in lessons {
            if !lesson.teacher_ids.contains(&teacher_id) {
                continue;
            }

            let lesson_total_minutes = lesson.hours_per_week * standard_lesson_minutes;

            match lesson.workload_mode {
                WorkloadMode::EachTeacherFull => {
                    total_minutes += lesson_total_minutes;
                }
                WorkloadMode::SplitHours => {
                    let num_teachers = lesson.teacher_ids.len() as i32;
                    if num_teachers > 0 {
                        total_minutes += lesson_total_minutes / num_teachers;
                    }
                }
                WorkloadMode::PrimaryTeacher => {
                    if let Some(primary_id) = lesson.primary_teacher_id {
                        if primary_id == teacher_id {
                            total_minutes += lesson_total_minutes;
                        }
                    } else if let Some(first_id) = lesson.teacher_ids.first() {
                        // Fallback if not configured correctly (though validation should prevent this)
                        if first_id == &teacher_id {
                            total_minutes += lesson_total_minutes;
                        }
                    }
                }
            }
        }

        WorkloadResult { total_minutes }
    }
}
