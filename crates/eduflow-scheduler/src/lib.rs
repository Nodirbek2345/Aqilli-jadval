pub mod simulation;

use std::collections::HashMap;
use chrono::Utc;
use rand::{Rng, SeedableRng};
use rand_chacha::ChaCha8Rng;
use uuid::Uuid;

use eduflow_constraints::evaluator::{ConstraintRule, EvaluationResult};
use eduflow_constraints::rules::time_utils::{
    count_time_gaps, intervals_overlap, resolve_group_interval_minutes,
    MAX_BREAK_MINUTES_BEFORE_GAP,
};
use eduflow_domain::entities::conflict::ConflictContext;
use eduflow_domain::entities::lesson::{Lesson, TeachingMode};
use eduflow_domain::entities::optimization::SoftConstraintConfig;
use eduflow_domain::entities::room::Room;
use eduflow_domain::entities::time_slot::TimeSlot;
use eduflow_domain::entities::timetable::TimetableEntry;
use eduflow_domain::errors::DomainError;
use eduflow_domain::value_objects::day_of_week::DayOfWeek;

const SCHEDULE_DAYS: [DayOfWeek; 6] = [
    DayOfWeek::Monday,
    DayOfWeek::Tuesday,
    DayOfWeek::Wednesday,
    DayOfWeek::Thursday,
    DayOfWeek::Friday,
    DayOfWeek::Saturday,
];

const MAX_ATTEMPTS: usize = 48;

#[inline]
fn day_to_idx(day: DayOfWeek) -> usize {
    day.to_i32().clamp(0, 5) as usize
}

#[inline]
fn slot_bit(slot_number: i32) -> u64 {
    if (0..64).contains(&slot_number) {
        1u64 << (slot_number as u32)
    } else {
        0
    }
}

#[inline]
fn mask_gaps(mask: u64) -> usize {
    let count = mask.count_ones() as usize;
    if count < 2 {
        return 0;
    }
    let first = mask.trailing_zeros() as usize;
    let last = 63 - mask.leading_zeros() as usize;
    (last - first + 1) - count
}

/// Counts BOTH leading empty morning slots (e.g. empty 1-para while 2..4-para are occupied)
/// AND internal gaps between occupied slots (e.g. [0, 2, 3]).
#[inline]
fn morning_and_internal_gaps(mask: u64) -> usize {
    let count = mask.count_ones() as usize;
    if count == 0 {
        return 0;
    }
    let last = 63 - mask.leading_zeros() as usize;
    (last + 1) - count
}

#[derive(Debug, Clone, Default)]
pub struct ScheduleOptions {
    /// Weekdays that are globally closed (no lessons may be placed on them).
    pub closed_days: Vec<DayOfWeek>,
    /// When true, strongly pack lessons into the earliest open days (Monday -> Saturday).
    pub prefer_early_days: bool,
    /// When set (e.g. Some(3)), automatic placement strictly uses only the first N chronological
    /// pairs per day, keeping later pairs (like 4-para) empty for manual placement.
    pub max_auto_pairs_per_day: Option<usize>,
    /// Optional per-group `(start_min, end_min)` schedules indexed by `slot_number`.
    /// When populated, teacher busy checks and swap repair use real clock intervals.
    pub group_slot_times: HashMap<Uuid, Vec<(i32, i32)>>,
}

pub struct SchedulerContext {
    pub lessons: Vec<Lesson>,
    pub rooms: Vec<Room>,
    pub time_slots: Vec<TimeSlot>,
    pub hard_constraints: Vec<Box<dyn ConstraintRule>>,
    pub soft_constraints: Vec<Box<dyn ConstraintRule>>,
    pub soft_configs: Vec<SoftConstraintConfig>,
}

pub struct SchedulingEngine;

impl Default for SchedulingEngine {
    fn default() -> Self {
        Self::new()
    }
}

impl SchedulingEngine {
    pub fn new() -> Self {
        Self
    }

    /// Generates an initial conflict-free candidate timetable deterministically
    /// using default options (all 6 days open, balanced daily spread).
    pub fn generate_initial_candidate(&self, ctx: &SchedulerContext) -> Result<Vec<TimetableEntry>, DomainError> {
        self.generate_initial_candidate_with_options(ctx, &ScheduleOptions::default())
    }

    /// Generates an initial conflict-free candidate timetable respecting closed weekdays
    /// and optional early-week packing (Monday -> Saturday first).
    pub fn generate_initial_candidate_with_options(
        &self,
        ctx: &SchedulerContext,
        opts: &ScheduleOptions,
    ) -> Result<Vec<TimetableEntry>, DomainError> {
        self.generate_candidate_inner(ctx, opts, false).map(|(entries, _)| entries)
    }

    /// Generates a conflict-free timetable placing as many lessons as fit within the
    /// open day/slot grid (3 paras per day first, overflowing to the 4th para when needed).
    /// Lessons that physically cannot fit (e.g. > open_days × slots_per_day or blocked slots)
    /// are returned in the second tuple element instead of aborting with `Unfeasible`.
    pub fn generate_best_effort_candidate_with_options(
        &self,
        ctx: &SchedulerContext,
        opts: &ScheduleOptions,
    ) -> Result<(Vec<TimetableEntry>, Vec<Uuid>), DomainError> {
        self.generate_candidate_inner(ctx, opts, true)
    }

