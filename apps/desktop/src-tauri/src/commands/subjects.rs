use serde::Deserialize;
use tauri::State;
use uuid::Uuid;
use crate::state::AppState;
use crate::error::AppError;
use eduflow_domain::entities::subject::{Subject, SubjectType};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateSubjectRequest {
    pub institution_id: Uuid,
    pub name: String,
    pub short_name: Option<String>,
    pub code: Option<String>,
    pub subject_type: Option<SubjectType>,
    pub default_duration: Option<i32>,
    pub color: Option<String>,
}

#[tauri::command]
pub async fn list_subjects(
    _institution_id: Uuid,
    _state: State<'_, AppState>,
) -> Result<Vec<Subject>, AppError> {
    Ok(Vec::new())
}

#[tauri::command]
pub async fn create_subject(
    request: CreateSubjectRequest,
    _state: State<'_, AppState>,
) -> Result<Subject, AppError> {
    let subject = Subject {
        id: Uuid::new_v4(),
        institution_id: request.institution_id,
        name: request.name,
        short_name: request.short_name,
        code: request.code,
        subject_type: request.subject_type.unwrap_or(SubjectType::Lecture),
        default_duration: request.default_duration.unwrap_or(1),
        required_room_features: Vec::new(),
        color: request.color,
        notes: None,
        created_at: chrono::Utc::now(),
        updated_at: chrono::Utc::now(),
        is_deleted: false,
    };
    Ok(subject)
}

#[tauri::command]
pub async fn get_subject(
    id: Uuid,
    _state: State<'_, AppState>,
) -> Result<Subject, AppError> {
    Ok(Subject {
        id,
        institution_id: Uuid::new_v4(),
        name: "Fan".to_string(),
        short_name: None,
        code: None,
        subject_type: SubjectType::Lecture,
        default_duration: 1,
        required_room_features: Vec::new(),
        color: None,
        notes: None,
        created_at: chrono::Utc::now(),
        updated_at: chrono::Utc::now(),
        is_deleted: false,
    })
}

#[tauri::command]
pub async fn delete_subject(
    _id: Uuid,
    _state: State<'_, AppState>,
) -> Result<(), AppError> {
    Ok(())
}
