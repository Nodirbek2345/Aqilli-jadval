use std::collections::{HashMap, HashSet};
use rust_xlsxwriter::{Color, Format, FormatAlign, FormatBorder, Workbook};

use eduflow_domain::entities::timetable::TimetableEntry;
use eduflow_domain::entities::{Group, Lesson, Room, Subject, Teacher, TimeSlot};
use eduflow_domain::value_objects::day_of_week::DayOfWeek;

const DAYS: [&str; 6] = [
    "Dushanba",
    "Seshanba",
    "Chorshanba",
    "Payshanba",
    "Juma",
    "Shanba",
];

fn day_to_idx(day: DayOfWeek) -> usize {
    day.to_i32().clamp(0, 5) as usize
}

fn sanitize_sheet_name(raw: &str, used: &mut HashSet<String>) -> String {
    let mut cleaned: String = raw
        .chars()
        .map(|c| match c {
            '\\' | '/' | '?' | '*' | '[' | ']' | ':' => '-',
            _ => c,
        })
        .collect();
    cleaned = cleaned.trim().to_string();
    if cleaned.is_empty() {
        cleaned = "Guruh".to_string();
    }
    let truncated: String = cleaned.chars().take(28).collect();
    let mut candidate = truncated.clone();
    let mut suffix = 2;
    while used.contains(&candidate.to_lowercase()) {
        let extra = format!("_{}", suffix);
        let max_base = 31usize.saturating_sub(extra.len());
        let base: String = truncated.chars().take(max_base).collect();
        candidate = format!("{}{}", base, extra);
        suffix += 1;
    }
    used.insert(candidate.to_lowercase());
    candidate
}

pub struct ExportEngine;

impl Default for ExportEngine {
    fn default() -> Self {
        Self::new()
    }
}

impl ExportEngine {
    pub fn new() -> Self {
        Self
    }

    #[allow(clippy::too_many_arguments)]
    pub fn generate_excel_timetable(
        &self,
        path: &str,
        entries: &[TimetableEntry],
        lessons: &[Lesson],
        subjects: &[Subject],
        teachers: &[Teacher],
        groups: &[Group],
        rooms: &[Room],
        time_slots: &[TimeSlot],
    ) -> Result<(), Box<dyn std::error::Error>> {
        self.generate_excel_timetable_with_group_times(
            path,
            entries,
            lessons,
            subjects,
            teachers,
            groups,
            rooms,
            time_slots,
            &HashMap::new(),
        )
    }

