use serde::{Deserialize, Serialize};
use tauri::State;
use uuid::Uuid;
use crate::state::AppState;
use crate::error::AppError;
use eduflow_domain::entities::room::{Room, RoomType};
use eduflow_database::repositories::room_repo::RoomRepository;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateRoomRequest {
    pub institution_id: Uuid,
    pub name: String,
    pub capacity: i32,
    pub room_type: RoomType,
    pub building: Option<String>,
}

#[tauri::command]
pub async fn list_rooms(
    institution_id: Uuid,
    state: State<'_, AppState>,
) -> Result<Vec<Room>, AppError> {
    RoomRepository::new(&state.pool).list_by_institution(institution_id).await.map_err(Into::into)
}

#[tauri::command]
pub async fn create_room(
    request: CreateRoomRequest,
    state: State<'_, AppState>,
) -> Result<Room, AppError> {
    let room = Room {
        id: Uuid::new_v4(),
        institution_id: request.institution_id,
        name: request.name,
        number: None,
        building: request.building,
        floor: None,
        capacity: request.capacity,
        room_type: request.room_type,
        features: vec![],
        is_active: true,
        notes: None,
        is_deleted: false,
        created_at: chrono::Utc::now(),
        updated_at: chrono::Utc::now(),
    };
    RoomRepository::new(&state.pool).create(&room).await?;
    Ok(room)
}

#[tauri::command]
pub async fn get_room(
    id: Uuid,
    state: State<'_, AppState>,
) -> Result<Room, AppError> {
    RoomRepository::new(&state.pool).get_by_id(id)
        .await?
        .ok_or_else(|| AppError::not_found("Room not found"))
}

#[tauri::command]
pub async fn delete_room(
    id: Uuid,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    RoomRepository::new(&state.pool).soft_delete(id).await?;
    Ok(())
}