    fn generate_candidate_inner(
        &self,
        ctx: &SchedulerContext,
        opts: &ScheduleOptions,
        allow_partial: bool,
    ) -> Result<(Vec<TimetableEntry>, Vec<Uuid>), DomainError> {
        if ctx.lessons.is_empty() {
            return Ok((Vec::new(), Vec::new()));
        }

        let active_days: Vec<usize> = (0..SCHEDULE_DAYS.len())
            .filter(|&d_idx| !opts.closed_days.contains(&SCHEDULE_DAYS[d_idx]))
            .collect();

        if active_days.is_empty() {
            let first = &ctx.lessons[0];
            return Err(DomainError::Unfeasible {
                reason: "All weekdays are closed. Open at least one day.".to_string(),
                exhausted_domain: true,
                rejected_candidate_count: 0,
                rejections_by_rule: Box::new(HashMap::new()),
                blocking_constraints: vec!["closed_days".to_string()],
                affected_lessons: vec![first.id],
                affected_teachers: first.teacher_ids.clone(),
                affected_groups: vec![first.group_id],
                affected_rooms: vec![],
                suggested_relaxations: vec!["Open at least one weekday.".to_string()],
            });
        }

        // Sort time slots chronologically by slot_number for compact morning placement.
        let mut sorted_slots: Vec<&TimeSlot> = ctx.time_slots.iter().collect();
        sorted_slots.sort_by_key(|s| (s.slot_number, s.id));
        if let Some(max_pairs) = opts.max_auto_pairs_per_day {
            if max_pairs > 0 && sorted_slots.len() > max_pairs {
                sorted_slots.truncate(max_pairs);
            }
        }

        if sorted_slots.is_empty() || ctx.rooms.is_empty() {
            let first = &ctx.lessons[0];
            return Err(DomainError::Unfeasible {
                reason: "No time slots or rooms available for scheduling.".to_string(),
                exhausted_domain: true,
                rejected_candidate_count: 0,
                rejections_by_rule: Box::new(HashMap::new()),
                blocking_constraints: vec![],
                affected_lessons: vec![first.id],
                affected_teachers: first.teacher_ids.clone(),
                affected_groups: vec![first.group_id],
                affected_rooms: vec![],
                suggested_relaxations: vec!["Add at least one time slot and one room.".to_string()],
            });
        }

        // Precompute teacher/group weekly loads and MRV hardness ranking.
        let mut teacher_load: HashMap<Uuid, i32> = HashMap::new();
        let mut group_load: HashMap<Uuid, i32> = HashMap::new();
        let mut teacher_open_slots: HashMap<Uuid, usize> = HashMap::new();
        for l in &ctx.lessons {
            let hrs = l.hours_per_week.max(0);
            *group_load.entry(l.group_id).or_insert(0) += hrs;
            for tid in &l.teacher_ids {
                *teacher_load.entry(*tid).or_insert(0) += hrs;
            }
        }
        // Estimate each teacher's open (day, slot) count so teachers with blocked days are scheduled FIRST.
        let null_val = serde_json::Value::Null;
        let first_room_id = ctx.rooms.first().map(|r| r.id).unwrap_or_else(Uuid::nil);
        for l in &ctx.lessons {
            for &tid in &l.teacher_ids {
                if teacher_open_slots.contains_key(&tid) {
                    continue;
                }
                let mut open_cnt = 0usize;
                for &d_idx in &active_days {
                    for slot in &sorted_slots {
                        let probe = TimetableEntry {
                            id: Uuid::nil(),
                            timetable_id: Uuid::nil(),
                            lesson_id: l.id,
                            room_id: first_room_id,
                            day_of_week: SCHEDULE_DAYS[d_idx],
                            slot_id: slot.id,
                            is_locked: false,
                            created_at: Utc::now(),
                            updated_at: Utc::now(),
                        };
                        let blocked_by_avail = ctx.hard_constraints.iter().any(|rule| {
                            matches!(
                                rule.evaluate(&probe, &[], &null_val),
                                EvaluationResult::HardViolation(c) if c.rule_id == "teacher_availability"
                            )
                        });
                        if !blocked_by_avail {
                            open_cnt += 1;
                        }
                    }
                }
                teacher_open_slots.insert(tid, open_cnt);
            }
        }
        let max_grid = active_days.len() * sorted_slots.len();

        // Expand lessons into unit placements (preserving hours_per_week semantics).
        let mut units: Vec<&Lesson> = Vec::new();
        for l in &ctx.lessons {
            for _ in 0..l.hours_per_week.max(0) {
                units.push(l);
            }
        }
        let total_units = units.len();

        // Pre-rank lessons by MRV hardness (splits, duration, fewest open teacher slots, load).
        let base_key = |l: &Lesson| -> (i32, i32, i32, i32, Uuid) {
            let is_split = if matches!(l.teaching_mode, TeachingMode::SplitTeaching) { 1 } else { 0 };
            let multi_teacher = if l.teacher_ids.len() > 1 { 1 } else { 0 };
            let max_t_pressure = l
                .teacher_ids
                .iter()
                .map(|t| {
                    let load = teacher_load.get(t).copied().unwrap_or(0);
                    let blocked = max_grid.saturating_sub(teacher_open_slots.get(t).copied().unwrap_or(max_grid)) as i32;
                    load + blocked * 2
                })
                .max()
                .unwrap_or(0);
            let g_load = group_load.get(&l.group_id).copied().unwrap_or(0);
            // Larger values placed FIRST (descending).
            (is_split * 2 + multi_teacher, l.duration_slots, max_t_pressure, g_load, l.id)
        };

        // Smart 1..3-para pass: if every group fits within open_days × 3 and caller didn't
        // already cap `max_auto_pairs_per_day`, try strictly using slots 1..3 first (including
        // safe 1-swap repair!) so 4-para stays empty and no [0, 1, 3] holes appear whenever a
        // conflict-free, gap-free, duplicate-free 3-para solution exists.
        let has_multi_slot_lessons = ctx.lessons.iter().any(|l| l.duration_slots > 1);
        if !has_multi_slot_lessons && opts.max_auto_pairs_per_day.is_none() && sorted_slots.len() >= 4 {
            let max_g_load = group_load.values().copied().max().unwrap_or(0) as usize;
            if max_g_load <= active_days.len() * 3 {
                let mut three_para_opts = opts.clone();
                three_para_opts.max_auto_pairs_per_day = Some(3);
                if let Ok((entries, unplaced)) = self.generate_candidate_inner(ctx, &three_para_opts, true) {
                    if unplaced.is_empty()
                        && Self::count_total_group_gaps(&entries, &ctx.lessons, &sorted_slots) == 0
                        && Self::count_same_day_duplicates(&entries, &ctx.lessons) == 0
                    {
                        return Ok((entries, unplaced));
                    }
                }
            }
        }

        // Track per-(group, subject) occurrence index so balanced round-robin attempts place
        // the 1st hour of every subject across all groups before placing the 2nd hour.
        let mut unit_copy_idx: Vec<usize> = Vec::with_capacity(units.len());
        let mut gs_seen: HashMap<(Uuid, Uuid), usize> = HashMap::new();
        for l in &units {
            let c = gs_seen.entry((l.group_id, l.subject_id)).or_insert(0);
            unit_copy_idx.push(*c);
            *c += 1;
        }

        let mut best_error: Option<(usize, DomainError)> = None;
        let mut best_complete: Option<((usize, usize, usize), Vec<TimetableEntry>)> = None;
        // (distinct (group, subject) pairs covered, total entries placed, negated same-day duplicates)
        let mut best_partial: Option<((usize, usize, isize), Vec<TimetableEntry>, Vec<Uuid>)> = None;
        let stagger_slots_for_full_three = opts.max_auto_pairs_per_day == Some(3) && sorted_slots.len() == 3;
        let max_g_load_val = group_load.values().copied().max().unwrap_or(0) as usize;
        let all_three_full = stagger_slots_for_full_three && max_g_load_val == active_days.len() * 3;
        let attempts = if has_multi_slot_lessons {
            12
        } else if all_three_full {
            96
        } else {
            MAX_ATTEMPTS
        };

        for attempt in 0..attempts {
            let mut order: Vec<(usize, &Lesson)> = units.iter().copied().enumerate().collect();
            if attempt == 0 {
                // Coverage-first MRV: every assigned (group, subject) gets its 1st para FIRST
                // (unit_copy_idx == 0) before any subject receives a 2nd or 3rd para!
                order.sort_by(|(ia, a), (ib, b)| {
                    let ka = base_key(a);
                    let kb = base_key(b);
                    unit_copy_idx[*ia]
                        .cmp(&unit_copy_idx[*ib])
                        .then_with(|| kb.0.cmp(&ka.0))
                        .then_with(|| kb.1.cmp(&ka.1))
                        .then_with(|| kb.2.cmp(&ka.2))
                        .then_with(|| kb.3.cmp(&ka.3))
                        .then_with(|| ka.4.cmp(&kb.4))
                });
            } else if attempt == 1 {
                // Round-robin by occurrence copy, then primary teacher, then group — prevents
                // late same-teacher/same-group jams in tight 3-para schedules.
                order.sort_by_key(|&(idx, l)| {
                    (
                        unit_copy_idx[idx],
                        l.teacher_ids.first().copied().unwrap_or_else(Uuid::nil),
                        l.group_id,
                        l.id,
                    )
                });
            } else {
                let mut rng = ChaCha8Rng::seed_from_u64(0xEDF0_1045_u64.wrapping_add(attempt as u64 * 9973));
                let noise: HashMap<usize, i32> = order
                    .iter()
                    .map(|(i, _)| (*i, rng.gen_range(0..1000)))
                    .collect();
                order.sort_by(|(ia, a), (ib, b)| {
                    let ka = base_key(a);
                    let kb = base_key(b);
                    let bucket_a = ka.2 + ka.3 + ka.0 * 4;
                    let bucket_b = kb.2 + kb.3 + kb.0 * 4;
                    if attempt < MAX_ATTEMPTS / 2 {
                        // Preserve coverage-first tiering while shuffling within constrained bands.
                        unit_copy_idx[*ia]
                            .cmp(&unit_copy_idx[*ib])
                            .then_with(|| (bucket_b / 4).cmp(&(bucket_a / 4)))
                            .then_with(|| noise[ib].cmp(&noise[ia]))
                    } else {
                        // Full deterministic random restart for stubborn tight instances.
                        noise[ib].cmp(&noise[ia])
                    }
                });
            }

            let day_rotation = if opts.prefer_early_days && attempt < 8 {
                0
            } else {
                attempt % active_days.len()
            };

            match self.try_build_schedule(
                ctx,
                &order,
                &sorted_slots,
                &active_days,
                opts.prefer_early_days,
                day_rotation,
                all_three_full && attempt >= 4,
                total_units,
                allow_partial,
                &opts.group_slot_times,
            ) {
                Ok((entries, unplaced)) => {
                    if unplaced.is_empty() {
                        let gap_score = Self::count_total_group_gaps(&entries, &ctx.lessons, &sorted_slots);
                        let over_three = Self::count_over_three_and_late(&entries, &ctx.lessons, &sorted_slots);
                        let dup_score = Self::count_same_day_duplicates(&entries, &ctx.lessons);
                        let quality_key = (over_three, gap_score, dup_score);
                        if quality_key == (0, 0, 0) {
                            return Ok((entries, unplaced));
                        }
                        let replace = match &best_complete {
                            None => true,
                            Some((best_key, _)) => quality_key < *best_key,
                        };
                        if replace {
                            best_complete = Some((quality_key, entries));
                        }
                    } else {
                        let cov = Self::count_distinct_group_subjects(&entries, &ctx.lessons);
                        let dups = Self::count_same_day_duplicates(&entries, &ctx.lessons) as isize;
                        let key = (cov, entries.len(), -dups);
                        let replace = match &best_partial {
                            None => true,
                            Some((best_key, _, _)) => key > *best_key,
                        };
                        if replace {
                            best_partial = Some((key, entries, unplaced));
                        }
                    }
                }
                Err((placed_count, err)) => {
                    let replace = match &best_error {
                        None => true,
                        Some((best_placed, _)) => placed_count > *best_placed,
                    };
                    if replace {
                        best_error = Some((placed_count, err));
                    }
                }
            }
        }

        if let Some((_, entries)) = best_complete {
            return Ok((entries, Vec::new()));
        }

        if let Some((_, entries, unplaced)) = best_partial {
            if !entries.is_empty() {
                return Ok((entries, unplaced));
            }
        }

        Err(best_error.expect("at least one attempt ran").1)
    }

