use serde::{Deserialize, Serialize};
use tauri::State;
use uuid::Uuid;
use crate::state::AppState;
use crate::error::AppError;
use eduflow_domain::entities::time_slot::{TimeSlot, SlotType};
use eduflow_database::repositories::time_slot_repo::TimeSlotRepository;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateTimeSlotRequest {
    pub institution_id: Uuid,
    pub slot_number: i32,
    pub start_time: String,
    pub end_time: String,
    pub slot_type: SlotType,
    pub label: Option<String>,
}

#[tauri::command]
pub async fn list_time_slots(
    institution_id: Uuid,
    state: State<'_, AppState>,
) -> Result<Vec<TimeSlot>, AppError> {
    TimeSlotRepository::new(&state.pool).list_by_institution(institution_id).await.map_err(Into::into)
}

#[tauri::command]
pub async fn create_time_slot(
    request: CreateTimeSlotRequest,
    state: State<'_, AppState>,
) -> Result<TimeSlot, AppError> {
    let time_slot = TimeSlot {
        id: Uuid::new_v4(),
        institution_id: request.institution_id,
        slot_number: request.slot_number,
        start_time: request.start_time,
        end_time: request.end_time,
        slot_type: request.slot_type,
        label: request.label,
        created_at: chrono::Utc::now(),
    };
    TimeSlotRepository::new(&state.pool).create(&time_slot).await?;
    Ok(time_slot)
}

#[tauri::command]
pub async fn delete_time_slot(
    id: Uuid,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    TimeSlotRepository::new(&state.pool).delete(id).await?;
    Ok(())
}
