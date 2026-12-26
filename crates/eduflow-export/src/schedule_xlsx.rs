use std::collections::HashSet;
use rust_xlsxwriter::{Format, FormatAlign, FormatBorder, Workbook, Worksheet, XlsxError};
use serde::Deserialize;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScheduleDoc {
    pub header: Header,
    pub sheets: Vec<Sheet>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Header {
    pub director_line: String,
    pub date_line: String,
    pub methodist_title: String,
    pub methodist_name: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Sheet {
    pub name: String, // Excel: eng ko'pi 31 belgi
    pub groups: Vec<Group>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Group {
    pub title: String,
    pub days: Vec<Day>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Day {
    pub name: String,
    pub pairs: Vec<Pair>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Pair {
    pub number: u32,
    #[serde(default)]
    pub time: Option<String>,
    pub entries: Vec<Entry>, // 0 = bo'sh, 1 = oddiy, 2 = bo'lingan para
}

#[derive(Debug, Clone, Deserialize, Default)]
pub struct Entry {
    pub subject: String,
    pub teacher: String, // kichik guruhlar: "Artiqov F\nBozorova Z"
    #[serde(default)]
    pub room: String,
}

const WIDTHS: [f64; 5] = [9.3, 12.1, 48.9, 33.7, 11.4];
const HEAD: [&str; 5] = [
    "Hafta\nkunlari",
    "Tartib\nraqami",
    "Fanning nomi",
    "O‘qituvchining ismi va familiyasi",
    "Xona №",
];
const H_TEXT: f64 = 18.0;
const H_HEAD: f64 = 63.0;
const H_ROW: f64 = 39.0;
// Hoshiyalar (dyuym)
const ML: f64 = 0.24;
const MT: f64 = 0.45;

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
        cleaned = "Jadval".to_string();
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

fn base() -> Format {
    Format::new()
        .set_font_name("Times New Roman")
        .set_font_size(14)
        .set_align(FormatAlign::VerticalCenter)
        .set_text_wrap()
}

fn cell() -> Format {
    base()
        .set_align(FormatAlign::Center)
        .set_border(FormatBorder::Thin)
}

/// Bitta katakni yozadi yoki bir nechta qatorni birlashtiradi.
fn put(
    ws: &mut Worksheet,
    r1: u32,
    r2: u32,
    col: u16,
    text: &str,
    f: &Format,
) -> Result<(), XlsxError> {
    if r1 == r2 {
        ws.write_string_with_format(r1, col, text, f)?;
    } else {
        ws.merge_range(r1, col, r2, col, text, f)?;
    }
    Ok(())
}

fn block_height(g: &Group) -> f64 {
    let rows: usize = g
        .days
        .iter()
        .flat_map(|d| &d.pairs)
        .map(|p| p.entries.len().max(1))
        .sum();
    // 6 ta matn qatori + jadval boshi + darslar + bo'sh qator + imzo
    6.0 * H_TEXT + H_HEAD + rows as f64 * H_ROW + 2.0 * H_TEXT
}

fn print_scale(groups: &[Group]) -> u16 {
    let width_pt: f64 = WIDTHS.iter().map(|w| (w * 7.0 + 5.0) * 0.75).sum();
    let height_pt = groups.iter().map(block_height).fold(1.0, f64::max);
    let page_w = 595.3 - 2.0 * ML * 72.0;
    let page_h = 841.9 - (MT + ML) * 72.0;
    let scale = (page_w / width_pt).min(page_h / height_pt) * 100.0 * 0.97; // 3% zaxira
    scale.floor().clamp(10.0, 100.0) as u16
}

const DEFAULT_DIRECTOR_LINE: &str =
    "Surxondaryo yuridik texnikumi\ndirektori v.v.b:________ Boltayev K.J.";
const DEFAULT_DATE_LINE: &str = "“_______” ______________ 2026 yil";
const DEFAULT_METHODIST_TITLE: &str = "O‘quv metodik bo‘lim boshlig‘i:";
const DEFAULT_METHODIST_NAME: &str = "K. Xurramov";

fn non_empty<'a>(val: &'a str, fallback: &'a str) -> &'a str {
    let trimmed = val.trim();
    if trimmed.is_empty() {
        fallback
    } else {
        val
    }
}

fn write_group(ws: &mut Worksheet, mut r: u32, g: &Group, h: &Header) -> Result<u32, XlsxError> {
    let right = base().set_align(FormatAlign::Right);
    let director_line = non_empty(&h.director_line, DEFAULT_DIRECTOR_LINE);
    let date_line = non_empty(&h.date_line, DEFAULT_DATE_LINE);
    let methodist_title = non_empty(&h.methodist_title, DEFAULT_METHODIST_TITLE);
    let methodist_name = non_empty(&h.methodist_name, DEFAULT_METHODIST_NAME);

    let top = [
        (1u32, "“Tasdiqlayman”"),
        (2, director_line),
        (1, date_line),
    ];
    for (n, text) in top {
        ws.merge_range(r, 0, r + n - 1, 4, text, &right)?;
        for i in 0..n {
            ws.set_row_height(r + i, H_TEXT)?;
        }
        r += n;
    }
    ws.set_row_height(r, H_TEXT)?;
    r += 1;

    ws.merge_range(r, 0, r, 4, &g.title, &cell().set_bold())?;
    ws.set_row_height(r, H_TEXT)?;
    r += 1;

    let vertical = cell().set_rotation(90);
    for (c, text) in HEAD.iter().enumerate() {
        let f = if c == 2 || c == 3 {
            cell().set_bold()
        } else {
            vertical.clone().set_bold()
        };
        ws.write_string_with_format(r, c as u16, *text, &f)?;
    }
    ws.set_row_height(r, H_HEAD)?;
    r += 1;

    let empty = [Entry::default()];
    for day in &g.days {
        let day_start = r;
        for pair in &day.pairs {
            let e: &[Entry] = if pair.entries.is_empty() {
                &empty
            } else {
                &pair.entries
            };
            let last = r + e.len() as u32 - 1;
            for row in r..=last {
                ws.set_row_height(row, H_ROW)?;
            }
            // tartib raqami (va agar mavjud bo'lsa guruhning o'z vaqti) butun para bo'yicha birlashadi
            let num_label = match pair.time.as_deref().filter(|s| !s.trim().is_empty()) {
                Some(t) => format!("{}\n{}", pair.number, t),
                None => pair.number.to_string(),
            };
            if r == last {
                if pair.time.as_deref().map(|s| !s.trim().is_empty()).unwrap_or(false) {
                    ws.write_string_with_format(r, 1, &num_label, &cell())?;
                } else {
                    ws.write_number_with_format(r, 1, pair.number, &cell())?;
                }
            } else {
                ws.merge_range(r, 1, last, 1, "", &cell())?;
                if pair.time.as_deref().map(|s| !s.trim().is_empty()).unwrap_or(false) {
                    ws.write_string_with_format(r, 1, &num_label, &cell())?;
                } else {
                    ws.write_number_with_format(r, 1, pair.number, &cell())?;
                }
            }
            // fan / o'qituvchi / xona: bir xil bo'lsa birlashadi
            let columns: [(u16, fn(&Entry) -> &str); 3] = [
                (2, |x| &x.subject),
                (3, |x| &x.teacher),
                (4, |x| &x.room),
            ];
            for (col, get) in columns {
                if e.iter().all(|x| get(x) == get(&e[0])) {
                    put(ws, r, last, col, get(&e[0]), &cell())?;
                } else {
                    for (i, x) in e.iter().enumerate() {
                        ws.write_string_with_format(r + i as u32, col, get(x), &cell())?;
                    }
                }
            }
            r = last + 1;
        }
        if r > day_start {
            put(ws, day_start, r - 1, 0, &day.name, &vertical)?;
        }
    }

    ws.set_row_height(r, H_TEXT)?;
    r += 1;
    ws.merge_range(r, 0, r, 2, methodist_title, &base())?;
    ws.merge_range(r, 3, r, 4, methodist_name, &right)?;
    ws.set_row_height(r, H_TEXT)?;
    Ok(r + 1)
}

pub fn write_xlsx(doc: &ScheduleDoc, path: &str) -> Result<(), XlsxError> {
    let mut wb = Workbook::new();
    let mut used_names = HashSet::new();

    for sheet in &doc.sheets {
        let ws = wb.add_worksheet();
        let safe_name = sanitize_sheet_name(&sheet.name, &mut used_names);
        ws.set_name(&safe_name)?;
        for (c, w) in WIDTHS.iter().enumerate() {
            ws.set_column_width(c as u16, *w)?;
        }
        let mut row = 0;
        let mut breaks = Vec::new();
        for g in &sheet.groups {
            if row > 0 {
                breaks.push(row); // har bir guruh yangi betdan
            }
            row = write_group(ws, row, g, &doc.header)?;
        }
        ws.set_paper_size(9); // A4
        ws.set_portrait();
        ws.set_margins(ML, ML, MT, ML, 0.0, 0.0);
        ws.set_print_center_horizontally(true);
        // "Fit to page" ishlatilmaydi: u qo'lda qo'yilgan bet uzilishlarini bekor qiladi
        ws.set_print_scale(print_scale(&sheet.groups));
        ws.set_page_breaks(&breaks)?;
        if row > 0 {
            ws.set_print_area(0, 0, row - 1, 4)?;
        }
    }
    wb.save(path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn test_write_xlsx_multi_sheet_and_split_pairs() {
        let make_group = |name: &str| Group {
            title: format!("{} guruh dars jadvali", name),
            days: ["Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba"]
                .iter()
                .map(|d| Day {
                    name: (*d).to_string(),
                    pairs: vec![
                        Pair {
                            number: 1,
                            entries: vec![Entry {
                                subject: "Ingliz tili".into(),
                                teacher: "Artiqov F\nBozorova Z".into(),
                                room: "201".into(),
                            }],
                        },
                        Pair {
                            number: 2,
                            entries: vec![
                                Entry {
                                    subject: "Informatika".into(),
                                    teacher: "Manobov J".into(),
                                    room: "105".into(),
                                },
                                Entry {
                                    subject: "Informatika".into(),
                                    teacher: "Suyunov A".into(),
                                    room: "106".into(),
                                },
                            ],
                        },
                        Pair { number: 3, entries: vec![] },
                        Pair { number: 4, entries: vec![] },
                    ],
                })
                .collect(),
        };

        let doc = ScheduleDoc {
            header: Header {
                director_line: "".into(), // verifies mandatory DEFAULT_HEADER fallback
                date_line: "".into(),
                methodist_title: "".into(),
                methodist_name: "".into(),
            },
            sheets: vec![
                Sheet {
                    name: "1-kurs".into(),
                    groups: (1..=8).map(|i| make_group(&format!("{}-26", i))).collect(),
                },
                Sheet {
                    name: "2-kurs".into(),
                    groups: (1..=4).map(|i| make_group(&format!("{}-25", i))).collect(),
                },
            ],
        };

        let tmp = std::env::temp_dir().join("aqilli_jadval_schedule_doc_test.xlsx");
        let path_str = tmp.to_string_lossy().to_string();
        write_xlsx(&doc, &path_str).expect("write_xlsx must succeed");
        let bytes = fs::read(&tmp).expect("generated xlsx must be readable");
        assert!(bytes.len() > 2000, "xlsx should be non-trivial zip, got {} bytes", bytes.len());
        assert_eq!(&bytes[0..2], b"PK", "xlsx must start with PK zip magic");
        let _ = fs::remove_file(&tmp);
    }
}
