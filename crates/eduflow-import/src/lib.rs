use std::io::Cursor;

use calamine::{open_workbook_auto_from_rs, Data, Dimensions, Range, Reader, Sheets};
use serde::{Deserialize, Serialize};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum ImportError {
    #[error("Excel faylni o'qishda xatolik: {0}")]
    ParseError(String),
    #[error("Fayl bo'sh yoki birorta ham varaq (sheet) topilmadi")]
    EmptyWorkbook,
    #[error("Faylni diskdan o'qishda xatolik: {0}")]
    IoError(String),
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct MergedRegion {
    pub start_row: usize,
    pub start_col: usize,
    pub end_row: usize,
    pub end_col: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExcelSheetData {
    pub name: String,
    pub rows: Vec<Vec<String>>,
    pub merged_regions: Vec<MergedRegion>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExcelWorkbookData {
    pub file_name: String,
    pub sheets: Vec<ExcelSheetData>,
}

pub struct ImportPipeline;

impl ImportPipeline {
    pub async fn import_file(&self) {}
}

fn format_cell(cell: &Data) -> String {
    match cell {
        Data::Empty => String::new(),
        Data::String(s) => s.replace('\r', "").trim().to_string(),
        Data::Int(i) => i.to_string(),
        Data::Float(f) => {
            if f.is_finite() && f.fract().abs() < 1e-9 && f.abs() < 1e15 {
                (*f as i64).to_string()
            } else {
                format!("{}", f)
            }
        }
        Data::Bool(b) => b.to_string(),
        Data::DateTime(dt) => dt.to_string(),
        Data::DateTimeIso(s) | Data::DurationIso(s) => s.trim().to_string(),
        Data::Error(_) => String::new(),
    }
}

fn range_to_rows(range: &Range<Data>, merge_dims: &[Dimensions]) -> (Vec<Vec<String>>, Vec<MergedRegion>) {
    let (height, width) = range.get_size();
    let Some((start_r, start_c)) = range.start() else {
        return (Vec::new(), Vec::new());
    };
    let start_r = start_r as usize;
    let start_c = start_c as usize;

    // Normalize into absolute 0-based coordinates up to max populated cell or merge end.
    let mut total_rows = start_r + height;
    let mut total_cols = start_c + width;
    for d in merge_dims {
        total_rows = total_rows.max(d.end.0 as usize + 1);
        total_cols = total_cols.max(d.end.1 as usize + 1);
    }

    // Hard safety cap so malformed huge files cannot exhaust memory.
    const MAX_ROWS: usize = 5000;
    const MAX_COLS: usize = 200;
    total_rows = total_rows.min(MAX_ROWS);
    total_cols = total_cols.min(MAX_COLS);

    let mut rows = vec![vec![String::new(); total_cols]; total_rows];

    for (r_off, row) in range.rows().enumerate() {
        let abs_r = start_r + r_off;
        if abs_r >= total_rows {
            break;
        }
        for (c_off, cell) in row.iter().enumerate() {
            let abs_c = start_c + c_off;
            if abs_c >= total_cols {
                break;
            }
            rows[abs_r][abs_c] = format_cell(cell);
        }
    }

    let mut merged_regions = Vec::with_capacity(merge_dims.len());
    for d in merge_dims {
        let r1 = d.start.0 as usize;
        let c1 = d.start.1 as usize;
        let r2 = d.end.0 as usize;
        let c2 = d.end.1 as usize;
        if r1 >= total_rows || c1 >= total_cols {
            continue;
        }
        let r2_clamped = r2.min(total_rows - 1);
        let c2_clamped = c2.min(total_cols - 1);
        merged_regions.push(MergedRegion {
            start_row: r1,
            start_col: c1,
            end_row: r2_clamped,
            end_col: c2_clamped,
        });
    }

    // Trim completely empty trailing rows and keep consistent compact output.
    while let Some(last) = rows.last() {
        if last.iter().all(|c| c.is_empty()) {
            rows.pop();
        } else {
            break;
        }
    }

    (rows, merged_regions)
}

/// Reads `.xlsx`, `.xlsm`, `.xlsb`, `.xls`, or `.ods` workbook bytes into normalized sheets + merge metadata.
pub fn parse_excel_bytes(file_name: &str, bytes: &[u8]) -> Result<ExcelWorkbookData, ImportError> {
    if bytes.is_empty() {
        return Err(ImportError::EmptyWorkbook);
    }

    let mut workbook = open_workbook_auto_from_rs(Cursor::new(bytes))
        .map_err(|e| ImportError::ParseError(e.to_string()))?;

    let sheet_names = workbook.sheet_names();
    if sheet_names.is_empty() {
        return Err(ImportError::EmptyWorkbook);
    }

    let mut sheets = Vec::with_capacity(sheet_names.len());
    for name in sheet_names {
        let range = workbook
            .worksheet_range(&name)
            .map_err(|e| ImportError::ParseError(format!("'{}' varag'ini o'qib bo'lmadi: {}", name, e)))?;

        let merge_dims = match &mut workbook {
            Sheets::Xlsx(xlsx) => xlsx.merge_cells_by_sheet_name(&name).unwrap_or_default(),
            _ => Vec::new(),
        };

        let (rows, merged_regions) = range_to_rows(&range, &merge_dims);
        sheets.push(ExcelSheetData {
            name,
            rows,
            merged_regions,
        });
    }

    Ok(ExcelWorkbookData {
        file_name: file_name.to_string(),
        sheets,
    })
}

pub fn parse_excel_file(path: &str) -> Result<ExcelWorkbookData, ImportError> {
    let bytes = std::fs::read(path).map_err(|e| ImportError::IoError(e.to_string()))?;
    let file_name = std::path::Path::new(path)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("jadval.xlsx");
    parse_excel_bytes(file_name, &bytes)
}
