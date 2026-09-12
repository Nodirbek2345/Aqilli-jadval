use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Priority {
    Critical,
    High,
    Medium,
    Low,
}

impl Priority {
    pub fn weight_multiplier(self) -> f64 {
        match self {
            Self::Critical => 100.0,
            Self::High => 10.0,
            Self::Medium => 2.0,
            Self::Low => 1.0,
        }
    }
}
