use serde::Deserialize;
use tauri::State;
use uuid::Uuid;
use crate::state::AppState;
use crate::error::AppError;
use eduflow_domain::entities::institution::Institution;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateInstitutionRequest {
    pub name: String,
    pub short_name: Option<String>,
    pub address: Option<String>,
    pub phone: Option<String>,
    pub email: Option<String>,
    pub academic_year: String,
    pub current_semester: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInstitutionRequest {
    pub name: String,
    pub short_name: Option<String>,
    pub address: Option<String>,
    pub phone: Option<String>,
    pub email: Option<String>,
    pub academic_year: String,
    pub current_semester: String,
}

#[tauri::command]
pub async fn create_institution(
    request: CreateInstitutionRequest,
    _state: State<'_, AppState>,
) -> Result<Institution, AppError> {
    let institution = Institution {
        id: Uuid::new_v4(),
        name: request.name,
        short_name: request.short_name,
        address: request.address,
        phone: request.phone,
        email: request.email,
        academic_year: request.academic_year,
        current_semester: request.current_semester,
        timezone: "Asia/Tashkent".to_string(),
        created_at: chrono::Utc::now(),
        updated_at: chrono::Utc::now(),
        is_deleted: false,
    };
    Ok(institution)
}

#[tauri::command]
pub async fn get_institution(
    id: Uuid,
    _state: State<'_, AppState>,
) -> Result<Institution, AppError> {
    Ok(Institution {
        id,
        name: "EduFlow AI Academy".to_string(),
        short_name: Some("EAA".to_string()),
        address: Some("Toshkent, O'zbekiston".to_string()),
        phone: None,
        email: None,
        academic_year: "2026-2027".to_string(),
        current_semester: "1-semestr".to_string(),
        timezone: "Asia/Tashkent".to_string(),
        created_at: chrono::Utc::now(),
        updated_at: chrono::Utc::now(),
        is_deleted: false,
    })
}

#[tauri::command]
pub async fn update_institution(
    id: Uuid,
    request: UpdateInstitutionRequest,
    _state: State<'_, AppState>,
) -> Result<Institution, AppError> {
    Ok(Institution {
        id,
        name: request.name,
        short_name: request.short_name,
        address: request.address,
        phone: request.phone,
        email: request.email,
        academic_year: request.academic_year,
        current_semester: request.current_semester,
        timezone: "Asia/Tashkent".to_string(),
        created_at: chrono::Utc::now(),
        updated_at: chrono::Utc::now(),
        is_deleted: false,
    })
}
