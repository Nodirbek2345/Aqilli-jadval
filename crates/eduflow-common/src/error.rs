use thiserror::Error;

#[derive(Debug, Error)]
pub enum EduflowError {
    #[error("Not Found")]
    NotFound,
    #[error("Already Exists")]
    AlreadyExists,
    #[error("Validation Error")]
    ValidationError,
    #[error("Database Error")]
    DatabaseError,
    #[error("Unauthorized")]
    Unauthorized,
    #[error("Internal Error")]
    InternalError,
}
