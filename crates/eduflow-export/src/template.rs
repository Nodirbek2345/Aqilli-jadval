use rust_xlsxwriter::{Color, Format, FormatAlign, FormatBorder, Workbook, XlsxError};

pub fn write_import_template(path: &str) -> Result<(), XlsxError> {
    let mut wb = Workbook::new();

    let header_fmt = Format::new()
        .set_bold()
        .set_background_color(Color::RGB(0x059669))
        .set_font_color(Color::White)
        .set_align(FormatAlign::Center)
        .set_align(FormatAlign::VerticalCenter)
        .set_border(FormatBorder::Thin);

    let cell_fmt = Format::new()
        .set_border(FormatBorder::Thin)
        .set_align(FormatAlign::VerticalCenter);

    // 1. O'qituvchilar
    let ws = wb.add_worksheet();
    ws.set_name("O'qituvchilar")?;
    let t_headers = ["Ism-familiya", "Telefon", "Email", "Max para/hafta"];
    for (c, h) in t_headers.iter().enumerate() {
        ws.write_string_with_format(0, c as u16, *h, &header_fmt)?;
        ws.set_column_width(c as u16, if c == 0 { 28 } else { 18 })?;
    }
    ws.write_string_with_format(1, 0, "Karimov Jasur", &cell_fmt)?;
    ws.write_string_with_format(1, 1, "+998 90 123 45 67", &cell_fmt)?;
    ws.write_string_with_format(1, 2, "karimov@example.com", &cell_fmt)?;
    ws.write_number_with_format(1, 3, 18, &cell_fmt)?;

    // 2. Guruhlar
    let ws = wb.add_worksheet();
    ws.set_name("Guruhlar")?;
    let g_headers = ["Guruh nomi", "O'quvchilar soni", "Kurs", "Smena"];
    for (c, h) in g_headers.iter().enumerate() {
        ws.write_string_with_format(0, c as u16, *h, &header_fmt)?;
        ws.set_column_width(c as u16, 18)?;
    }
    ws.write_string_with_format(1, 0, "1-26", &cell_fmt)?;
    ws.write_number_with_format(1, 1, 25, &cell_fmt)?;
    ws.write_number_with_format(1, 2, 1, &cell_fmt)?;
    ws.write_number_with_format(1, 3, 1, &cell_fmt)?;

    // 3. Fanlar
    let ws = wb.add_worksheet();
    ws.set_name("Fanlar")?;
    let s_headers = ["Fan nomi", "Qisqa nom", "Haftalik para", "Turi"];
    for (c, h) in s_headers.iter().enumerate() {
        ws.write_string_with_format(0, c as u16, *h, &header_fmt)?;
        ws.set_column_width(c as u16, if c == 0 { 26 } else { 16 })?;
    }
    ws.write_string_with_format(1, 0, "Informatika", &cell_fmt)?;
    ws.write_string_with_format(1, 1, "Inf", &cell_fmt)?;
    ws.write_number_with_format(1, 2, 2, &cell_fmt)?;
    ws.write_string_with_format(1, 3, "academic", &cell_fmt)?;

    // 4. Xonalar
    let ws = wb.add_worksheet();
    ws.set_name("Xonalar")?;
    let r_headers = ["Xona nomi", "Sig'imi", "Bino", "Turi"];
    for (c, h) in r_headers.iter().enumerate() {
        ws.write_string_with_format(0, c as u16, *h, &header_fmt)?;
        ws.set_column_width(c as u16, 16)?;
    }
    ws.write_string_with_format(1, 0, "101", &cell_fmt)?;
    ws.write_number_with_format(1, 1, 30, &cell_fmt)?;
    ws.write_string_with_format(1, 2, "Asosiy", &cell_fmt)?;
    ws.write_string_with_format(1, 3, "classroom", &cell_fmt)?;

    // 5. Darslar (Yuklama)
    let ws = wb.add_worksheet();
    ws.set_name("Darslar")?;
    let l_headers = ["Guruh", "Fan", "O'qituvchi", "Haftalik para"];
    for (c, h) in l_headers.iter().enumerate() {
        ws.write_string_with_format(0, c as u16, *h, &header_fmt)?;
        ws.set_column_width(c as u16, if c == 0 { 16 } else { 24 })?;
    }
    ws.write_string_with_format(1, 0, "1-26", &cell_fmt)?;
    ws.write_string_with_format(1, 1, "Informatika", &cell_fmt)?;
    ws.write_string_with_format(1, 2, "Karimov Jasur", &cell_fmt)?;
    ws.write_number_with_format(1, 3, 2, &cell_fmt)?;

    wb.save(path)
}
