use eduflow_domain::entities::timetable::TimetableEntry;
use eduflow_domain::entities::optimization::OptimizationResult;
use eduflow_domain::value_objects::day_of_week::DayOfWeek;
use eduflow_scheduler::SchedulerContext;
use rand::{SeedableRng, Rng};
use rand_chacha::ChaCha8Rng;

const SCHEDULE_DAYS: [DayOfWeek; 6] = [
    DayOfWeek::Monday,
    DayOfWeek::Tuesday,
    DayOfWeek::Wednesday,
    DayOfWeek::Thursday,
    DayOfWeek::Friday,
    DayOfWeek::Saturday,
];

#[inline]
fn is_strictly_better(candidate: &OptimizationResult, current: &OptimizationResult) -> bool {
    if candidate.hard_conflicts_count != current.hard_conflicts_count {
        return candidate.hard_conflicts_count < current.hard_conflicts_count;
    }
    if (candidate.overall_quality - current.overall_quality).abs() > 1e-9 {
        return candidate.overall_quality > current.overall_quality;
    }
    candidate.soft_violations_count < current.soft_violations_count
}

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
        self.optimize_with_options(initial, ctx, iterations, &SCHEDULE_DAYS)
    }

    pub fn optimize_with_options(
        &self,
        initial: Vec<TimetableEntry>,
        ctx: &SchedulerContext,
        iterations: usize,
        active_days: &[DayOfWeek],
    ) -> (Vec<TimetableEntry>, OptimizationResult) {
        if initial.is_empty() || iterations == 0 || (ctx.rooms.is_empty() && ctx.time_slots.is_empty()) || active_days.is_empty() {
            let score = self.calculate_score(&initial, ctx);
            return (initial, score);
        }

        let mut rng = ChaCha8Rng::seed_from_u64(self.seed);
        let mut current = initial;
        let mut current_score = self.calculate_score(&current, ctx);
        let mut best = current.clone();
        let mut best_score = current_score.clone();

        let initial_temp = 100.0_f64;
        let final_temp = 0.5_f64;
        let cooling = (final_temp / initial_temp).powf(1.0 / iterations as f64);
        let mut temperature = initial_temp;

        let len = current.len();
        let has_rooms = !ctx.rooms.is_empty();
        let has_slots = !ctx.time_slots.is_empty();

        for _ in 0..iterations {
            // 1. Mutate `current` in-place and record rollback info (avoids cloning the whole Vec per step)
            let move_kind = if len >= 2 && has_slots {
                rng.gen_range(0..4)
            } else {
                rng.gen_range(0..3)
            };

            let (idx_a, idx_b, old_a, old_b) = match move_kind {
                // Swap day+slot between two entries (preserves feasibility better on dense schedules)
                3 => {
                    let a = rng.gen_range(0..len);
                    let mut b = rng.gen_range(0..len - 1);
                    if b >= a {
                        b += 1;
                    }
                    let saved_a = (current[a].room_id, current[a].day_of_week, current[a].slot_id);
                    let saved_b = (current[b].room_id, current[b].day_of_week, current[b].slot_id);
                    let tmp_day = current[a].day_of_week;
                    let tmp_slot = current[a].slot_id;
                    current[a].day_of_week = current[b].day_of_week;
                    current[a].slot_id = current[b].slot_id;
                    current[b].day_of_week = tmp_day;
                    current[b].slot_id = tmp_slot;
                    (a, Some(b), saved_a, Some(saved_b))
                }
                // Mutate room only
                0 if has_rooms => {
                    let idx = rng.gen_range(0..len);
                    let saved = (current[idx].room_id, current[idx].day_of_week, current[idx].slot_id);
                    current[idx].room_id = ctx.rooms[rng.gen_range(0..ctx.rooms.len())].id;
                    (idx, None, saved, None)
                }
                // Mutate day + slot only
                1 if has_slots => {
                    let idx = rng.gen_range(0..len);
                    let saved = (current[idx].room_id, current[idx].day_of_week, current[idx].slot_id);
                    current[idx].day_of_week = active_days[rng.gen_range(0..active_days.len())];
                    current[idx].slot_id = ctx.time_slots[rng.gen_range(0..ctx.time_slots.len())].id;
                    (idx, None, saved, None)
                }
                // Mutate room + day + slot
                _ => {
                    let idx = rng.gen_range(0..len);
                    let saved = (current[idx].room_id, current[idx].day_of_week, current[idx].slot_id);
                    if has_rooms {
                        current[idx].room_id = ctx.rooms[rng.gen_range(0..ctx.rooms.len())].id;
                    }
                    if has_slots {
                        current[idx].day_of_week = active_days[rng.gen_range(0..active_days.len())];
                        current[idx].slot_id = ctx.time_slots[rng.gen_range(0..ctx.time_slots.len())].id;
                    }
                    (idx, None, saved, None)
                }
            };

            // 2. Evaluate candidate
            let neighbor_score = self.calculate_score(&current, ctx);

            // 3. Accept or revert in-place
            if is_strictly_better(&neighbor_score, &current_score) {
                current_score = neighbor_score;
                if is_strictly_better(&current_score, &best_score) {
                    best = current.clone();
                    best_score = current_score.clone();
                }
            } else {
                // Annealing acceptance for worse soft-only candidates.
                // CRITICAL: NEVER accept if hard conflicts increase.
                let accept = if neighbor_score.hard_conflicts_count <= current_score.hard_conflicts_count {
                    let delta = neighbor_score.overall_quality - current_score.overall_quality;
                    let prob = if temperature > 0.0 && delta.is_finite() {
                        (delta / temperature).exp().min(1.0)
                    } else {
                        0.0
                    };
                    rng.gen::<f64>() < prob
                } else {
                    false
                };

                if accept {
                    current_score = neighbor_score;
                } else {
                    current[idx_a].room_id = old_a.0;
                    current[idx_a].day_of_week = old_a.1;
                    current[idx_a].slot_id = old_a.2;
                    if let (Some(b), Some(sb)) = (idx_b, old_b) {
                        current[b].room_id = sb.0;
                        current[b].day_of_week = sb.1;
                        current[b].slot_id = sb.2;
                    }
                }
            }

            temperature *= cooling;
        }

        (best, best_score)
    }
}
