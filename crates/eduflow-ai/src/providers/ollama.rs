use async_trait::async_trait;
use reqwest::Client;
use serde_json::json;
use eduflow_common::error::EduflowError;
use eduflow_domain::entities::audit::{AIExplanation, FactualAuditReport};
use crate::provider::AIProvider;

pub struct OllamaProvider {
    client: Client,
    url: String,
    model: String,
}

impl OllamaProvider {
    pub fn new(url: Option<String>, model: Option<String>) -> Self {
        Self {
            client: Client::new(),
            url: url.unwrap_or_else(|| "http://localhost:11434/api/generate".to_string()),
            model: model.unwrap_or_else(|| "llama3".to_string()),
        }
    }
}

#[async_trait]
impl AIProvider for OllamaProvider {
    async fn generate_explanation(&self, report: &FactualAuditReport) -> Result<AIExplanation, EduflowError> {
        let system_prompt = "You are an AI assistant analyzing a university timetable. 
You MUST respond with a JSON object in exactly this format:
{
  \"summary\": \"A short paragraph summarizing the timetable state\",
  \"key_issues\": [\"Issue 1\", \"Issue 2\"],
  \"positive_aspects\": [\"Good thing 1\", \"Good thing 2\"],
  \"suggested_actions\": []
}
Do not include any Markdown blocks, just pure JSON. Write in Uzbek language.";

        let prompt_data = serde_json::to_string_pretty(report).unwrap();
        let prompt = format!("{}\n\nAnalyze this factual report and provide an explanation.\n\nReport:\n{}", system_prompt, prompt_data);

        let body = json!({
            "model": self.model,
            "prompt": prompt,
            "stream": false,
            "format": "json"
        });

        let response = self.client.post(&self.url)
            .json(&body)
            .send()
            .await
            .map_err(|e| {
                tracing::error!("Ollama API error: {}", e);
                EduflowError::InternalError
            })?;

        if !response.status().is_success() {
            let error_text = response.text().await.unwrap_or_default();
            tracing::error!("Ollama API failed: {}", error_text);
            return Err(EduflowError::InternalError);
        }

        let resp_json: serde_json::Value = response.json().await
            .map_err(|e| {
                tracing::error!("Invalid JSON from Ollama: {}", e);
                EduflowError::InternalError
            })?;

        let text = resp_json["response"]
            .as_str()
            .ok_or_else(|| {
                tracing::error!("Ollama response missing text");
                EduflowError::InternalError
            })?;

        let explanation: AIExplanation = serde_json::from_str(text)
            .map_err(|e| {
                tracing::error!("Failed to parse Ollama output into AIExplanation: {}", e);
                EduflowError::InternalError
            })?;

        Ok(explanation)
    }
}
