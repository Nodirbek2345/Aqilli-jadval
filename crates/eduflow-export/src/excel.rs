use rust_xlsxwriter::{Workbook, Format, Color, FormatAlign, FormatBorder};
use eduflow_domain::entities::timetable::TimetableEntry;
use eduflow_domain::entities::{Lesson, Subject, Teacher, Group, Room, TimeSlot};
use std::collections::HashMap;

pub struct ExportEngine;

impl ExportEngine {
    pub fn new() -> Self {
        Self
    }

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
        let mut workbook = Workbook::new();
        let worksheet = workbook.add_worksheet();

        // Title format
        let title_format = Format::new()
            .set_bold()
            .set_font_size(16)
            .set_align(FormatAlign::Center)
            .set_align(FormatAlign::VerticalCenter);

        // Header format
        let header_format = Format::new()
            .set_bold()
            .set_background_color(Color::RGB(0x4F46E5)) // Indigo 600
            .set_font_color(Color::White)
            .set_align(FormatAlign::Center)
            .set_align(FormatAlign::VerticalCenter)
            .set_border(FormatBorder::Thin);

        // Cell format
        let cell_format = Format::new()
            .set_align(FormatAlign::Center)
            .set_align(FormatAlign::VerticalCenter)
            .set_border(FormatBorder::Thin)
            .set_text_wrap();

        worksheet.merge_range(0, 0, 0, 6, "Dars Jadvali", &title_format)?;

        let days = ["Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba"];
        
        // Write headers
        worksheet.write_with_format(2, 0, "Soat", &header_format)?;
        for (i, day) in days.iter().enumerate() {
            worksheet.write_with_format(2, (i + 1) as u16, *day, &header_format)?;
            worksheet.set_column_width((i + 1) as u16, 25)?;
        }
        worksheet.set_column_width(0, 15)?;

        let mut lesson_map = HashMap::new();
        for l in lessons { lesson_map.insert(l.id, l); }
        let mut subject_map = HashMap::new();
        for s in subjects { subject_map.insert(s.id, s); }
        let mut teacher_map = HashMap::new();
        for t in teachers { teacher_map.insert(t.id, t); }
        let mut group_map = HashMap::new();
        for g in groups { group_map.insert(g.id, g); }
        let mut room_map = HashMap::new();
        for r in rooms { room_map.insert(r.id, r); }
        let mut slot_map = HashMap::new();
        for ts in time_slots { slot_map.insert(ts.id, ts); }

        // Find max slots
        let max_slots = time_slots.iter().map(|ts| ts.slot_number).max().unwrap_or(0) - 1;
        let max_slots = std::cmp::max(0, max_slots);

        for slot_idx in 0..=max_slots {
            let row = 3 + slot_idx;
            
            // Write slot time
            let slot_label = format!("{}-juftlik", slot_idx + 1);
            worksheet.write_with_format(row as u32, 0, &slot_label, &cell_format)?;

            for day_idx in 0..days.len() {
                let col = (day_idx + 1) as u16;
                let entry = entries.iter().find(|e| {
                    if (e.day_of_week as u8) != (day_idx as u8) { return false; }
                    if let Some(ts) = slot_map.get(&e.slot_id) {
                        return (ts.slot_number - 1) == slot_idx as i32;
                    }
                    false
                });

                if let Some(e) = entry {
                    if let Some(lesson) = lesson_map.get(&e.lesson_id) {
                        let subject = subject_map.get(&lesson.subject_id).map(|s| s.name.clone()).unwrap_or_default();
                        
                        let teacher_names: Vec<String> = lesson.teacher_ids.iter()
                            .filter_map(|id| teacher_map.get(id).map(|t| t.full_name.clone()))
                            .collect();
                        let teachers_str = teacher_names.join(" + ");
                        
                        let group = group_map.get(&lesson.group_id).map(|g| g.name.clone()).unwrap_or_default();
                        
                        let mut cell_text = format!("{}\n{}", subject, teachers_str);
                        cell_text = format!("{}\n{}", cell_text, group);
                        
                        if let Some(room) = room_map.get(&e.room_id) {
                            cell_text = format!("{}\n{}", cell_text, room.name);
                        }

                        worksheet.write_with_format(row as u32, col, &cell_text, &cell_format)?;
                        worksheet.set_row_height(row as u32, 70)?;
                        continue;
                    }
                }
                
                worksheet.write_with_format(row as u32, col, "", &cell_format)?;
            }
        }

        workbook.save(path)?;
        Ok(())
    }
}
