use serde::{Deserialize, Serialize};
use tauri::State;
use uuid::Uuid;
use crate::state::AppState;
use crate::error::AppError;
use eduflow_domain::entities::constraint::{Constraint, ConstraintType, ConstraintCategory};
use eduflow_domain::value_objects::priority::Priority;
use eduflow_database::repositories::constraint_repo::ConstraintRepository;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateConstraintRequest {
    pub institution_id: Uuid,
    pub name: String,
    pub description: Option<String>,
    pub constraint_type: ConstraintType,
    pub category: ConstraintCategory,
    pub rule_type: String,
    pub parameters: serde_json::Value,
    pub priority: Priority,
    pub weight: f64,
    pub entity_type: Option<String>,
    pub entity_id: Option<Uuid>,
}

#[tauri::command]
pub async fn list_constraints(
    institution_id: Uuid,
    state: State<'_, AppState>,
) -> Result<Vec<Constraint>, AppError> {
    ConstraintRepository::new(&state.pool).list_by_institution(institution_id).await.map_err(Into::into)
}

#[tauri::command]
pub async fn create_constraint(
    request: CreateConstraintRequest,
    state: State<'_, AppState>,
) -> Result<Constraint, AppError> {
    let constraint = Constraint {
        id: Uuid::new_v4(),
        institution_id: request.institution_id,
        name: request.name,
        description: request.description,
        constraint_type: request.constraint_type,
        category: request.category,
        rule_type: request.rule_type,
        parameters: request.parameters,
        priority: request.priority,
        weight: request.weight,
        is_active: true,
        entity_type: request.entity_type,
        entity_id: request.entity_id,
        created_at: chrono::Utc::now(),
        updated_at: chrono::Utc::now(),
    };
    ConstraintRepository::new(&state.pool).create(&constraint).await?;
    Ok(constraint)
}

#[tauri::command]
pub async fn delete_constraint(
    id: Uuid,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    ConstraintRepository::new(&state.pool).delete(id).await?;
    Ok(())
}
