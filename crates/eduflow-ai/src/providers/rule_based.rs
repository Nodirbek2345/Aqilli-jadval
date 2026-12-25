use async_trait::async_trait;
use eduflow_common::error::EduflowError;
use eduflow_domain::entities::audit::{AIExplanation, FactualAuditReport};
use crate::provider::AIProvider;

pub struct RuleBasedFallback;

impl RuleBasedFallback {
    pub fn new() -> Self {
        Self
    }
}

fn rule_id_label_uz(rule_id: &str) -> &'static str {
    match rule_id {
        "teacher_overlap" => "O'qituvchi parallel to'qnashuvi",
        "group_overlap" => "Guruh parallel to'qnashuvi",
        "room_overlap" => "Xona parallel to'qnashuvi",
        "room_capacity" => "Xona sig'imi",
        "teacher_availability" => "Yopilgan o'qituvchi vaqti",
        "group_availability" => "Yopilgan kun/guruh vaqti",
        "subject_availability" => "Yopilgan fan vaqti",
        "teacher_gap" => "O'qituvchi jadvalidagi oyna",
        "group_gap" => "Guruh jadvalidagi oyna",
        "morning_gap" => "1–3-paralardagi bo'shliq",
        "max_consecutive" => "Ketma-ket darslar ko'pligi",
        "subject_same_day" => "Bir kunda takrorlangan fan",
        "balanced_three_pairs" => "Kunlik para balansi (1–3-para)",
        "early_week_preference" => "Hafta boshi ustuvorligi",
        "room_distribution_balance" => "Xona taqsimoti",
        "room_capacity_efficiency" => "Xona sig'imi samaradorligi",
        _ => "Tekshiruv ogohlantirishi",
    }
}

fn translate_description_uz(rule_id: &str, desc: &str) -> String {
    // If description is already written in Uzbek (e.g. from audit.rs), return it verbatim.
    let lower = desc.to_ascii_lowercase();
    let looks_english = lower.contains("teacher has ")
        || lower.contains("group has ")
        || lower.contains("room has ")
        || lower.contains("same subject appears")
        || lower.contains("is already booked")
        || lower.contains("unused seats")
        || lower.contains("lesson placed on day")
        || lower.contains("lesson uses slot");
    if !looks_english {
        return desc.to_string();
    }

    match rule_id {
        "teacher_gap" => "O'qituvchi kunlik jadvalida bo'sh oyna (fortochka) bor.".to_string(),
        "group_gap" => "Guruh kunlik jadvalida bo'sh oyna (fortochka) bor.".to_string(),
        "max_consecutive" => "O'qituvchida ketma-ket darslar soni me'yordan ko'p.".to_string(),
        "subject_same_day" => "Bir xil fan bitta guruhda bir kunda bir necha marta qo'yilgan.".to_string(),
        "teacher_overlap" => "Bitta o'qituvchi bir vaqtda ikki guruhga parallel qo'yilgan.".to_string(),
        "group_overlap" => "Bitta guruhga bir vaqtda ikki xil dars parallel qo'yilgan.".to_string(),
        "balanced_three_pairs" => "Boshqa kunlarda 3 paradan kam dars bo'lsa ham 4-paraga dars tushgan.".to_string(),
        "early_week_preference" => "Dars haftaning keyingi kuniga qo'yilgan.".to_string(),
        _ => desc.to_string(),
    }
}

#[async_trait]
impl AIProvider for RuleBasedFallback {
    async fn generate_explanation(&self, report: &FactualAuditReport) -> Result<AIExplanation, EduflowError> {
        let summary = if report.hard_conflicts == 0 {
            format!(
                "Jadval sifati: {:.1}%. Parallel to'qnashuvlar va qattiq qoida buzilishlari: 0 ta. Kichik kamchiliklar (oyna, takroriy fan yoki bo'sh 1–3-para): {} ta. O'qituvchilar yuklama balansi: {:.1}%.",
                report.quality_score, report.soft_violations, report.teacher_workload_balance
            )
        } else {
            format!(
                "Diqqat! Jadval sifati: {:.1}%. Jiddiy parallel to'qnashuv yoki qattiq qoida buzilishlari: {} ta (darhol tuzatish kerak). Kichik kamchiliklar: {} ta. O'qituvchilar yuklama balansi: {:.1}%.",
                report.quality_score, report.hard_conflicts, report.soft_violations, report.teacher_workload_balance
            )
        };

        let mut key_issues = Vec::new();
        for conflict in &report.conflict_details {
            let label = rule_id_label_uz(&conflict.rule_id);
            let body = translate_description_uz(&conflict.rule_id, &conflict.description);
            if let Some(tip) = &conflict.suggested_action {
                let is_english_tip = tip.starts_with("Move ")
                    || tip.starts_with("Compact ")
                    || tip.starts_with("Spread ")
                    || tip.starts_with("Use ")
                    || tip.starts_with("Reschedule ")
                    || tip.starts_with("Fill ")
                    || tip.starts_with("Consider ");
                if !is_english_tip && !tip.trim().is_empty() {
                    key_issues.push(format!("{}: {} — Tavsiya: {}", label, body, tip));
                    continue;
                }
            }
            key_issues.push(format!("{}: {}", label, body));
        }

        let mut positive_aspects = Vec::new();
        if report.hard_conflicts == 0 {
            positive_aspects.push("Jadvalda o'qituvchi va guruhlar bo'yicha birorta ham parallel to'qnashuv yo'q!".to_string());
        }
        if report.soft_violations == 0 {
            positive_aspects.push("1–3-paralarda bo'shliqlar, oynalar va takroriy fanlar aniqlanmadi.".to_string());
        }
        if report.quality_score > 90.0 {
            positive_aspects.push("Jadval juda yuqori sifatga ega (90% dan yuqori).".to_string());
        }

        Ok(AIExplanation {
            summary,
            key_issues,
            positive_aspects,
            suggested_actions: Vec::new(),
        })
    }
}
