use eduflow_domain::entities::lesson::Lesson;
use eduflow_domain::entities::time_slot::TimeSlot;
use std::collections::HashMap;
use uuid::Uuid;

/// Maximum gap (in minutes) between consecutive lessons still treated as a normal break, not an "oyna" (gap).
pub const MAX_BREAK_MINUTES_BEFORE_GAP: i32 = 30;

/// Parses `"HH:MM"` into minutes since midnight.
pub fn parse_hhmm_minutes(s: &str) -> Option<i32> {
    let trimmed = s.trim();
    let (h_str, m_str) = trimmed.split_once(':')?;
    let h: i32 = h_str.parse().ok()?;
    let m: i32 = m_str.parse().ok()?;
    if !(0..=23).contains(&h) || !(0..=59).contains(&m) {
        return None;
    }
    Some(h * 60 + m)
}

/// Resolves a lesson placement's actual `(start_min, end_min)` interval for a group.
/// Returns `None` if no valid time table is configured for that group.
pub fn resolve_group_interval_minutes(
    group_id: Uuid,
    slot_num: i32,
    duration_slots: i32,
    group_slot_times: &HashMap<Uuid, Vec<(i32, i32)>>,
) -> Option<(i32, i32)> {
    let slots = group_slot_times.get(&group_id)?;
    if slots.is_empty() || slot_num < 0 {
        return None;
    }
    let start_idx = slot_num as usize;
    let first = slots.get(start_idx)?;
    let dur = duration_slots.max(1) as usize;
    let end_idx = (start_idx + dur - 1).min(slots.len() - 1);
    let last = slots.get(end_idx)?;
    if last.1 <= first.0 {
        return None;
    }
    Some((first.0, last.1))
}

#[inline]
pub fn intervals_overlap(a: (i32, i32), b: (i32, i32)) -> bool {
    a.0 < b.1 && b.0 < a.1
}

/// Compares two entries on the same day: uses actual minute intervals when both groups have
/// configured times in `group_slot_times`, otherwise falls back to slot-number intervals.
pub fn entries_overlap_for_teacher(
    lesson_a: &Lesson,
    slot_a: &TimeSlot,
    lesson_b: &Lesson,
    slot_b: &TimeSlot,
    group_slot_times: &HashMap<Uuid, Vec<(i32, i32)>>,
) -> bool {
    let iv_a = resolve_group_interval_minutes(
        lesson_a.group_id,
        slot_a.slot_number,
        lesson_a.duration_slots,
        group_slot_times,
    );
    let iv_b = resolve_group_interval_minutes(
        lesson_b.group_id,
        slot_b.slot_number,
        lesson_b.duration_slots,
        group_slot_times,
    );
    match (iv_a, iv_b) {
        (Some(a), Some(b)) => intervals_overlap(a, b),
        _ => {
            let a_start = slot_a.slot_number;
            let a_end = a_start + lesson_a.duration_slots;
            let b_start = slot_b.slot_number;
            let b_end = b_start + lesson_b.duration_slots;
            a_start < b_end && b_start < a_end
        }
    }
}

/// Counts teacher gaps ("oyna") from sorted actual minute intervals on a single day.
/// Adjacent lessons separated by `<= MAX_BREAK_MINUTES_BEFORE_GAP` (e.g. 5–20 min break or shift handoff) count as 0 gaps.
pub fn count_time_gaps(intervals: &mut [(i32, i32)], max_break_min: i32) -> usize {
    if intervals.len() < 2 {
        return 0;
    }
    intervals.sort_by_key(|&(start, end)| (start, end));
    let mut gaps = 0usize;
    let mut max_end = intervals[0].1;
    for &(start, end) in &intervals[1..] {
        if start - max_end > max_break_min {
            gaps += 1;
        }
        if end > max_end {
            max_end = end;
        }
    }
    gaps
}

/// Computes maximum consecutive lessons by actual time intervals on a single day.
pub fn max_consecutive_by_time(intervals: &mut [(i32, i32)], max_break_min: i32) -> i32 {
    if intervals.is_empty() {
        return 0;
    }
    intervals.sort_by_key(|&(start, end)| (start, end));
    let mut best = 1i32;
    let mut cur = 1i32;
    let mut prev_end = intervals[0].1;
    for &(start, end) in &intervals[1..] {
        if start - prev_end <= max_break_min {
            cur += 1;
            if end > prev_end {
                prev_end = end;
            }
        } else {
            cur = 1;
            prev_end = end;
        }
        if cur > best {
            best = cur;
        }
    }
    best
}
