use crate::error::AppError;
use crate::persistence::{validate_excel_input_path, validate_xlsx_output_path, MAX_IMPORT_BYTES};
use eduflow_import::ExcelWorkbookData;

#[tauri::command]
pub async fn parse_excel_file(path: String) -> Result<ExcelWorkbookData, AppError> {
    let safe_path = validate_excel_input_path(&path).map_err(AppError::Validation)?;
    let path_str = safe_path.to_string_lossy().to_string();
    tauri::async_runtime::spawn_blocking(move || eduflow_import::parse_excel_file(&path_str))
        .await
        .map_err(|e| AppError::Internal(format!("Excel o'qish oqimi xatosi: {}", e)))?
        .map_err(|e| AppError::ImportError(e.to_string()))
}

#[tauri::command]
pub async fn parse_excel_bytes(file_name: String, bytes: Vec<u8>) -> Result<ExcelWorkbookData, AppError> {
    if bytes.len() > MAX_IMPORT_BYTES {
        return Err(AppError::Validation("Fayl hajmi juda katta (maksimal 50 MB)".into()));
    }
    let lower = file_name.trim().to_ascii_lowercase();
    if !lower.ends_with(".xlsx")
        && !lower.ends_with(".xls")
        && !lower.ends_with(".xlsm")
        && !lower.ends_with(".xlsb")
        && !lower.ends_with(".ods")
    {
        return Err(AppError::Validation("Faqat .xlsx, .xls, .xlsm, .xlsb yoki .ods fayllari ruxsat etiladi".into()));
    }
    tauri::async_runtime::spawn_blocking(move || eduflow_import::parse_excel_bytes(&file_name, &bytes))
        .await
        .map_err(|e| AppError::Internal(format!("Excel o'qish oqimi xatosi: {}", e)))?
        .map_err(|e| AppError::ImportError(e.to_string()))
}

#[tauri::command]
pub async fn export_excel_template(path: String) -> Result<(), AppError> {
    let safe_path = validate_xlsx_output_path(&path).map_err(AppError::Validation)?;
    let path_str = safe_path.to_string_lossy().to_string();
    tauri::async_runtime::spawn_blocking(move || eduflow_export::write_import_template(&path_str))
        .await
        .map_err(|e| AppError::Internal(format!("Shablon yaratish oqimi xatosi: {}", e)))?
        .map_err(|e| AppError::ExportError(e.to_string()))
}

#[cfg(test)]
mod excel_roundtrip_tests {
    use eduflow_export::schedule_xlsx::{write_xlsx, Day, Entry, Group, Header, Pair, ScheduleDoc, Sheet};

    #[test]
    fn official_schedule_xlsx_roundtrips_with_merged_cells() {
        let doc = ScheduleDoc {
            header: Header {
                director_line: "Direktor Test".into(),
                date_line: "2026 yil".into(),
                methodist_title: "Metodist:".into(),
                methodist_name: "Test F.".into(),
            },
            sheets: vec![Sheet {
                name: "1-kurs".into(),
                groups: vec![Group {
                    title: "1-26 guruh dars jadvali".into(),
                    days: vec![Day {
                        name: "Dushanba".into(),
                        pairs: vec![
                            Pair {
                                number: 1,
                                time: None,
                                entries: vec![Entry {
                                    subject: "Ingliz tili".into(),
                                    teacher: "Artiqov F\nBozorova Z".into(),
                                    room: "201".into(),
                                }],
                            },
                            Pair {
                                number: 2,
                                time: None,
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
                        ],
                    }],
                }],
            }],
        };

        let tmp = std::env::temp_dir().join("aqlli_jadval_import_roundtrip.xlsx");
        let path_str = tmp.to_string_lossy().to_string();
        write_xlsx(&doc, &path_str).expect("write_xlsx must succeed");

        let parsed = eduflow_import::parse_excel_file(&path_str).expect("parse_excel_file must succeed");
        let _ = std::fs::remove_file(&tmp);

        assert_eq!(parsed.sheets.len(), 1);
        assert_eq!(parsed.sheets[0].name, "1-kurs");
        assert!(!parsed.sheets[0].merged_regions.is_empty(), "expected merged cells metadata");
        let rows = &parsed.sheets[0].rows;
        assert!(rows.iter().any(|r| r.iter().any(|c| c.contains("1-26 guruh dars jadvali"))));
        assert!(rows.iter().any(|r| r.iter().any(|c| c == "Ingliz tili")));
        assert!(rows.iter().any(|r| r.iter().any(|c| c.contains("Artiqov F") && c.contains("Bozorova Z"))));
        assert!(rows.iter().any(|r| r.iter().any(|c| c == "Suyunov A")));
    }

    #[test]
    fn import_template_is_readable_by_calamine() {
        let tmp = std::env::temp_dir().join("aqlli_jadval_template_test.xlsx");
        let path_str = tmp.to_string_lossy().to_string();
        eduflow_export::write_import_template(&path_str).expect("write_import_template must succeed");

        let parsed = eduflow_import::parse_excel_file(&path_str).expect("template must parse");
        let _ = std::fs::remove_file(&tmp);

        let names: Vec<&str> = parsed.sheets.iter().map(|s| s.name.as_str()).collect();
        assert_eq!(names, vec!["O'qituvchilar", "Guruhlar", "Fanlar", "Xonalar", "Darslar"]);
        assert_eq!(parsed.sheets[0].rows[1][0], "Karimov Jasur");
        assert_eq!(parsed.sheets[4].rows[1][3], "2");
    }
}