    #[allow(clippy::too_many_arguments)]
    pub fn generate_excel_timetable_with_group_times(
        &self,
        path: &str,
        entries: &[TimetableEntry],
        lessons: &[Lesson],
        subjects: &[Subject],
        teachers: &[Teacher],
        groups: &[Group],
        rooms: &[Room],
        time_slots: &[TimeSlot],
        group_slot_times: &HashMap<String, Vec<(i32, i32)>>,
    ) -> Result<(), Box<dyn std::error::Error>> {
        let format_hhmm = |mins: i32| -> String { format!("{:02}:{:02}", mins / 60, mins % 60) };
        let resolve_slot_label = |group_id: &str, s_pos: usize, fallback_start: &str, fallback_end: &str| -> (String, i32) {
            if let Some(gs) = group_slot_times.get(group_id) {
                if let Some(&(s_min, e_min)) = gs.get(s_pos) {
                    return (format!("{}-{}", format_hhmm(s_min), format_hhmm(e_min)), s_min);
                }
            }
            (format!("{}-{}", fallback_start, fallback_end), (s_pos as i32) * 60)
        };
        let mut workbook = Workbook::new();

        let title_format = Format::new()
            .set_bold()
            .set_font_size(15)
            .set_align(FormatAlign::Center)
            .set_align(FormatAlign::VerticalCenter);

        let header_format = Format::new()
            .set_bold()
            .set_background_color(Color::RGB(0x4F46E5))
            .set_font_color(Color::White)
            .set_align(FormatAlign::Center)
            .set_align(FormatAlign::VerticalCenter)
            .set_border(FormatBorder::Thin);

        let subheader_format = Format::new()
            .set_bold()
            .set_font_size(9)
            .set_background_color(Color::RGB(0xEEF2FF))
            .set_font_color(Color::RGB(0x312E81))
            .set_align(FormatAlign::Center)
            .set_align(FormatAlign::VerticalCenter)
            .set_border(FormatBorder::Thin);

        let group_col_format = Format::new()
            .set_bold()
            .set_background_color(Color::RGB(0xF8FAFC))
            .set_align(FormatAlign::Center)
            .set_align(FormatAlign::VerticalCenter)
            .set_border(FormatBorder::Thin);

        let cell_format = Format::new()
            .set_align(FormatAlign::Center)
            .set_align(FormatAlign::VerticalCenter)
            .set_border(FormatBorder::Thin)
            .set_text_wrap()
            .set_font_size(9);

        let detail_cell_format = Format::new()
            .set_align(FormatAlign::Center)
            .set_align(FormatAlign::VerticalCenter)
            .set_border(FormatBorder::Thin)
            .set_text_wrap()
            .set_font_size(10);

        let lesson_map: HashMap<_, _> = lessons.iter().map(|l| (l.id, l)).collect();
        let subject_map: HashMap<_, _> = subjects.iter().map(|s| (s.id, s)).collect();
        let teacher_map: HashMap<_, _> = teachers.iter().map(|t| (t.id, t)).collect();
        let group_map: HashMap<_, _> = groups.iter().map(|g| (g.id, g)).collect();
        let room_map: HashMap<_, _> = rooms.iter().map(|r| (r.id, r)).collect();
        let slot_map: HashMap<_, _> = time_slots.iter().map(|ts| (ts.id, ts)).collect();

        // Build sorted unique slot numbers so both 0-based and 1-based time slots render cleanly.
        let mut sorted_slots: Vec<&TimeSlot> = time_slots.iter().collect();
        sorted_slots.sort_by_key(|s| (s.slot_number, s.id));
        let mut slot_pos_by_id = HashMap::new();
        for (pos, ts) in sorted_slots.iter().enumerate() {
            slot_pos_by_id.insert(ts.id, pos);
        }
        let num_slots = sorted_slots.len().max(1);

        // Index entries by (group_id, day_idx, slot_pos) -> Vec<&TimetableEntry> (handles SplitTeaching too).
        let mut by_group_day_slot: HashMap<(_, usize, usize), Vec<&TimetableEntry>> = HashMap::new();
        let mut by_teacher_day: HashMap<(_, usize), Vec<(usize, &TimetableEntry, &Lesson)>> = HashMap::new();

        for e in entries {
            let Some(lesson) = lesson_map.get(&e.lesson_id) else {
                continue;
            };
            let d_idx = day_to_idx(e.day_of_week);
            let s_pos = slot_pos_by_id
                .get(&e.slot_id)
                .copied()
                .or_else(|| {
                    slot_map.get(&e.slot_id).map(|ts| ts.slot_number.max(0) as usize)
                })
                .unwrap_or(0);

            by_group_day_slot
                .entry((lesson.group_id, d_idx, s_pos))
                .or_default()
                .push(e);

            for &tid in &lesson.teacher_ids {
                by_teacher_day
                    .entry((tid, d_idx))
                    .or_default()
                    .push((s_pos, e, lesson));
            }
        }

        let mut used_sheet_names: HashSet<String> = HashSet::new();

        // ── Sheet 1: Umumiy jadval (Master Grid for ALL groups) ──
        let master_name = sanitize_sheet_name("Umumiy jadval", &mut used_sheet_names);
        let master = workbook.add_worksheet();
        master.set_name(&master_name)?;
        master.set_landscape();

        let last_col = (DAYS.len() * num_slots) as u16;
        master.merge_range(0, 0, 0, last_col, "Umumiy Haftalik Dars Jadvali (Barcha Guruhlar)", &title_format)?;
        master.set_row_height(0, 28)?;

        master.merge_range(2, 0, 3, 0, "Sinf / Guruh", &header_format)?;
        master.set_column_width(0, 16)?;

        for (d_idx, day) in DAYS.iter().enumerate() {
            let start_col = (1 + d_idx * num_slots) as u16;
            let end_col = (start_col as usize + num_slots - 1) as u16;
            if num_slots > 1 {
                master.merge_range(2, start_col, 2, end_col, *day, &header_format)?;
            } else {
                master.write_with_format(2, start_col, *day, &header_format)?;
            }
            for s_pos in 0..num_slots {
                let col = (1 + d_idx * num_slots + s_pos) as u16;
                master.write_with_format(3, col, format!("{}-p", s_pos + 1), &subheader_format)?;
                master.set_column_width(col, 11)?;
            }
        }

        for (g_row_idx, group) in groups.iter().enumerate() {
            let row = (4 + g_row_idx) as u32;
            master.write_with_format(row, 0, &group.name, &group_col_format)?;
            master.set_row_height(row, 34)?;

            for d_idx in 0..DAYS.len() {
                for s_pos in 0..num_slots {
                    let col = (1 + d_idx * num_slots + s_pos) as u16;
                    let text = by_group_day_slot
                        .get(&(group.id, d_idx, s_pos))
                        .map(|list| {
                            list.iter()
                                .filter_map(|e| {
                                    let lesson = lesson_map.get(&e.lesson_id)?;
                                    let subj = subject_map.get(&lesson.subject_id);
                                    let short = subj
                                        .and_then(|s| s.short_name.as_deref().filter(|x| !x.trim().is_empty()))
                                        .or_else(|| subj.map(|s| s.name.as_str()))
                                        .unwrap_or("?");
                                    let room = room_map
                                        .get(&e.room_id)
                                        .map(|r| r.name.as_str())
                                        .unwrap_or("");
                                    if room.is_empty() {
                                        Some(short.to_string())
                                    } else {
                                        Some(format!("{}\n{}", short, room))
                                    }
                                })
                                .collect::<Vec<_>>()
                                .join(" / ")
                        })
                        .unwrap_or_default();

                    master.write_with_format(row, col, &text, &cell_format)?;
                }
            }
        }

        // ── Sheet 2: O'qituvchilar (Teacher weekly schedule overview) ──
        if !teachers.is_empty() {
            let t_sheet_name = sanitize_sheet_name("O'qituvchilar", &mut used_sheet_names);
            let t_sheet = workbook.add_worksheet();
            t_sheet.set_name(&t_sheet_name)?;
            t_sheet.set_landscape();

            t_sheet.merge_range(0, 0, 0, 7, "O'qituvchilar Haftalik Jadvali", &title_format)?;
            t_sheet.set_row_height(0, 26)?;

            t_sheet.write_with_format(2, 0, "O'qituvchi", &header_format)?;
            t_sheet.set_column_width(0, 24)?;
            t_sheet.write_with_format(2, 1, "Jami para", &header_format)?;
            t_sheet.set_column_width(1, 11)?;

            for (d_idx, day) in DAYS.iter().enumerate() {
                let col = (2 + d_idx) as u16;
                t_sheet.write_with_format(2, col, *day, &header_format)?;
                t_sheet.set_column_width(col, 24)?;
            }

            for (t_idx, teacher) in teachers.iter().enumerate() {
                let row = (3 + t_idx) as u32;
                let mut total_hours = 0usize;
                let mut max_lines = 1usize;

                for d_idx in 0..DAYS.len() {
                    let col = (2 + d_idx) as u16;
                    let text = if let Some(list) = by_teacher_day.get(&(teacher.id, d_idx)) {
                        let mut sorted = list.clone();
                        sorted.sort_by_key(|(s_pos, _, lesson)| {
                            let (fb_s, fb_e) = sorted_slots
                                .get(*s_pos)
                                .map(|ts| (ts.start_time.as_str(), ts.end_time.as_str()))
                                .unwrap_or(("08:00", "09:20"));
                            let (_, start_min) = resolve_slot_label(&lesson.group_id.to_string(), *s_pos, fb_s, fb_e);
                            (start_min, *s_pos)
                        });
                        total_hours += sorted.len();
                        max_lines = max_lines.max(sorted.len());
                        sorted
                            .iter()
                            .map(|(s_pos, e, lesson)| {
                                let subj = subject_map
                                    .get(&lesson.subject_id)
                                    .and_then(|s| s.short_name.as_deref().filter(|x| !x.trim().is_empty()))
                                    .or_else(|| subject_map.get(&lesson.subject_id).map(|s| s.name.as_str()))
                                    .unwrap_or("?");
                                let grp = group_map.get(&lesson.group_id).map(|g| g.name.as_str()).unwrap_or("");
                                let rm = room_map.get(&e.room_id).map(|r| r.name.as_str()).unwrap_or("");
                                let (fb_s, fb_e) = sorted_slots
                                    .get(*s_pos)
                                    .map(|ts| (ts.start_time.as_str(), ts.end_time.as_str()))
                                    .unwrap_or(("08:00", "09:20"));
                                let (time_txt, _) = resolve_slot_label(&lesson.group_id.to_string(), *s_pos, fb_s, fb_e);
                                if rm.is_empty() {
                                    format!("{} ({}-p): {} ({})", time_txt, s_pos + 1, subj, grp)
                                } else {
                                    format!("{} ({}-p): {} ({}, {})", time_txt, s_pos + 1, subj, grp, rm)
                                }
                            })
                            .collect::<Vec<_>>()
                            .join("\n")
                    } else {
                        String::new()
                    };
                    t_sheet.write_with_format(row, col, &text, &cell_format)?;
                }

                t_sheet.write_with_format(row, 0, &teacher.full_name, &group_col_format)?;
                t_sheet.write_with_format(row, 1, total_hours as f64, &detail_cell_format)?;
                t_sheet.set_row_height(row, (max_lines * 15 + 10).max(24) as f64)?;
            }
        }

        // ── Individual printable sheet for EACH group ──
        for group in groups {
            let sheet_name = sanitize_sheet_name(&group.name, &mut used_sheet_names);
            let ws = workbook.add_worksheet();
            ws.set_name(&sheet_name)?;
            ws.set_landscape();

            ws.merge_range(0, 0, 0, 6, format!("Dars Jadvali — {}", group.name).as_str(), &title_format)?;
            ws.set_row_height(0, 26)?;

            ws.write_with_format(2, 0, "Para", &header_format)?;
            ws.set_column_width(0, 16)?;
            for (d_idx, day) in DAYS.iter().enumerate() {
                let col = (d_idx + 1) as u16;
                ws.write_with_format(2, col, *day, &header_format)?;
                ws.set_column_width(col, 24)?;
            }

            let group_id_str = group.id.to_string();
            let group_slots_count = group_slot_times
                .get(&group_id_str)
                .map(|v| v.len())
                .filter(|&n| n > 0)
                .unwrap_or(sorted_slots.len());
            for s_pos in 0..group_slots_count {
                let row = (3 + s_pos) as u32;
                let (fb_s, fb_e) = sorted_slots
                    .get(s_pos)
                    .map(|ts| (ts.start_time.as_str(), ts.end_time.as_str()))
                    .unwrap_or(("08:00", "09:20"));
                let (time_txt, _) = resolve_slot_label(&group_id_str, s_pos, fb_s, fb_e);
                let slot_label = format!("{}-para\n{}", s_pos + 1, time_txt);
                ws.write_with_format(row, 0, &slot_label, &group_col_format)?;
                let mut max_lines = 2usize;

                for d_idx in 0..DAYS.len() {
                    let col = (d_idx + 1) as u16;
                    let text = by_group_day_slot
                        .get(&(group.id, d_idx, s_pos))
                        .map(|list| {
                            list.iter()
                                .filter_map(|e| {
                                    let lesson = lesson_map.get(&e.lesson_id)?;
                                    let subject = subject_map
                                        .get(&lesson.subject_id)
                                        .map(|s| s.name.as_str())
                                        .unwrap_or("—");
                                    let t_names: Vec<&str> = lesson
                                        .teacher_ids
                                        .iter()
                                        .filter_map(|id| teacher_map.get(id).map(|t| t.full_name.as_str()))
                                        .collect();
                                    let room = room_map.get(&e.room_id).map(|r| r.name.as_str()).unwrap_or("");
                                    let mut block = subject.to_string();
                                    if !t_names.is_empty() {
                                        block.push('\n');
                                        block.push_str(&t_names.join(" + "));
                                    }
                                    if !room.is_empty() {
                                        block.push('\n');
                                        block.push_str(room);
                                    }
                                    max_lines = max_lines.max(block.lines().count());
                                    Some(block)
                                })
                                .collect::<Vec<_>>()
                                .join("\n---\n")
                        })
                        .unwrap_or_default();

                    ws.write_with_format(row, col, &text, &detail_cell_format)?;
                }

                ws.set_row_height(row, (max_lines * 18 + 12).max(48) as f64)?;
            }
        }

        workbook.save(path)?;
        Ok(())
    }
}
