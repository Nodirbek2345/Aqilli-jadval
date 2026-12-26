use async_trait::async_trait;
use reqwest::Client;
use serde_json::json;
use std::env;
use eduflow_common::error::EduflowError;
use eduflow_domain::entities::audit::{AIExplanation, FactualAuditReport};
use crate::provider::AIProvider;

pub struct GeminiProvider {
    client: Client,
    api_key: String,
}

impl GeminiProvider {
    pub fn new() -> Result<Self, EduflowError> {
        let api_key = env::var("GEMINI_API_KEY_1")
            .map_err(|_| {
                tracing::error!("GEMINI_API_KEY_1 is not set in environment");
                EduflowError::InternalError
            })?;
        
        Ok(Self {
            client: Client::new(),
            api_key,
        })
    }

    pub fn with_api_key(api_key: String) -> Self {
        Self {
            client: Client::new(),
            api_key,
        }
    }
}

#[async_trait]
impl AIProvider for GeminiProvider {
    async fn generate_explanation(&self, report: &FactualAuditReport) -> Result<AIExplanation, EduflowError> {
        let url = format!(
            "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key={}",
            self.api_key
        );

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
        let prompt = format!("Analyze this factual report and provide an explanation.\n\nReport:\n{}", prompt_data);

        let body = json!({
            "system_instruction": {
                "parts": [
                    { "text": system_prompt }
                ]
            },
            "contents": [
                {
                    "parts": [
                        { "text": prompt }
                    ]
                }
            ],
            "generationConfig": {
                "response_mime_type": "application/json"
            }
        });

        let response = self.client.post(&url)
            .json(&body)
            .send()
            .await
            .map_err(|e| {
                tracing::error!("Gemini API error: {}", e);
                EduflowError::InternalError
            })?;

        if !response.status().is_success() {
            let error_text = response.text().await.unwrap_or_default();
            tracing::error!("Gemini API failed: {}", error_text);
            return Err(EduflowError::InternalError);
        }

        let resp_json: serde_json::Value = response.json().await
            .map_err(|e| {
                tracing::error!("Invalid JSON from Gemini: {}", e);
                EduflowError::InternalError
            })?;

        let text = resp_json["candidates"][0]["content"]["parts"][0]["text"]
            .as_str()
            .ok_or_else(|| {
                tracing::error!("Gemini response missing text");
                EduflowError::InternalError
            })?;

        let explanation: AIExplanation = serde_json::from_str(text)
            .map_err(|e| {
                tracing::error!("Failed to parse Gemini output into AIExplanation: {}", e);
                EduflowError::InternalError
            })?;

        Ok(explanation)
    }
}