    #[allow(clippy::too_many_arguments)]
    fn try_build_schedule(
        &self,
        ctx: &SchedulerContext,
        order: &[(usize, &Lesson)],
        sorted_slots: &[&TimeSlot],
        active_days: &[usize],
        prefer_early_days: bool,
        day_rotation: usize,
        stagger_slots: bool,
        total_units: usize,
        allow_partial: bool,
        group_slot_times: &HashMap<Uuid, Vec<(i32, i32)>>,
    ) -> Result<(Vec<TimetableEntry>, Vec<Uuid>), (usize, DomainError)> {
        let mut timetable: Vec<TimetableEntry> = Vec::with_capacity(total_units);
        let mut unplaced_lesson_ids: Vec<Uuid> = Vec::new();
        let use_time_intervals = !group_slot_times.is_empty();

        // Lightweight occupancy & balance trackers (used for soft-cost ranking and hint ordering).
        let mut group_day_mask: HashMap<Uuid, [u64; 6]> = HashMap::new();
        let mut group_day_count: HashMap<Uuid, [usize; 6]> = HashMap::new();
        let mut teacher_day_mask: HashMap<Uuid, [u64; 6]> = HashMap::new();
        let mut teacher_day_intervals: HashMap<Uuid, [Vec<(i32, i32)>; 6]> = HashMap::new();
        let mut teacher_day_count: HashMap<Uuid, [usize; 6]> = HashMap::new();
        let mut group_subject_day_count: HashMap<(Uuid, Uuid), [usize; 6]> = HashMap::new();
        let mut split_subject_slot_count: HashMap<(Uuid, Uuid), HashMap<(usize, i32), usize>> = HashMap::new();
        let mut room_busy_mask: HashMap<Uuid, [u64; 6]> = HashMap::new();
        let mut room_usage: HashMap<Uuid, usize> = HashMap::new();

        // Pre-sort room indices once by (capacity asc, id) so smaller fitting rooms are preferred.
        let mut base_room_order: Vec<usize> = (0..ctx.rooms.len()).collect();
        base_room_order.sort_by_key(|&i| (ctx.rooms[i].capacity, ctx.rooms[i].id));
        let base_slot = sorted_slots.first().map(|s| s.slot_number).unwrap_or(0);

        let mut candidates: Vec<(f64, usize, usize)> = Vec::with_capacity(SCHEDULE_DAYS.len() * sorted_slots.len());
        let mut room_order: Vec<usize> = Vec::with_capacity(ctx.rooms.len());

        let now = Utc::now();

        for (step_idx, (_, lesson)) in order.iter().enumerate() {
            let is_split = matches!(lesson.teaching_mode, TeachingMode::SplitTeaching);
            let g_masks = group_day_mask.get(&lesson.group_id).copied().unwrap_or([0u64; 6]);
            let g_counts = group_day_count.get(&lesson.group_id).copied().unwrap_or([0usize; 6]);
            let gs_counts = group_subject_day_count
                .get(&(lesson.group_id, lesson.subject_id))
                .copied()
                .unwrap_or([0usize; 6]);
            let split_slots = if is_split {
                split_subject_slot_count.get(&(lesson.group_id, lesson.subject_id))
            } else {
                None
            };

            // Give each distinct group a slight day-order stagger on ties so parallel
            // schedules don't pile every group onto Monday morning identically.
            let group_rot = (lesson.group_id.as_bytes()[0] as usize + day_rotation) % SCHEDULE_DAYS.len();

            candidates.clear();
            for &d_idx in active_days {
                let g_mask = g_masks[d_idx];
                let g_cnt = g_counts[d_idx];
                let same_subj_cnt = gs_counts[d_idx];
                let cur_g_gaps = morning_and_internal_gaps(g_mask);

                for (s_pos, slot) in sorted_slots.iter().enumerate() {
                    let rel_slot = (slot.slot_number - base_slot).max(0);
                    let s_bit = slot_bit(rel_slot);

                    // Compute occupancy hint (NEVER skips a slot permanently — only pushes behind free slots).
                    let cand_iv = if use_time_intervals {
                        resolve_group_interval_minutes(
                            lesson.group_id,
                            slot.slot_number,
                            lesson.duration_slots,
                            group_slot_times,
                        )
                    } else {
                        None
                    };
                    let teacher_busy = lesson.teacher_ids.iter().any(|tid| {
                        if let Some(iv) = cand_iv {
                            teacher_day_intervals
                                .get(tid)
                                .map(|days| days[d_idx].iter().any(|&ex| intervals_overlap(iv, ex)))
                                .unwrap_or(false)
                        } else {
                            teacher_day_mask.get(tid).map(|m| (m[d_idx] & s_bit) != 0).unwrap_or(false)
                        }
                    });

                    let is_split_partner_slot = split_slots
                        .and_then(|m| m.get(&(d_idx, rel_slot)))
                        .copied()
                        .unwrap_or(0)
                        > 0;

                    let group_busy = !is_split_partner_slot && (g_mask & s_bit) != 0;

                    let all_rooms_busy = s_bit != 0
                        && ctx.rooms.iter().all(|r| {
                            r.id != Uuid::nil()
                                && room_busy_mask.get(&r.id).map(|m| (m[d_idx] & s_bit) != 0).unwrap_or(false)
                        });

                    let mut cost = 0.0_f64;

                    if teacher_busy || group_busy || all_rooms_busy {
                        cost += 1_000_000.0;
                    }

                    // Co-schedule split halves of the exact same (group, subject) together.
                    if is_split_partner_slot && !teacher_busy && !all_rooms_busy {
                        cost -= 500.0;
                    } else {
                        // Strongly spread repeated hours of the same subject across different days.
                        cost += (same_subj_cnt as f64) * 1200.0;

                        // Core policy: fill ALL open days with up to 3 paras FIRST (e.g. 18p -> 3-3-3-3-3-3).
                        // Only spill into a 4th+ para once every open day already has 3 paras!
                        let any_day_under_3 = active_days.iter().any(|&ad| g_counts[ad] < 3);
                        if g_cnt >= 3 && any_day_under_3 {
                            cost += 450.0;
                        }
                        // Balance daily hours evenly so days reach 1 -> 2 -> 3 paras together.
                        cost += (g_cnt as f64) * 35.0;
                        // Prefer slots 1..3 (rel_slot 0..2) strongly over 4th+ para while filling the 3-para base across days.
                        if rel_slot >= 3 && any_day_under_3 {
                            cost += 350.0;
                        }
                        // Mild tie-breaker favoring earlier days only when daily loads are equal.
                        if prefer_early_days {
                            cost += (d_idx as f64) * 3.0;
                        }

                        // Penalize BOTH leading morning holes (empty 1-para) AND internal gaps (fortochka).
                        let new_g_gaps = morning_and_internal_gaps(g_mask | s_bit);
                        if new_g_gaps > cur_g_gaps {
                            cost += ((new_g_gaps - cur_g_gaps) as f64) * 95.0;
                        }
                    }

                    // Penalize teacher gaps and balance teacher daily load.
                    let mut t_gap_inc = 0usize;
                    let mut t_day_load = 0usize;
                    for tid in &lesson.teacher_ids {
                        if let Some(iv) = cand_iv {
                            if let Some(days) = teacher_day_intervals.get(tid) {
                                let mut cur_vec = days[d_idx].clone();
                                let cur_t_gaps = count_time_gaps(&mut cur_vec, MAX_BREAK_MINUTES_BEFORE_GAP);
                                cur_vec.push(iv);
                                let new_t_gaps = count_time_gaps(&mut cur_vec, MAX_BREAK_MINUTES_BEFORE_GAP);
                                if new_t_gaps > cur_t_gaps {
                                    t_gap_inc += new_t_gaps - cur_t_gaps;
                                }
                            }
                        } else {
                            let t_mask = teacher_day_mask.get(tid).map(|m| m[d_idx]).unwrap_or(0);
                            let new_t_gaps = mask_gaps(t_mask | s_bit);
                            let cur_t_gaps = mask_gaps(t_mask);
                            if new_t_gaps > cur_t_gaps {
                                t_gap_inc += new_t_gaps - cur_t_gaps;
                            }
                        }
                        t_day_load += teacher_day_count.get(tid).map(|c| c[d_idx]).unwrap_or(0);
                    }
                    cost += (t_gap_inc as f64) * 14.0;
                    cost += (t_day_load as f64) * if stagger_slots { 18.0 } else { 6.0 };

                    // Compact morning placement: prefer 1-para, 2-para, 3-para... over late pairs.
                    // When all 3 slots per day are guaranteed to be filled (`stagger_slots`), stagger
                    // initial slot order across groups/days to avoid slot-0 pileup deadlocks; final
                    // gap compaction still guarantees [0, 1, 2] with zero empty slots.
                    if stagger_slots {
                        let s_rot = (s_pos + group_rot + d_idx) % sorted_slots.len();
                        cost += (s_rot as f64) * 0.5;
                    } else {
                        cost += (rel_slot as f64) * 4.0 + (s_pos as f64) * 0.1;
                    }

                    // Deterministic tie-breaker across days (disabled when preferring earliest days).
                    if !prefer_early_days {
                        cost += (((d_idx + group_rot) % SCHEDULE_DAYS.len()) as f64) * 0.05;
                    }

                    candidates.push((cost, d_idx, s_pos));
                }
            }

            candidates.sort_by(|a, b| a.0.total_cmp(&b.0));

            let mut placed_entry: Option<TimetableEntry> = None;
            let mut blocking_contexts: Vec<ConflictContext> = Vec::new();
            let mut rejected_candidate_count = 0usize;
            let mut rejections_by_rule: HashMap<String, usize> = HashMap::new();

            'search: for &(_, d_idx, s_pos) in &candidates {
                let day = SCHEDULE_DAYS[d_idx];
                let slot = sorted_slots[s_pos];
                let s_bit = slot_bit((slot.slot_number - base_slot).max(0));

                // Sort rooms for this slot: preferred room first, then free rooms before busy rooms,
                // then least-used rooms (balanced room usage), then smallest capacity.
                room_order.clear();
                room_order.extend_from_slice(&base_room_order);
                room_order.sort_by_key(|&ri| {
                    let room = &ctx.rooms[ri];
                    let is_pref = if lesson.preferred_room_id == Some(room.id) { 0u8 } else { 1u8 };
                    let is_busy = if room.id != Uuid::nil()
                        && s_bit != 0
                        && room_busy_mask.get(&room.id).map(|m| (m[d_idx] & s_bit) != 0).unwrap_or(false)
                    {
                        1u8
                    } else {
                        0u8
                    };
                    let usage = room_usage.get(&room.id).copied().unwrap_or(0);
                    (is_pref, is_busy, usage, room.capacity)
                });

                for &ri in &room_order {
                    let room = &ctx.rooms[ri];
                    let entry = TimetableEntry {
                        id: Uuid::new_v4(),
                        timetable_id: Uuid::nil(),
                        lesson_id: lesson.id,
                        room_id: room.id,
                        day_of_week: day,
                        slot_id: slot.id,
                        is_locked: false,
                        created_at: now,
                        updated_at: now,
                    };

                    let mut valid = true;
                    for rule in &ctx.hard_constraints {
                        if let EvaluationResult::HardViolation(context) =
                            rule.evaluate(&entry, &timetable, &serde_json::Value::Null)
                        {
                            valid = false;
                            rejected_candidate_count += 1;
                            *rejections_by_rule.entry(context.rule_id.clone()).or_insert(0) += 1;
                            if !blocking_contexts.iter().any(|c| c.rule_id == context.rule_id) {
                                blocking_contexts.push(context);
                            }
                            break;
                        }
                    }

                    if valid {
                        placed_entry = Some(entry);
                        break 'search;
                    }
                }
            }

            if let Some(entry) = placed_entry {
                let d_idx = day_to_idx(entry.day_of_week);
                let slot_num = sorted_slots
                    .iter()
                    .find(|s| s.id == entry.slot_id)
                    .map(|s| (s.slot_number - base_slot).max(0))
                    .unwrap_or(0);
                let s_bit = slot_bit(slot_num);

                let g_mask = group_day_mask.entry(lesson.group_id).or_insert([0u64; 6]);
                let was_group_slot_filled = (g_mask[d_idx] & s_bit) != 0;
                g_mask[d_idx] |= s_bit;

                if !was_group_slot_filled {
                    group_day_count.entry(lesson.group_id).or_insert([0usize; 6])[d_idx] += 1;
                    group_subject_day_count
                        .entry((lesson.group_id, lesson.subject_id))
                        .or_insert([0usize; 6])[d_idx] += 1;
                }

                if is_split {
                    let map = split_subject_slot_count
                        .entry((lesson.group_id, lesson.subject_id))
                        .or_default();
                    *map.entry((d_idx, slot_num)).or_insert(0) += 1;
                }

                let placed_iv = if use_time_intervals {
                    sorted_slots
                        .iter()
                        .find(|s| s.id == entry.slot_id)
                        .and_then(|s| {
                            resolve_group_interval_minutes(
                                lesson.group_id,
                                s.slot_number,
                                lesson.duration_slots,
                                group_slot_times,
                            )
                        })
                } else {
                    None
                };
                for tid in &lesson.teacher_ids {
                    teacher_day_mask.entry(*tid).or_insert([0u64; 6])[d_idx] |= s_bit;
                    if let Some(iv) = placed_iv {
                        teacher_day_intervals
                            .entry(*tid)
                            .or_insert_with(|| [vec![], vec![], vec![], vec![], vec![], vec![]])[d_idx]
                            .push(iv);
                    }
                    teacher_day_count.entry(*tid).or_insert([0usize; 6])[d_idx] += 1;
                }

                if entry.room_id != Uuid::nil() {
                    room_busy_mask.entry(entry.room_id).or_insert([0u64; 6])[d_idx] |= s_bit;
                    *room_usage.entry(entry.room_id).or_insert(0) += 1;
                }

                timetable.push(entry);
            } else if allow_partial {
                unplaced_lesson_ids.push(lesson.id);
            } else {
                let reasons: Vec<String> = blocking_contexts
                    .iter()
                    .filter_map(|c| c.rejection_reason.clone())
                    .collect();
                let rules: Vec<String> = blocking_contexts.iter().map(|c| c.rule_id.clone()).collect();

                return Err((
                    step_idx,
                    DomainError::Unfeasible {
                        reason: format!(
                            "Exhausted domain for lesson {}. No valid placement found. Core blockers: {:?}",
                            lesson.id, reasons
                        ),
                        exhausted_domain: true,
                        rejected_candidate_count,
                        rejections_by_rule: Box::new(rejections_by_rule),
                        blocking_constraints: rules,
                        affected_lessons: vec![lesson.id],
                        affected_teachers: lesson.teacher_ids.clone(),
                        affected_groups: vec![lesson.group_id],
                        affected_rooms: vec![],
                        suggested_relaxations: vec![
                            "Try removing hard constraints, relaxing availability, or adding resources.".to_string(),
                        ],
                    },
                ));
            }
        }

