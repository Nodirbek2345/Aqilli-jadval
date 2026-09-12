use serde::Deserialize;
use tauri::State;
use uuid::Uuid;
use crate::state::AppState;
use crate::error::AppError;
use eduflow_domain::entities::teacher::Teacher;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateTeacherRequest {
    pub institution_id: Uuid,
    pub full_name: String,
    pub short_name: Option<String>,
    pub phone: Option<String>,
    pub email: Option<String>,
    pub department: Option<String>,
    pub max_hours_per_week: Option<i32>,
}

#[tauri::command]
pub async fn list_teachers(
    _institution_id: Uuid,
    _state: State<'_, AppState>,
) -> Result<Vec<Teacher>, AppError> {
    Ok(Vec::new())
}

#[tauri::command]
pub async fn create_teacher(
    request: CreateTeacherRequest,
    _state: State<'_, AppState>,
) -> Result<Teacher, AppError> {
    let teacher = Teacher {
        id: Uuid::new_v4(),
        institution_id: request.institution_id,
        full_name: request.full_name,
        short_name: request.short_name,
        phone: request.phone,
        email: request.email,
        department: request.department,
        min_hours_per_week: 0,
        max_hours_per_week: request.max_hours_per_week,
        preferred_days: Vec::new(),
        notes: None,
        created_at: chrono::Utc::now(),
        updated_at: chrono::Utc::now(),
        is_deleted: false,
    };
    Ok(teacher)
}

#[tauri::command]
pub async fn get_teacher(
    id: Uuid,
    _state: State<'_, AppState>,
) -> Result<Teacher, AppError> {
    Ok(Teacher {
        id,
        institution_id: Uuid::new_v4(),
        full_name: "O'qituvchi".to_string(),
        short_name: None,
        phone: None,
        email: None,
        department: None,
        min_hours_per_week: 0,
        max_hours_per_week: Some(20),
        preferred_days: Vec::new(),
        notes: None,
        created_at: chrono::Utc::now(),
        updated_at: chrono::Utc::now(),
        is_deleted: false,
    })
}

#[tauri::command]
pub async fn delete_teacher(
    _id: Uuid,
    _state: State<'_, AppState>,
) -> Result<(), AppError> {
    Ok(())
}
