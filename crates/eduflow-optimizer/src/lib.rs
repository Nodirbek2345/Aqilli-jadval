use eduflow_domain::entities::timetable::TimetableEntry;
use eduflow_domain::entities::optimization::OptimizationResult;
use eduflow_scheduler::SchedulerContext;
use eduflow_constraints::evaluator::{ConstraintRule, EvaluationResult};
use rand::{SeedableRng, Rng};
use rand_chacha::ChaCha8Rng;

pub struct Optimizer {
    seed: u64,
}

impl Optimizer {
    pub fn new(seed: u64) -> Self {
        Self { seed }
    }

    pub fn calculate_score(&self, timetable: &[TimetableEntry], ctx: &SchedulerContext) -> OptimizationResult {
        eduflow_constraints::scoring::ScoringEngine::calculate_score(
            timetable,
            &ctx.hard_constraints,
            &ctx.soft_constraints,
        )
    }

    pub fn optimize(&self, initial: Vec<TimetableEntry>, ctx: &SchedulerContext, iterations: usize) -> (Vec<TimetableEntry>, OptimizationResult) {
        let mut rng = ChaCha8Rng::seed_from_u64(self.seed);
        let mut current = initial.clone();
        let mut current_score = self.calculate_score(&current, ctx);
        let mut best = current.clone();
        let mut best_score = current_score.clone();

        // Simulated Annealing stub
        let mut temperature = 100.0;

        for _ in 0..iterations {
            if current.is_empty() { break; }

            // 1. Pick a random entry
            let idx = rng.gen_range(0..current.len());
            let mut neighbor = current.clone();

            // 2. Mutate (swap room or slot)
            if !ctx.rooms.is_empty() && !ctx.time_slots.is_empty() {
                let random_room = &ctx.rooms[rng.gen_range(0..ctx.rooms.len())];
                let random_slot = &ctx.time_slots[rng.gen_range(0..ctx.time_slots.len())];
                neighbor[idx].room_id = random_room.id;
                neighbor[idx].slot_id = random_slot.id;
            }

            // 3. Evaluate
            let neighbor_score = self.calculate_score(&neighbor, ctx);

            // Lexicographic comparison: true if neighbor is STRICTLY BETTER
            let is_better = if neighbor_score.hard_conflicts_count < current_score.hard_conflicts_count {
                true
            } else if neighbor_score.hard_conflicts_count == current_score.hard_conflicts_count {
                if neighbor_score.soft_violations_count < current_score.soft_violations_count {
                    true
                } else if neighbor_score.soft_violations_count == current_score.soft_violations_count {
                    neighbor_score.overall_quality > current_score.overall_quality
                } else {
                    false
                }
            } else {
                false
            };

            // 4. Accept or reject
            if is_better {
                current = neighbor.clone();
                current_score = neighbor_score.clone();
                
                // check if better than best
                let is_new_best = if current_score.hard_conflicts_count < best_score.hard_conflicts_count {
                    true
                } else if current_score.hard_conflicts_count == best_score.hard_conflicts_count {
                    if current_score.soft_violations_count < best_score.soft_violations_count {
                        true
                    } else if current_score.soft_violations_count == best_score.soft_violations_count {
                        current_score.overall_quality > best_score.overall_quality
                    } else {
                        false
                    }
                } else {
                    false
                };

                if is_new_best {
                    best = current.clone();
                    best_score = current_score.clone();
                }
            } else {
                // Annealing acceptance for WORSE candidates. 
                // CRITICAL: NEVER accept if hard conflicts increase.
                if neighbor_score.hard_conflicts_count <= current_score.hard_conflicts_count {
                    let acceptance_prob = ((neighbor_score.overall_quality - current_score.overall_quality) / temperature).exp();
                    if rng.gen::<f64>() < acceptance_prob {
                        current = neighbor;
                        current_score = neighbor_score;
                    }
                }
            }

            temperature *= 0.99;
        }

        (best, best_score)

    }
}