        // Post-construction passes:
        // 1) If any lessons remained unplaced, run smart 1-swap repair to relocate single blockers.
        // 2) Guarantee every assigned (group, subject) appears at least once by reducing multi-para subjects if needed.
        // 3) Rebalance any 4th+ lesson from overloaded days onto open days with < 3 lessons.
        // 4) Eliminate internal group gaps (e.g. [0, 1, 3] -> [0, 1, 2]) and same-day duplicates strictly preserving hard constraints.
        if !unplaced_lesson_ids.is_empty() {
            Self::repair_unplaced_via_swap(ctx, &mut timetable, &mut unplaced_lesson_ids, sorted_slots, active_days, group_slot_times);
            if !unplaced_lesson_ids.is_empty() {
                Self::ensure_all_subjects_represented(ctx, &mut timetable, &mut unplaced_lesson_ids, sorted_slots);
            }
        }
        Self::rebalance_to_three_pairs(ctx, &mut timetable, sorted_slots, active_days);
        Self::compact_group_gaps(ctx, &mut timetable, sorted_slots, active_days, prefer_early_days);
        if Self::count_same_day_duplicates(&timetable, &ctx.lessons) > 0 {
            Self::repair_same_day_duplicates(ctx, &mut timetable, sorted_slots);
        }

