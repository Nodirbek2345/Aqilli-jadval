use serde::{Deserialize, Serialize};
use tauri::State;
use uuid::Uuid;
use crate::state::AppState;
use crate::error::AppError;
use eduflow_domain::entities::setting::Setting;
use eduflow_database::repositories::settings_repo::SettingsRepository;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateSettingRequest {
    pub value: String,
}

#[tauri::command]
pub async fn get_settings(
    institution_id: Uuid,
    state: State<'_, AppState>,
) -> Result<Vec<Setting>, AppError> {
    SettingsRepository::new(&state.pool).list_by_institution(institution_id).await.map_err(Into::into)
}

#[tauri::command]
pub async fn update_setting(
    id: Uuid,
    request: UpdateSettingRequest,
    state: State<'_, AppState>,
) -> Result<Setting, AppError> {
    let mut setting = SettingsRepository::new(&state.pool).get_by_id(id)
        .await?
        .ok_or_else(|| AppError::not_found("Setting not found"))?;
        
    setting.value = request.value;
    setting.updated_at = chrono::Utc::now();
    
    SettingsRepository::new(&state.pool).update(&setting).await?;
    Ok(setting)
}
