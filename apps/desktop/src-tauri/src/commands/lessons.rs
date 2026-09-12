use serde::{Deserialize, Serialize};
use tauri::State;
use uuid::Uuid;
use crate::state::AppState;
use crate::error::AppError;
use eduflow_domain::entities::lesson::{Lesson, WorkloadMode, TeachingMode};
use eduflow_domain::entities::subject::SubjectType;
use eduflow_database::repositories::lesson_repo::LessonRepository;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateLessonRequest {
    pub institution_id: Uuid,
    pub subject_id: Uuid,
    pub teacher_ids: Vec<Uuid>,
    pub primary_teacher_id: Option<Uuid>,
    pub group_id: Uuid,
    pub preferred_room_id: Option<Uuid>,
    pub hours_per_week: i32,
    pub duration_slots: i32,
    pub lesson_type: SubjectType,
    pub workload_mode: Option<WorkloadMode>,
    pub teaching_mode: Option<TeachingMode>,
    pub notes: Option<String>,
}

#[tauri::command]
pub async fn list_lessons(
    institution_id: Uuid,
    state: State<'_, AppState>,
) -> Result<Vec<Lesson>, AppError> {
    LessonRepository::new(&state.pool).list_by_institution(institution_id).await.map_err(Into::into)
}

#[tauri::command]
pub async fn create_lesson(
    request: CreateLessonRequest,
    state: State<'_, AppState>,
) -> Result<Lesson, AppError> {
    if let Some(primary) = request.primary_teacher_id {
        if !request.teacher_ids.contains(&primary) {
            return Err(AppError::Validation("primary_teacher_id must be one of the teacher_ids".into()));
        }
    }

    let lesson = Lesson {
        id: Uuid::new_v4(),
        institution_id: request.institution_id,
        subject_id: request.subject_id,
        teacher_ids: request.teacher_ids,
        primary_teacher_id: request.primary_teacher_id,
        group_id: request.group_id,
        preferred_room_id: request.preferred_room_id,
        hours_per_week: request.hours_per_week,
        duration_slots: request.duration_slots,
        lesson_type: request.lesson_type,
        workload_mode: request.workload_mode.unwrap_or_default(),
        teaching_mode: request.teaching_mode.unwrap_or_default(),
        notes: request.notes,
        is_deleted: false,
        created_at: chrono::Utc::now(),
        updated_at: chrono::Utc::now(),
    };
    LessonRepository::new(&state.pool).create(&lesson).await?;
    Ok(lesson)
}

#[tauri::command]
pub async fn get_lesson(
    id: Uuid,
    state: State<'_, AppState>,
) -> Result<Lesson, AppError> {
    LessonRepository::new(&state.pool).get_by_id(id)
        .await?
        .ok_or_else(|| AppError::not_found("Lesson not found"))
}

#[tauri::command]
pub async fn delete_lesson(
    id: Uuid,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    LessonRepository::new(&state.pool).soft_delete(id).await?;
    Ok(())
}