        Ok((timetable, unplaced_lesson_ids))
    }

    fn count_distinct_group_subjects(entries: &[TimetableEntry], lessons: &[Lesson]) -> usize {
        let lesson_map: HashMap<Uuid, &Lesson> = lessons.iter().map(|l| (l.id, l)).collect();
        let mut seen: std::collections::HashSet<(Uuid, Uuid)> = std::collections::HashSet::new();
        for e in entries {
            if let Some(l) = lesson_map.get(&e.lesson_id) {
                seen.insert((l.group_id, l.subject_id));
            }
        }
        seen.len()
    }

    /// Ensures every assigned (group, subject) has at least 1 para in the timetable.
    /// If a subject is missing (0 placed paras), smartly reduces a multi-para (>= 2) subject
    /// in the same group (preferring same-day duplicates, highest weekly count, and latest slot),
    /// using either direct replacement or a 2-step same-group swap.
    fn ensure_all_subjects_represented(
        ctx: &SchedulerContext,
        timetable: &mut Vec<TimetableEntry>,
        unplaced_lesson_ids: &mut Vec<Uuid>,
        sorted_slots: &[&TimeSlot],
    ) {
        if unplaced_lesson_ids.is_empty() || ctx.rooms.is_empty() {
            return;
        }
        let lesson_map: HashMap<Uuid, &Lesson> = ctx.lessons.iter().map(|l| (l.id, l)).collect();
        let slot_num_by_id: HashMap<Uuid, i32> = sorted_slots.iter().map(|s| (s.id, s.slot_number)).collect();
        let now = Utc::now();

        let mut gs_count: HashMap<(Uuid, Uuid), usize> = HashMap::new();
        let mut gsd_count: HashMap<(Uuid, Uuid, DayOfWeek), usize> = HashMap::new();
        for e in timetable.iter() {
            if let Some(&l) = lesson_map.get(&e.lesson_id) {
                *gs_count.entry((l.group_id, l.subject_id)).or_insert(0) += 1;
                *gsd_count.entry((l.group_id, l.subject_id, e.day_of_week)).or_insert(0) += 1;
            }
        }

        // Process missing lessons whose (group_id, subject_id) currently has 0 placed entries.
        let mut idx = 0usize;
        while idx < unplaced_lesson_ids.len() {
            let lid = unplaced_lesson_ids[idx];
            let Some(&missing_lesson) = lesson_map.get(&lid) else {
                idx += 1;
                continue;
            };
            let missing_key = (missing_lesson.group_id, missing_lesson.subject_id);
            if gs_count.get(&missing_key).copied().unwrap_or(0) > 0 {
                idx += 1;
                continue;
            }

            let mut rooms_sorted: Vec<&Room> = ctx.rooms.iter().collect();
            rooms_sorted.sort_by_key(|r| {
                (if missing_lesson.preferred_room_id == Some(r.id) { 0u8 } else { 1u8 }, r.capacity)
            });

            // Collect eligible donors by entry UUID (safe across swap_remove/push!):
            // same group, non-split, subject appears >= 2 times in group.
            let mut donors: Vec<(u8, usize, i32, Uuid)> = Vec::new();
            for e in timetable.iter() {
                let Some(&dl) = lesson_map.get(&e.lesson_id) else {
                    continue;
                };
                if dl.group_id != missing_lesson.group_id || matches!(dl.teaching_mode, TeachingMode::SplitTeaching) {
                    continue;
                }
                let cnt = gs_count.get(&(dl.group_id, dl.subject_id)).copied().unwrap_or(0);
                if cnt < 2 {
                    continue;
                }
                let same_day = gsd_count.get(&(dl.group_id, dl.subject_id, e.day_of_week)).copied().unwrap_or(0);
                let is_dup: u8 = if same_day >= 2 { 1 } else { 0 };
                let s_num = slot_num_by_id.get(&e.slot_id).copied().unwrap_or(0);
                donors.push((is_dup, cnt, s_num, e.id));
            }
            // Prefer: 1) same-day duplicate, 2) highest count in group, 3) latest slot.
            donors.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| b.1.cmp(&a.1)).then_with(|| b.2.cmp(&a.2)));

            let mut replaced = false;

            // Pass A: direct replacement into a donor's slot.
            for &(_, _, _, d_id) in &donors {
                let Some(d_idx) = timetable.iter().position(|e| e.id == d_id) else {
                    continue;
                };
                let removed = timetable.swap_remove(d_idx);
                let mut placed_entry: Option<TimetableEntry> = None;
                for room in &rooms_sorted {
                    let cand = TimetableEntry {
                        id: Uuid::new_v4(),
                        timetable_id: Uuid::nil(),
                        lesson_id: missing_lesson.id,
                        room_id: room.id,
                        day_of_week: removed.day_of_week,
                        slot_id: removed.slot_id,
                        is_locked: false,
                        created_at: now,
                        updated_at: now,
                    };
                    if Self::is_valid_entry(ctx, &cand, timetable) {
                        placed_entry = Some(cand);
                        break;
                    }
                }
                if let Some(new_e) = placed_entry {
                    if let Some(&rl) = lesson_map.get(&removed.lesson_id) {
                        *gs_count.entry((rl.group_id, rl.subject_id)).or_insert(1) -= 1;
                        if let Some(dc) = gsd_count.get_mut(&(rl.group_id, rl.subject_id, removed.day_of_week)) {
                            *dc = dc.saturating_sub(1);
                        }
                    }
                    *gs_count.entry(missing_key).or_insert(0) += 1;
                    *gsd_count.entry((missing_key.0, missing_key.1, new_e.day_of_week)).or_insert(0) += 1;
                    timetable.push(new_e);
                    unplaced_lesson_ids[idx] = removed.lesson_id;
                    replaced = true;
                    break;
                } else {
                    timetable.push(removed);
                }
            }

            // Pass B: 2-step same-group swap — put missing_lesson into ANY non-split slot `m_id`
            // of the same group, and move that displaced entry `M` into a redundant donor `d_id` (>= 2 paras).
            if !replaced && !donors.is_empty() {
                let same_group_ids: Vec<Uuid> = timetable
                    .iter()
                    .filter_map(|e| {
                        let l = lesson_map.get(&e.lesson_id)?;
                        if l.group_id == missing_lesson.group_id && !matches!(l.teaching_mode, TeachingMode::SplitTeaching) {
                            Some(e.id)
                        } else {
                            None
                        }
                    })
                    .collect();

                'two_step: for mid_id in same_group_ids {
                    let Some(m_idx) = timetable.iter().position(|e| e.id == mid_id) else {
                        continue;
                    };
                    let mid_entry = timetable.swap_remove(m_idx);
                    let Some(&mid_lesson) = lesson_map.get(&mid_entry.lesson_id) else {
                        timetable.push(mid_entry);
                        continue;
                    };
                    // If mid_entry itself is a donor (>= 2), Pass A already tried it.
                    if gs_count.get(&(mid_lesson.group_id, mid_lesson.subject_id)).copied().unwrap_or(0) >= 2 {
                        timetable.push(mid_entry);
                        continue;
                    }
                    let mut placed_missing: Option<TimetableEntry> = None;
                    for room in &rooms_sorted {
                        let cand = TimetableEntry {
                            id: Uuid::new_v4(),
                            timetable_id: Uuid::nil(),
                            lesson_id: missing_lesson.id,
                            room_id: room.id,
                            day_of_week: mid_entry.day_of_week,
                            slot_id: mid_entry.slot_id,
                            is_locked: false,
                            created_at: now,
                            updated_at: now,
                        };
                        if Self::is_valid_entry(ctx, &cand, timetable) {
                            placed_missing = Some(cand);
                            break;
                        }
                    }
                    let Some(new_missing) = placed_missing else {
                        timetable.push(mid_entry);
                        continue;
                    };
                    timetable.push(new_missing);

                    // Now try placing `mid_entry` into any eligible donor slot (>= 2 paras in group).
                    let mut mid_rooms: Vec<&Room> = ctx.rooms.iter().collect();
                    mid_rooms.sort_by_key(|r| {
                        (if mid_lesson.preferred_room_id == Some(r.id) { 0u8 } else { 1u8 }, r.capacity)
                    });
                    let mut donor_snapshot: Vec<(u8, usize, i32, Uuid)> = timetable
                        .iter()
                        .filter_map(|e| {
                            if e.id == mid_id || e.id == timetable.last()?.id {
                                return None;
                            }
                            let dl = lesson_map.get(&e.lesson_id)?;
                            if dl.group_id != missing_lesson.group_id || matches!(dl.teaching_mode, TeachingMode::SplitTeaching) {
                                return None;
                            }
                            let cnt = gs_count.get(&(dl.group_id, dl.subject_id)).copied().unwrap_or(0);
                            if cnt < 2 {
                                return None;
                            }
                            let same_day = gsd_count.get(&(dl.group_id, dl.subject_id, e.day_of_week)).copied().unwrap_or(0);
                            let is_dup: u8 = if same_day >= 2 { 1 } else { 0 };
                            let s_num = slot_num_by_id.get(&e.slot_id).copied().unwrap_or(0);
                            Some((is_dup, cnt, s_num, e.id))
                        })
                        .collect();
                    donor_snapshot.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| b.1.cmp(&a.1)).then_with(|| b.2.cmp(&a.2)));

                    for &(_, _, _, d_id) in &donor_snapshot {
                        let Some(d_pos) = timetable.iter().position(|e| e.id == d_id) else {
                            continue;
                        };
                        let removed_d = timetable.swap_remove(d_pos);
                        let mut relocated_mid: Option<TimetableEntry> = None;
                        for r2 in &mid_rooms {
                            let cand_m = TimetableEntry {
                                id: mid_entry.id,
                                timetable_id: mid_entry.timetable_id,
                                lesson_id: mid_entry.lesson_id,
                                room_id: r2.id,
                                day_of_week: removed_d.day_of_week,
                                slot_id: removed_d.slot_id,
                                is_locked: mid_entry.is_locked,
                                created_at: mid_entry.created_at,
                                updated_at: now,
                            };
                            if Self::is_valid_entry(ctx, &cand_m, timetable) {
                                relocated_mid = Some(cand_m);
                                break;
                            }
                        }
                        if let Some(new_mid) = relocated_mid {
                            if let Some(&rl) = lesson_map.get(&removed_d.lesson_id) {
                                *gs_count.entry((rl.group_id, rl.subject_id)).or_insert(1) -= 1;
                                if let Some(dc) = gsd_count.get_mut(&(rl.group_id, rl.subject_id, removed_d.day_of_week)) {
                                    *dc = dc.saturating_sub(1);
                                }
                            }
                            if let Some(dc_old) = gsd_count.get_mut(&(mid_lesson.group_id, mid_lesson.subject_id, mid_entry.day_of_week)) {
                                *dc_old = dc_old.saturating_sub(1);
                            }
                            *gsd_count.entry((mid_lesson.group_id, mid_lesson.subject_id, new_mid.day_of_week)).or_insert(0) += 1;
                            *gs_count.entry(missing_key).or_insert(0) += 1;
                            *gsd_count.entry((missing_key.0, missing_key.1, mid_entry.day_of_week)).or_insert(0) += 1;
                            timetable.push(new_mid);
                            unplaced_lesson_ids[idx] = removed_d.lesson_id;
                            replaced = true;
                            break 'two_step;
                        } else {
                            timetable.push(removed_d);
                        }
                    }

                    // Rollback tentative missing_lesson placement.
                    if let Some(pos) = timetable.iter().position(|e| e.lesson_id == missing_lesson.id && e.day_of_week == mid_entry.day_of_week && e.slot_id == mid_entry.slot_id) {
                        timetable.swap_remove(pos);
                    }
                    timetable.push(mid_entry);
                }
            }

            let _ = replaced;
            idx += 1;
        }
    }

    fn is_valid_entry(
        ctx: &SchedulerContext,
        entry: &TimetableEntry,
        timetable: &[TimetableEntry],
    ) -> bool {
        let null_val = serde_json::Value::Null;
        ctx.hard_constraints.iter().all(|rule| {
            matches!(rule.evaluate(entry, timetable, &null_val), EvaluationResult::Valid)
        })
    }

    /// Tries to place unplaced lessons either directly (if a freed slot exists) or via a
    /// safe 1-lesson relocation swap that strictly preserves all hard constraints.
    fn repair_unplaced_via_swap(
        ctx: &SchedulerContext,
        timetable: &mut Vec<TimetableEntry>,
        unplaced_lesson_ids: &mut Vec<Uuid>,
        sorted_slots: &[&TimeSlot],
        active_days: &[usize],
        group_slot_times: &HashMap<Uuid, Vec<(i32, i32)>>,
    ) {
        if unplaced_lesson_ids.is_empty() || sorted_slots.is_empty() || ctx.rooms.is_empty() {
            return;
        }
        let lesson_map: HashMap<Uuid, &Lesson> = ctx.lessons.iter().map(|l| (l.id, l)).collect();
        let slot_by_id: HashMap<Uuid, &TimeSlot> = sorted_slots.iter().map(|&s| (s.id, s)).collect();
        let now = Utc::now();

        for _pass in 0..3 {
            if unplaced_lesson_ids.is_empty() {
                break;
            }
            let current_ids = std::mem::take(unplaced_lesson_ids);
            let mut still_unplaced: Vec<Uuid> = Vec::new();
            let mut placed_any = false;

            for lid in current_ids {
                let Some(&lesson) = lesson_map.get(&lid) else {
                    still_unplaced.push(lid);
                    continue;
                };

                // Build room order preferring lesson.preferred_room_id.
                let mut rooms_sorted: Vec<&Room> = ctx.rooms.iter().collect();
                rooms_sorted.sort_by_key(|r| {
                    (if lesson.preferred_room_id == Some(r.id) { 0u8 } else { 1u8 }, r.capacity)
                });

                // Step 1: Direct retry in case an earlier swap opened a slot (avoid same-day duplicates first).
                let mut placed = false;
                'direct_outer: for avoid_dup in [true, false] {
                    for &d_idx in active_days {
                        let day = SCHEDULE_DAYS[d_idx];
                        if avoid_dup && !matches!(lesson.teaching_mode, TeachingMode::SplitTeaching) {
                            let has_same_subj = timetable.iter().any(|e| {
                                e.day_of_week == day
                                    && lesson_map
                                        .get(&e.lesson_id)
                                        .map(|ol| ol.group_id == lesson.group_id && ol.subject_id == lesson.subject_id)
                                        .unwrap_or(false)
                            });
                            if has_same_subj {
                                continue;
                            }
                        }
                        for slot in sorted_slots {
                            for room in &rooms_sorted {
                                let cand = TimetableEntry {
                                    id: Uuid::new_v4(),
                                    timetable_id: Uuid::nil(),
                                    lesson_id: lesson.id,
                                    room_id: room.id,
                                    day_of_week: day,
                                    slot_id: slot.id,
                                    is_locked: false,
                                    created_at: now,
                                    updated_at: now,
                                };
                                if Self::is_valid_entry(ctx, &cand, timetable) {
                                    timetable.push(cand);
                                    placed = true;
                                    placed_any = true;
                                    break 'direct_outer;
                                }
                            }
                        }
                    }
                }
                if placed {
                    continue;
                }

                // Step 2: Safe 1-lesson swap — find a slot where a single non-split entry blocks `lesson`,
                // temporarily evict it, verify `lesson` fits there, and relocate the evicted entry elsewhere.
                // Try keeping both `lesson` and `b_lesson` duplicate-free per day first.
                'swap_outer: for avoid_dup in [true, false] {
                    for &d_idx in active_days {
                        let day = SCHEDULE_DAYS[d_idx];
                        if avoid_dup && !matches!(lesson.teaching_mode, TeachingMode::SplitTeaching) {
                            let has_same_subj = timetable.iter().any(|e| {
                                e.day_of_week == day
                                    && lesson_map
                                        .get(&e.lesson_id)
                                        .map(|ol| ol.group_id == lesson.group_id && ol.subject_id == lesson.subject_id)
                                        .unwrap_or(false)
                            });
                            if has_same_subj {
                                continue;
                            }
                        }
                        for slot in sorted_slots {
                            let mut blockers: Vec<usize> = Vec::new();
                            for (idx, e) in timetable.iter().enumerate() {
                                if e.day_of_week != day {
                                    continue;
                                }
                                let Some(&bl) = lesson_map.get(&e.lesson_id) else {
                                    continue;
                                };
                                let same_group_slot = bl.group_id == lesson.group_id && e.slot_id == slot.id;
                                let teacher_overlap = bl.teacher_ids.iter().any(|t| lesson.teacher_ids.contains(t))
                                    && slot_by_id
                                        .get(&e.slot_id)
                                        .map(|bs| {
                                            eduflow_constraints::rules::time_utils::entries_overlap_for_teacher(
                                                lesson,
                                                slot,
                                                bl,
                                                bs,
                                                group_slot_times,
                                            )
                                        })
                                        .unwrap_or(e.slot_id == slot.id);
                                if same_group_slot || teacher_overlap {
                                    blockers.push(idx);
                                }
                            }
                            if blockers.len() != 1 {
                                continue;
                            }
                            let b_idx = blockers[0];
                            let Some(&b_lesson) = lesson_map.get(&timetable[b_idx].lesson_id) else {
                                continue;
                            };
                            if matches!(b_lesson.teaching_mode, TeachingMode::SplitTeaching) {
                                continue;
                            }

                            // Evict blocker temporarily and check if `lesson` can take its slot.
                            let removed = timetable.swap_remove(b_idx);
                            let mut l_entry: Option<TimetableEntry> = None;
                            for room in &rooms_sorted {
                                let cand = TimetableEntry {
                                    id: Uuid::new_v4(),
                                    timetable_id: Uuid::nil(),
                                    lesson_id: lesson.id,
                                    room_id: room.id,
                                    day_of_week: day,
                                    slot_id: slot.id,
                                    is_locked: false,
                                    created_at: now,
                                    updated_at: now,
                                };
                                if Self::is_valid_entry(ctx, &cand, timetable) {
                                    l_entry = Some(cand);
                                    break;
                                }
                            }
                            let Some(new_l) = l_entry else {
                                timetable.push(removed);
                                continue;
                            };

                            // Tentatively place `lesson` and look for a valid slot for `removed`
                            // (avoiding same-day duplicate subjects when `avoid_dup` is true).
                            timetable.push(new_l);
                            let mut b_rooms: Vec<&Room> = ctx.rooms.iter().collect();
                            b_rooms.sort_by_key(|r| {
                                (if b_lesson.preferred_room_id == Some(r.id) { 0u8 } else { 1u8 }, r.capacity)
                            });
                            let mut relocated_b: Option<TimetableEntry> = None;
                            'relocate: for &d2_idx in active_days {
                                let d2 = SCHEDULE_DAYS[d2_idx];
                                if avoid_dup {
                                    let b_has_same_subj = timetable.iter().any(|e| {
                                        e.day_of_week == d2
                                            && lesson_map
                                                .get(&e.lesson_id)
                                                .map(|ol| {
                                                    ol.group_id == b_lesson.group_id
                                                        && ol.subject_id == b_lesson.subject_id
                                                })
                                                .unwrap_or(false)
                                    });
                                    if b_has_same_subj {
                                        continue;
                                    }
                                }
                                for s2 in sorted_slots {
                                    if d2 == day && s2.id == slot.id {
                                        continue;
                                    }
                                    for r2 in &b_rooms {
                                        let cand_b = TimetableEntry {
                                            id: removed.id,
                                            timetable_id: removed.timetable_id,
                                            lesson_id: removed.lesson_id,
                                            room_id: r2.id,
                                            day_of_week: d2,
                                            slot_id: s2.id,
                                            is_locked: removed.is_locked,
                                            created_at: removed.created_at,
                                            updated_at: now,
                                        };
                                        if Self::is_valid_entry(ctx, &cand_b, timetable) {
                                            relocated_b = Some(cand_b);
                                            break 'relocate;
                                        }
                                    }
                                }
                            }

                            if let Some(new_b) = relocated_b {
                                timetable.push(new_b);
                                placed = true;
                                placed_any = true;
                                break 'swap_outer;
                            } else {
                                // Clean rollback.
                                timetable.pop();
                                timetable.push(removed);
                            }
                        }
                    }
                }

                if !placed {
                    still_unplaced.push(lid);
                }
            }

            *unplaced_lesson_ids = still_unplaced;
            if !placed_any {
                break;
            }
        }
    }

    fn rebalance_to_three_pairs(
        ctx: &SchedulerContext,
        timetable: &mut [TimetableEntry],
        sorted_slots: &[&TimeSlot],
        active_days: &[usize],
    ) {
        if timetable.is_empty() || sorted_slots.is_empty() || active_days.len() <= 1 || ctx.rooms.is_empty() {
            return;
        }
        let lesson_map: HashMap<Uuid, &Lesson> = ctx.lessons.iter().map(|l| (l.id, l)).collect();
        let base_slot = sorted_slots.first().map(|s| s.slot_number).unwrap_or(0);
        let slot_num_by_id: HashMap<Uuid, i32> = sorted_slots
            .iter()
            .map(|s| (s.id, (s.slot_number - base_slot).max(0)))
            .collect();

        for _pass in 0..4 {
            let mut moved_any = false;
            let mut g_day_counts: HashMap<Uuid, [usize; 6]> = HashMap::new();
            let mut g_subj_day: HashMap<(Uuid, Uuid, usize), usize> = HashMap::new();
            for e in timetable.iter() {
                if let Some(l) = lesson_map.get(&e.lesson_id) {
                    let d = day_to_idx(e.day_of_week);
                    g_day_counts.entry(l.group_id).or_insert([0; 6])[d] += 1;
                    *g_subj_day.entry((l.group_id, l.subject_id, d)).or_insert(0) += 1;
                }
            }

            let len = timetable.len();
            for idx in 0..len {
                let Some(lesson) = lesson_map.get(&timetable[idx].lesson_id).copied() else {
                    continue;
                };
                if matches!(lesson.teaching_mode, TeachingMode::SplitTeaching) {
                    continue;
                }
                let cur_day = day_to_idx(timetable[idx].day_of_week);
                let counts = g_day_counts.get(&lesson.group_id).copied().unwrap_or([0; 6]);
                if counts[cur_day] <= 3 {
                    continue;
                }
                let under_days: Vec<usize> = active_days
                    .iter()
                    .copied()
                    .filter(|&d| d != cur_day && counts[d] < 3)
                    .collect();
                if under_days.is_empty() {
                    continue;
                }

                let saved = (timetable[idx].day_of_week, timetable[idx].slot_id, timetable[idx].room_id);
                let mut placed = false;

                // Only move to an under-3 day when it does NOT introduce a duplicate subject on that day!
                'outer: for &td in &under_days {
                    if g_subj_day.get(&(lesson.group_id, lesson.subject_id, td)).copied().unwrap_or(0) > 0 {
                        continue;
                    }
                    for slot in sorted_slots {
                        let sn = slot_num_by_id.get(&slot.id).copied().unwrap_or(0);
                        if sn >= 3 {
                            continue;
                        }
                        let mut room_ids: Vec<Uuid> = Vec::with_capacity(ctx.rooms.len());
                        room_ids.push(saved.2);
                        for r in &ctx.rooms {
                            if r.id != saved.2 {
                                room_ids.push(r.id);
                            }
                        }
                        for rid in room_ids {
                            timetable[idx].day_of_week = SCHEDULE_DAYS[td];
                            timetable[idx].slot_id = slot.id;
                            timetable[idx].room_id = rid;
                            let probe = timetable[idx].clone();
                            let valid = ctx.hard_constraints.iter().all(|rule| {
                                !matches!(
                                    rule.evaluate(&probe, timetable, &serde_json::Value::Null),
                                    EvaluationResult::HardViolation(_)
                                )
                            });
                            if valid {
                                g_day_counts.entry(lesson.group_id).or_insert([0; 6])[cur_day] -= 1;
                                g_day_counts.entry(lesson.group_id).or_insert([0; 6])[td] += 1;
                                *g_subj_day.entry((lesson.group_id, lesson.subject_id, cur_day)).or_insert(1) -= 1;
                                *g_subj_day.entry((lesson.group_id, lesson.subject_id, td)).or_insert(0) += 1;
                                placed = true;
                                moved_any = true;
                                break 'outer;
                            }
                        }
                    }
                }

                if !placed {
                    timetable[idx].day_of_week = saved.0;
                    timetable[idx].slot_id = saved.1;
                    timetable[idx].room_id = saved.2;
                }
            }

            if !moved_any {
                break;
            }
        }
    }

    /// Eliminates same-day duplicate subjects within a group by swapping two lessons of the
    /// same group across two different days, strictly preserving every group's occupied slot
    /// masks (so 0 morning/internal gaps and 1..3-para bounds remain intact) and all hard rules.
    fn repair_same_day_duplicates(
        ctx: &SchedulerContext,
        timetable: &mut [TimetableEntry],
        sorted_slots: &[&TimeSlot],
    ) {
        if timetable.len() < 2 || ctx.rooms.is_empty() {
            return;
        }
        let lesson_map: HashMap<Uuid, &Lesson> = ctx.lessons.iter().map(|l| (l.id, l)).collect();
        let base_slot = sorted_slots.first().map(|s| s.slot_number).unwrap_or(0);
        let slot_num_by_id: HashMap<Uuid, i32> = sorted_slots
            .iter()
            .map(|s| (s.id, (s.slot_number - base_slot).max(0)))
            .collect();

        for _pass in 0..8 {
            let mut counts: HashMap<(Uuid, Uuid, usize), usize> = HashMap::new();
            for e in timetable.iter() {
                if let Some(l) = lesson_map.get(&e.lesson_id) {
                    if !matches!(l.teaching_mode, TeachingMode::SplitTeaching) {
                        *counts.entry((l.group_id, l.subject_id, day_to_idx(e.day_of_week))).or_insert(0) += 1;
                    }
                }
            }
            let dup_indices: Vec<usize> = (0..timetable.len())
                .filter(|&i| {
                    let Some(l) = lesson_map.get(&timetable[i].lesson_id) else {
                        return false;
                    };
                    if matches!(l.teaching_mode, TeachingMode::SplitTeaching) {
                        return false;
                    }
                    counts
                        .get(&(l.group_id, l.subject_id, day_to_idx(timetable[i].day_of_week)))
                        .copied()
                        .unwrap_or(0)
                        > 1
                })
                .collect();
            if dup_indices.is_empty() {
                break;
            }
            let mut swapped = false;

            'find_swap: for i in dup_indices {
                let Some(li) = lesson_map.get(&timetable[i].lesson_id).copied() else {
                    continue;
                };
                let di = day_to_idx(timetable[i].day_of_week);
                let si = slot_num_by_id.get(&timetable[i].slot_id).copied().unwrap_or(0);
                let saved_i = (timetable[i].day_of_week, timetable[i].slot_id, timetable[i].room_id);

                for j in 0..timetable.len() {
                    if j == i {
                        continue;
                    }
                    let Some(lj) = lesson_map.get(&timetable[j].lesson_id).copied() else {
                        continue;
                    };
                    if lj.group_id != li.group_id
                        || lj.subject_id == li.subject_id
                        || matches!(lj.teaching_mode, TeachingMode::SplitTeaching)
                    {
                        continue;
                    }
                    let dj = day_to_idx(timetable[j].day_of_week);
                    if dj == di {
                        continue;
                    }
                    let sj = slot_num_by_id.get(&timetable[j].slot_id).copied().unwrap_or(0);
                    // Never push a 1..3-para lesson up into 4+ para during duplicate repair.
                    if (si < 3 && sj >= 3) || (sj < 3 && si >= 3) {
                        continue;
                    }
                    if counts.get(&(li.group_id, li.subject_id, dj)).copied().unwrap_or(0) > 0 {
                        continue;
                    }
                    if counts.get(&(lj.group_id, lj.subject_id, di)).copied().unwrap_or(0) > 0 {
                        continue;
                    }

                    let saved_j = (timetable[j].day_of_week, timetable[j].slot_id, timetable[j].room_id);
                    // Swap (day, slot, room) first so both existing room allocations move cleanly with their slots.
                    timetable[i].day_of_week = saved_j.0;
                    timetable[i].slot_id = saved_j.1;
                    timetable[i].room_id = saved_j.2;
                    timetable[j].day_of_week = saved_i.0;
                    timetable[j].slot_id = saved_i.1;
                    timetable[j].room_id = saved_i.2;

                    let pi = timetable[i].clone();
                    let pj = timetable[j].clone();
                    let mut ok_i = Self::is_valid_entry(ctx, &pi, timetable);
                    let mut ok_j = ok_i && Self::is_valid_entry(ctx, &pj, timetable);

                    if !ok_i || !ok_j {
                        // Fallback: try any valid room for i and j at their new slots.
                        ok_i = false;
                        for r in &ctx.rooms {
                            timetable[i].room_id = r.id;
                            let cand_i = timetable[i].clone();
                            if Self::is_valid_entry(ctx, &cand_i, timetable) {
                                ok_i = true;
                                break;
                            }
                        }
                        ok_j = false;
                        if ok_i {
                            for r in &ctx.rooms {
                                timetable[j].room_id = r.id;
                                let cand_j = timetable[j].clone();
                                if Self::is_valid_entry(ctx, &cand_j, timetable) {
                                    ok_j = true;
                                    break;
                                }
                            }
                        }
                    }

                    if ok_i && ok_j {
                        swapped = true;
                        break 'find_swap;
                    } else {
                        timetable[i].day_of_week = saved_i.0;
                        timetable[i].slot_id = saved_i.1;
                        timetable[i].room_id = saved_i.2;
                        timetable[j].day_of_week = saved_j.0;
                        timetable[j].slot_id = saved_j.1;
                        timetable[j].room_id = saved_j.2;
                    }
                }
            }

            if !swapped {
                break;
            }
        }
    }

    fn count_same_day_duplicates(
        timetable: &[TimetableEntry],
        lessons: &[Lesson],
    ) -> usize {
        let lesson_map: HashMap<Uuid, &Lesson> = lessons.iter().map(|l| (l.id, l)).collect();
        let mut counts: HashMap<(Uuid, Uuid, usize), usize> = HashMap::new();
        let mut seen_split_slot: std::collections::HashSet<(Uuid, Uuid, usize, Uuid)> = std::collections::HashSet::new();
        for e in timetable {
            if let Some(l) = lesson_map.get(&e.lesson_id) {
                let d = day_to_idx(e.day_of_week);
                let count_it = if matches!(l.teaching_mode, TeachingMode::SplitTeaching) {
                    seen_split_slot.insert((l.group_id, l.subject_id, d, e.slot_id))
                } else {
                    true
                };
                if count_it {
                    *counts.entry((l.group_id, l.subject_id, d)).or_insert(0) += 1;
                }
            }
        }
        counts.values().map(|&c| c.saturating_sub(1)).sum()
    }

    /// Counts lessons placed past the 3-para/day policy: (days > 3 slots) + (entries at slot >= 3).
    fn count_over_three_and_late(
        timetable: &[TimetableEntry],
        lessons: &[Lesson],
        sorted_slots: &[&TimeSlot],
    ) -> usize {
        let lesson_map: HashMap<Uuid, &Lesson> = lessons.iter().map(|l| (l.id, l)).collect();
        let base_slot = sorted_slots.first().map(|s| s.slot_number).unwrap_or(0);
        let slot_num_by_id: HashMap<Uuid, i32> = sorted_slots
            .iter()
            .map(|s| (s.id, (s.slot_number - base_slot).max(0)))
            .collect();
        let mut g_day_slots: HashMap<(Uuid, usize), u64> = HashMap::new();
        let mut late_slots = 0usize;
        for e in timetable {
            let sn = slot_num_by_id.get(&e.slot_id).copied().unwrap_or(0);
            if sn >= 3 {
                late_slots += 1;
            }
            if let Some(l) = lesson_map.get(&e.lesson_id) {
                let d = day_to_idx(e.day_of_week);
                *g_day_slots.entry((l.group_id, d)).or_insert(0) |= slot_bit(sn);
            }
        }
        let excess_days: usize = g_day_slots
            .values()
            .map(|&mask| (mask.count_ones() as usize).saturating_sub(3))
            .sum();
        excess_days * 4 + late_slots
    }

    fn count_total_group_gaps(
        timetable: &[TimetableEntry],
        lessons: &[Lesson],
        sorted_slots: &[&TimeSlot],
    ) -> usize {
        let lesson_map: HashMap<Uuid, &Lesson> = lessons.iter().map(|l| (l.id, l)).collect();
        let base_slot = sorted_slots.first().map(|s| s.slot_number).unwrap_or(0);
        let slot_num_by_id: HashMap<Uuid, i32> = sorted_slots
            .iter()
            .map(|s| (s.id, (s.slot_number - base_slot).max(0)))
            .collect();
        let mut g_masks: HashMap<(Uuid, usize), u64> = HashMap::new();
        for e in timetable {
            if let Some(l) = lesson_map.get(&e.lesson_id) {
                let d = day_to_idx(e.day_of_week);
                let sn = slot_num_by_id.get(&e.slot_id).copied().unwrap_or(0);
                *g_masks.entry((l.group_id, d)).or_insert(0) |= slot_bit(sn);
            }
        }
        g_masks.values().map(|&m| morning_and_internal_gaps(m)).sum()
    }

    /// Public post-optimization pass: eliminates empty 1-, 2-, 3-para holes (leading or internal)
    /// while strictly preserving every hard constraint.
    pub fn compact_schedule_gaps(
        ctx: &SchedulerContext,
        timetable: &mut [TimetableEntry],
        active_days: &[DayOfWeek],
        prefer_early_days: bool,
        max_auto_pairs_per_day: Option<usize>,
    ) {
        let mut sorted_slots: Vec<&TimeSlot> = ctx.time_slots.iter().collect();
        sorted_slots.sort_by_key(|s| (s.slot_number, s.id));
        if let Some(max_pairs) = max_auto_pairs_per_day {
            if max_pairs > 0 && sorted_slots.len() > max_pairs {
                sorted_slots.truncate(max_pairs);
            }
        }
        let active_day_indices: Vec<usize> = active_days.iter().map(|d| day_to_idx(*d)).collect();
        Self::compact_group_gaps(ctx, timetable, &sorted_slots, &active_day_indices, prefer_early_days);
    }

    fn compact_group_gaps(
        ctx: &SchedulerContext,
        timetable: &mut [TimetableEntry],
        sorted_slots: &[&TimeSlot],
        active_days: &[usize],
        prefer_early_days: bool,
    ) {
        if timetable.is_empty() || sorted_slots.is_empty() || ctx.rooms.is_empty() {
            return;
        }

        let lesson_map: HashMap<Uuid, &Lesson> = ctx.lessons.iter().map(|l| (l.id, l)).collect();
        let base_slot = sorted_slots.first().map(|s| s.slot_number).unwrap_or(0);
        let slot_num_by_id: HashMap<Uuid, i32> = sorted_slots
            .iter()
            .map(|s| (s.id, (s.slot_number - base_slot).max(0)))
            .collect();

        for _pass in 0..5 {
            let mut improved = false;

            // Compute current group-day masks and subject-day counts
            let mut g_masks: HashMap<(Uuid, usize), u64> = HashMap::new();
            let mut g_subj_day: HashMap<(Uuid, Uuid, usize), usize> = HashMap::new();
            for e in timetable.iter() {
                if let Some(l) = lesson_map.get(&e.lesson_id) {
                    let d = day_to_idx(e.day_of_week);
                    let sn = slot_num_by_id.get(&e.slot_id).copied().unwrap_or(0);
                    *g_masks.entry((l.group_id, d)).or_insert(0) |= slot_bit(sn);
                    *g_subj_day.entry((l.group_id, l.subject_id, d)).or_insert(0) += 1;
                }
            }

            let len = timetable.len();
            for idx in 0..len {
                let entry_lesson_id = timetable[idx].lesson_id;
                let Some(lesson) = lesson_map.get(&entry_lesson_id).copied() else {
                    continue;
                };
                if matches!(lesson.teaching_mode, TeachingMode::SplitTeaching) {
                    continue;
                }

                let cur_day = day_to_idx(timetable[idx].day_of_week);
                let cur_slot_num = slot_num_by_id.get(&timetable[idx].slot_id).copied().unwrap_or(0);
                let cur_mask = g_masks.get(&(lesson.group_id, cur_day)).copied().unwrap_or(0);
                let cur_gaps = morning_and_internal_gaps(cur_mask);
                if cur_gaps == 0 {
                    continue;
                }

                let saved = (timetable[idx].day_of_week, timetable[idx].slot_id, timetable[idx].room_id);
                let mask_without = cur_mask & !slot_bit(cur_slot_num);
                let cur_same_day_dups = g_subj_day
                    .get(&(lesson.group_id, lesson.subject_id, cur_day))
                    .copied()
                    .unwrap_or(0)
                    .saturating_sub(1);

                // First try sliding into an earlier empty slot on the SAME day (closes empty 1-para / 2-para / 3-para!),
                // then try other days if still gapped.
                let mut moved = false;
                let mut try_days = vec![cur_day];
                for &d in active_days {
                    if d != cur_day && (!prefer_early_days || d < cur_day) {
                        try_days.push(d);
                    }
                }

                'find: for target_day in try_days {
                    let target_mask_base = if target_day == cur_day {
                        mask_without
                    } else {
                        g_masks.get(&(lesson.group_id, target_day)).copied().unwrap_or(0)
                    };
                    let target_dups = if target_day == cur_day {
                        cur_same_day_dups
                    } else {
                        g_subj_day
                            .get(&(lesson.group_id, lesson.subject_id, target_day))
                            .copied()
                            .unwrap_or(0)
                    };
                    if target_day != cur_day && target_dups > 0 {
                        continue;
                    }
                    // On other days, preserve balanced 3-para-first daily counts.
                    let old_target_gaps = morning_and_internal_gaps(target_mask_base);
                    if target_day != cur_day && target_mask_base.count_ones() >= cur_mask.count_ones() {
                        continue;
                    }
                    if target_day != cur_day && target_mask_base.count_ones() >= 3 && cur_mask.count_ones() <= 3 {
                        continue;
                    }

                    for slot in sorted_slots {
                        let rel_slot = (slot.slot_number - base_slot).max(0);
                        let s_bit = slot_bit(rel_slot);
                        if (target_mask_base & s_bit) != 0 {
                            continue;
                        }
                        if target_day == cur_day && rel_slot >= cur_slot_num {
                            continue;
                        }
                        let new_target_gaps = morning_and_internal_gaps(target_mask_base | s_bit);
                        let new_total_gaps = if target_day == cur_day {
                            new_target_gaps
                        } else {
                            morning_and_internal_gaps(mask_without) + new_target_gaps
                        };
                        let old_total_gaps = if target_day == cur_day {
                            cur_gaps
                        } else {
                            cur_gaps + old_target_gaps
                        };
                        if new_total_gaps >= old_total_gaps {
                            continue;
                        }

                        // Try keeping current room first, then any other valid room.
                        let mut room_ids: Vec<Uuid> = Vec::with_capacity(ctx.rooms.len());
                        room_ids.push(saved.2);
                        for r in &ctx.rooms {
                            if r.id != saved.2 {
                                room_ids.push(r.id);
                            }
                        }

                        for rid in room_ids {
                            timetable[idx].day_of_week = SCHEDULE_DAYS[target_day];
                            timetable[idx].slot_id = slot.id;
                            timetable[idx].room_id = rid;

                            let probe = timetable[idx].clone();
                            let valid = ctx.hard_constraints.iter().all(|rule| {
                                !matches!(
                                    rule.evaluate(&probe, timetable, &serde_json::Value::Null),
                                    EvaluationResult::HardViolation(_)
                                )
                            });

                            if valid {
                                g_masks.insert((lesson.group_id, cur_day), mask_without);
                                g_masks.insert((lesson.group_id, target_day), target_mask_base | s_bit);
                                if target_day != cur_day {
                                    *g_subj_day.entry((lesson.group_id, lesson.subject_id, cur_day)).or_insert(1) -= 1;
                                    *g_subj_day.entry((lesson.group_id, lesson.subject_id, target_day)).or_insert(0) += 1;
                                }
                                moved = true;
                                improved = true;
                                break 'find;
                            }
                        }
                    }
                }

                if !moved {
                    timetable[idx].day_of_week = saved.0;
                    timetable[idx].slot_id = saved.1;
                    timetable[idx].room_id = saved.2;

                    // Fallback: swap `idx` with another non-split lesson on the SAME day/group
                    // occupying an earlier slot `p`, where `idx`'s teacher can take `p` and
                    // `p`'s teacher can move into the empty hole `gap_slot < cur_slot_num`.
                    let mut partner_found = false;
                    let empty_earlier: Vec<&TimeSlot> = sorted_slots
                        .iter()
                        .copied()
                        .filter(|s| {
                            let rs = (s.slot_number - base_slot).max(0);
                            rs < cur_slot_num && (cur_mask & slot_bit(rs)) == 0
                        })
                        .collect();
                    if !empty_earlier.is_empty() {
                        'swap_gap: for gap_slot in &empty_earlier {
                            for j in 0..len {
                                if j == idx {
                                    continue;
                                }
                                if timetable[j].day_of_week != saved.0 {
                                    continue;
                                }
                                let Some(lj) = lesson_map.get(&timetable[j].lesson_id).copied() else {
                                    continue;
                                };
                                if lj.group_id != lesson.group_id
                                    || matches!(lj.teaching_mode, TeachingMode::SplitTeaching)
                                {
                                    continue;
                                }
                                let j_slot_num = slot_num_by_id.get(&timetable[j].slot_id).copied().unwrap_or(0);
                                if j_slot_num >= cur_slot_num {
                                    continue;
                                }
                                let saved_j = (timetable[j].day_of_week, timetable[j].slot_id, timetable[j].room_id);
                                // Move idx -> (j's slot, j's room) so room stays conflict-free,
                                // and move j -> (gap_slot, first valid room at gap_slot).
                                timetable[idx].slot_id = saved_j.1;
                                timetable[idx].room_id = saved_j.2;
                                timetable[j].slot_id = gap_slot.id;
                                let p_idx = timetable[idx].clone();
                                let ok_idx = ctx.hard_constraints.iter().all(|rule| {
                                    !matches!(
                                        rule.evaluate(&p_idx, timetable, &serde_json::Value::Null),
                                        EvaluationResult::HardViolation(_)
                                    )
                                });
                                let mut ok_j = false;
                                if ok_idx {
                                    for r in &ctx.rooms {
                                        timetable[j].room_id = r.id;
                                        let p_j = timetable[j].clone();
                                        if ctx.hard_constraints.iter().all(|rule| {
                                            !matches!(
                                                rule.evaluate(&p_j, timetable, &serde_json::Value::Null),
                                                EvaluationResult::HardViolation(_)
                                            )
                                        }) {
                                            ok_j = true;
                                            break;
                                        }
                                    }
                                }
                                if ok_j {
                                    let gap_rel = (gap_slot.slot_number - base_slot).max(0);
                                    let new_mask = (cur_mask & !slot_bit(cur_slot_num)) | slot_bit(gap_rel);
                                    g_masks.insert((lesson.group_id, cur_day), new_mask);
                                    partner_found = true;
                                    improved = true;
                                    break 'swap_gap;
                                } else {
                                    timetable[idx].day_of_week = saved.0;
                                    timetable[idx].slot_id = saved.1;
                                    timetable[idx].room_id = saved.2;
                                    timetable[j].day_of_week = saved_j.0;
                                    timetable[j].slot_id = saved_j.1;
                                    timetable[j].room_id = saved_j.2;
                                }
                            }
                        }
                    }
                    // Second fallback: cross-day gap-closing swap for the same group.
                    // `idx` takes `j`'s slot on day `dj` (keeping `dj`'s slot mask identical!),
                    // while `j` fills `gap_slot` on `cur_day` (strictly reducing gaps!).
                    if !partner_found && !empty_earlier.is_empty() {
                        'cross_swap_gap: for gap_slot in &empty_earlier {
                            for j in 0..len {
                                if j == idx {
                                    continue;
                                }
                                let dj = day_to_idx(timetable[j].day_of_week);
                                if dj == cur_day {
                                    continue;
                                }
                                let Some(lj) = lesson_map.get(&timetable[j].lesson_id).copied() else {
                                    continue;
                                };
                                if lj.group_id != lesson.group_id
                                    || lj.subject_id == lesson.subject_id
                                    || matches!(lj.teaching_mode, TeachingMode::SplitTeaching)
                                {
                                    continue;
                                }
                                let j_slot_num = slot_num_by_id.get(&timetable[j].slot_id).copied().unwrap_or(0);
                                if j_slot_num >= cur_slot_num {
                                    continue;
                                }
                                if g_subj_day.get(&(lesson.group_id, lesson.subject_id, dj)).copied().unwrap_or(0) > 0 {
                                    continue;
                                }
                                if g_subj_day.get(&(lj.group_id, lj.subject_id, cur_day)).copied().unwrap_or(0) > 0 {
                                    continue;
                                }
                                let saved_j = (timetable[j].day_of_week, timetable[j].slot_id, timetable[j].room_id);
                                timetable[idx].day_of_week = saved_j.0;
                                timetable[idx].slot_id = saved_j.1;
                                timetable[idx].room_id = saved_j.2;
                                timetable[j].day_of_week = saved.0;
                                timetable[j].slot_id = gap_slot.id;

                                let p_idx = timetable[idx].clone();
                                let ok_idx = Self::is_valid_entry(ctx, &p_idx, timetable);
                                let mut ok_j = false;
                                if ok_idx {
                                    for r in &ctx.rooms {
                                        timetable[j].room_id = r.id;
                                        let p_j = timetable[j].clone();
                                        if Self::is_valid_entry(ctx, &p_j, timetable) {
                                            ok_j = true;
                                            break;
                                        }
                                    }
                                }
                                if ok_j {
                                    let gap_rel = (gap_slot.slot_number - base_slot).max(0);
                                    let new_mask = (cur_mask & !slot_bit(cur_slot_num)) | slot_bit(gap_rel);
                                    g_masks.insert((lesson.group_id, cur_day), new_mask);
                                    *g_subj_day.entry((lesson.group_id, lesson.subject_id, cur_day)).or_insert(1) -= 1;
                                    *g_subj_day.entry((lesson.group_id, lesson.subject_id, dj)).or_insert(0) += 1;
                                    *g_subj_day.entry((lj.group_id, lj.subject_id, dj)).or_insert(1) -= 1;
                                    *g_subj_day.entry((lj.group_id, lj.subject_id, cur_day)).or_insert(0) += 1;
                                    partner_found = true;
                                    improved = true;
                                    break 'cross_swap_gap;
                                } else {
                                    timetable[idx].day_of_week = saved.0;
                                    timetable[idx].slot_id = saved.1;
                                    timetable[idx].room_id = saved.2;
                                    timetable[j].day_of_week = saved_j.0;
                                    timetable[j].slot_id = saved_j.1;
                                    timetable[j].room_id = saved_j.2;
                                }
                            }
                        }
                    }
                    let _ = partner_found;
                }
            }

            if !improved {
                break;
            }
        }
    }
}
