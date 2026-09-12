use async_trait::async_trait;
use eduflow_common::error::EduflowError;
use eduflow_domain::entities::audit::{AIExplanation, FactualAuditReport};

#[async_trait]
pub trait AIProvider: Send + Sync {
    async fn generate_explanation(&self, report: &FactualAuditReport) -> Result<AIExplanation, EduflowError>;
}
