use serde::Serialize;
use std::fmt::{Display, Formatter};
use sqlx::Error as SqlxError;

#[derive(Debug, Serialize)]
#[serde(tag = "type", content = "message")]
pub enum AppError {
    Database(String),
    NotFound(String),
    Validation(String),
    Unauthorized(String),
    Internal(String),
    Scheduler(String),
    AIError(String),
    ImportError(String),
    ExportError(String),
}

impl AppError {
    pub fn not_found(msg: impl Into<String>) -> Self {
        Self::NotFound(msg.into())
    }
}

impl Display for AppError {
    fn fmt(&self, f: &mut Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Database(msg) => write!(f, "Database error: {}", msg),
            Self::NotFound(msg) => write!(f, "Not found: {}", msg),
            Self::Validation(msg) => write!(f, "Validation error: {}", msg),
            Self::Unauthorized(msg) => write!(f, "Unauthorized: {}", msg),
            Self::Internal(msg) => write!(f, "Internal error: {}", msg),
            Self::Scheduler(msg) => write!(f, "Scheduler error: {}", msg),
            Self::AIError(msg) => write!(f, "AI error: {}", msg),
            Self::ImportError(msg) => write!(f, "Import error: {}", msg),
            Self::ExportError(msg) => write!(f, "Export error: {}", msg),
        }
    }
}

impl std::error::Error for AppError {}

impl From<SqlxError> for AppError {
    fn from(err: SqlxError) -> Self {
        Self::Database(err.to_string())
    }
}

impl From<eduflow_common::error::EduflowError> for AppError {
    fn from(err: eduflow_common::error::EduflowError) -> Self {
        match err {
            eduflow_common::error::EduflowError::NotFound => Self::NotFound("Not found".to_string()),
            eduflow_common::error::EduflowError::AlreadyExists => Self::Validation("Already exists".to_string()),
            eduflow_common::error::EduflowError::ValidationError => Self::Validation("Validation error".to_string()),
            eduflow_common::error::EduflowError::DatabaseError => Self::Database("Database error".to_string()),
            eduflow_common::error::EduflowError::Unauthorized => Self::Unauthorized("Unauthorized".to_string()),
            eduflow_common::error::EduflowError::InternalError => Self::Internal("Internal error".to_string()),
        }
    }
}
