use std::env;
use eduflow_common::error::EduflowError;
use eduflow_domain::entities::audit::{AIExplanation, FactualAuditReport};
use crate::provider::AIProvider;
use crate::providers::{GeminiProvider, OllamaProvider, RuleBasedFallback};

pub async fn generate_audit_explanation(report: &FactualAuditReport, custom_api_key: Option<String>) -> Result<AIExplanation, EduflowError> {
    // Determine which provider to use.
    if let Some(key) = custom_api_key {
        let gemini = GeminiProvider::with_api_key(key);
        if let Ok(explanation) = gemini.generate_explanation(report).await {
            return Ok(explanation);
        }
    } else if env::var("GEMINI_API_KEY_1").is_ok() {
        if let Ok(gemini) = GeminiProvider::new() {
            if let Ok(explanation) = gemini.generate_explanation(report).await {
                return Ok(explanation);
            }
        }
    }

    // Try Ollama as a fallback if URL is configured or default
    let ollama = OllamaProvider::new(None, None);
    if let Ok(explanation) = ollama.generate_explanation(report).await {
        return Ok(explanation);
    }

    // Ultimate fallback is the rule-based deterministic output
    let fallback = RuleBasedFallback::new();
    fallback.generate_explanation(report).await
}
