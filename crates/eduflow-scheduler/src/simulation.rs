use eduflow_domain::entities::TimetableEntry;
use eduflow_domain::entities::optimization::OptimizationResult;
use eduflow_constraints::scoring::ScoringEngine;
use uuid::Uuid;
use crate::SchedulerContext;

pub struct WhatIfSimulator;

impl WhatIfSimulator {
    pub fn simulate_move(
        entries: &[TimetableEntry],
        ctx: &SchedulerContext,
        target_entry_id: Uuid,
        new_room_id: Option<Uuid>,
        new_slot_id: Option<Uuid>,
    ) -> Result<OptimizationResult, String> {
        let mut cloned_entries = entries.to_vec();
        
        let target_idx = cloned_entries.iter().position(|e| e.id == target_entry_id)
            .ok_or_else(|| "Entry not found".to_string())?;
        
        let mut target = cloned_entries[target_idx].clone();
        
        if let Some(r_id) = new_room_id {
            target.room_id = r_id;
        }
        
        if let Some(s_id) = new_slot_id {
            target.slot_id = s_id;
        }
        
        cloned_entries[target_idx] = target;

        let new_score = ScoringEngine::calculate_score(&cloned_entries, &ctx.hard_constraints, &ctx.soft_constraints);
        
        Ok(new_score)
    }
}
