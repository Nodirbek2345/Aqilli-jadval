use serde::Deserialize;
use tauri::State;
use uuid::Uuid;
use crate::state::AppState;
use crate::error::AppError;
use eduflow_domain::entities::group::{Group, Shift};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateGroupRequest {
    pub institution_id: Uuid,
    pub name: String,
    pub code: Option<String>,
    pub year: Option<i32>,
    pub department: Option<String>,
    pub shift: Option<Shift>,
    pub student_count: i32,
}

#[tauri::command]
pub async fn list_groups(
    _institution_id: Uuid,
    _state: State<'_, AppState>,
) -> Result<Vec<Group>, AppError> {
    Ok(Vec::new())
}

#[tauri::command]
pub async fn create_group(
    request: CreateGroupRequest,
    _state: State<'_, AppState>,
) -> Result<Group, AppError> {
    let group = Group {
        id: Uuid::new_v4(),
        institution_id: request.institution_id,
        name: request.name,
        code: request.code,
        year: request.year,
        department: request.department,
        shift: request.shift,
        student_count: request.student_count,
        parent_group_id: None,
        notes: None,
        created_at: chrono::Utc::now(),
        updated_at: chrono::Utc::now(),
        is_deleted: false,
    };
    Ok(group)
}

#[tauri::command]
pub async fn get_group(
    id: Uuid,
    _state: State<'_, AppState>,
) -> Result<Group, AppError> {
    Ok(Group {
        id,
        institution_id: Uuid::new_v4(),
        name: "Guruh".to_string(),
        code: None,
        year: Some(1),
        department: None,
        shift: Some(Shift::Morning),
        student_count: 25,
        parent_group_id: None,
        notes: None,
        created_at: chrono::Utc::now(),
        updated_at: chrono::Utc::now(),
        is_deleted: false,
    })
}

#[tauri::command]
pub async fn delete_group(
    _id: Uuid,
    _state: State<'_, AppState>,
) -> Result<(), AppError> {
    Ok(())
}
