use async_trait::async_trait;
use eduflow_common::error::EduflowError;
use eduflow_domain::entities::audit::{AIExplanation, FactualAuditReport, SuggestedAction};
use crate::provider::AIProvider;

pub struct RuleBasedFallback;

impl RuleBasedFallback {
    pub fn new() -> Self {
        Self
    }
}

#[async_trait]
impl AIProvider for RuleBasedFallback {
    async fn generate_explanation(&self, report: &FactualAuditReport) -> Result<AIExplanation, EduflowError> {
        let summary = format!(
            "Jadval sifati: {:.1}%. Jami {} ta jiddiy xatolik (hard conflict) va {} ta kichik xatolik (soft violation) mavjud. Xona bandligi: {:.1}%. O'qituvchilar ish yuklamasi balansi: {:.1}%.",
            report.quality_score, report.hard_conflicts, report.soft_violations, report.room_utilization, report.teacher_workload_balance
        );

        let mut key_issues = Vec::new();
        if report.hard_conflicts > 0 {
            key_issues.push(format!("Jadvalda {} ta jiddiy xatolik mavjud (bularni albatta to'g'rilash kerak).", report.hard_conflicts));
        }
        for conflict in &report.conflict_details {
            key_issues.push(format!("{}: {}", conflict.rule_id, conflict.description));
        }

        let mut positive_aspects = Vec::new();
        if report.hard_conflicts == 0 {
            positive_aspects.push("Jadvalda jiddiy xatoliklar (hard conflicts) mavjud emas!".to_string());
        }
        if report.quality_score > 90.0 {
            positive_aspects.push("Jadval juda yuqori sifatga ega (>90%).".to_string());
        }

        Ok(AIExplanation {
            summary,
            key_issues,
            positive_aspects,
            suggested_actions: Vec::new(), // Rule-based doesn't suggest complex actions
        })
    }
}
