use serde::{Deserialize, Serialize};
use thiserror::Error;

pub mod provider;
pub mod providers;
pub mod audit;

#[derive(Debug, Error)]
pub enum AIError {
    #[error("API request failed: {0}")]
    ApiError(String),
    #[error("Could not parse intent: {0}")]
    ParseError(String),
    #[error("Provider unavailable")]
    Unavailable,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(tag = "type")]
pub enum StructuredIntent {
    #[serde(rename = "SET_TEACHER_AVAILABILITY")]
    SetTeacherAvailability {
        teacher: String,
        day: String,
        available: bool,
    },
    #[serde(rename = "SET_ROOM_RESTRICTION")]
    SetRoomRestriction {
        room: String,
        reason: String,
    },
    #[serde(rename = "OPTIMIZE_TIMETABLE")]
    OptimizeTimetable,
    #[serde(rename = "UNKNOWN")]
    Unknown {
        original_text: String,
    }
}

#[async_trait::async_trait]
pub trait AIProvider {
    async fn parse_intent(&self, input: &str) -> Result<StructuredIntent, AIError>;
}

pub struct RuleBasedFallbackProvider;

#[async_trait::async_trait]
impl AIProvider for RuleBasedFallbackProvider {
    async fn parse_intent(&self, input: &str) -> Result<StructuredIntent, AIError> {
        let text = input.to_lowercase();
        
        // Very basic regex/rule fallback
        if text.contains("ishlamasin") || text.contains("kelmasin") {
            let day = if text.contains("dushanba") { "monday" } 
                else if text.contains("seshanba") { "tuesday" }
                else { "unknown" };
                
            let teacher = input.split_whitespace().next().unwrap_or("Unknown").to_string();
            
            return Ok(StructuredIntent::SetTeacherAvailability {
                teacher,
                day: day.to_string(),
                available: false,
            });
        }
        
        Ok(StructuredIntent::Unknown { original_text: input.to_string() })
    }
}

pub struct AIGateway {
    providers: Vec<Box<dyn AIProvider + Send + Sync>>,
}

impl Default for AIGateway {
    fn default() -> Self {
        Self::new()
    }
}

impl AIGateway {
    pub fn new() -> Self {
        Self {
            providers: vec![
                // In a real app we would try Gemini/Ollama first, then fallback
                Box::new(RuleBasedFallbackProvider),
            ]
        }
    }

    pub async fn process_command(&self, input: &str) -> Result<StructuredIntent, AIError> {
        for provider in &self.providers {
            match provider.parse_intent(input).await {
                Ok(intent) => return Ok(intent),
                Err(AIError::Unavailable) => continue, // Try next provider
                Err(e) => return Err(e),
            }
        }
        Err(AIError::ParseError("No AI providers were able to process the request.".into()))
    }
}
