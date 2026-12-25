use serde::Deserialize;
use tauri::{State, Theme, WebviewWindow};
use uuid::Uuid;
use crate::state::AppState;
use crate::error::AppError;
use eduflow_domain::entities::setting::Setting;
use eduflow_database::repositories::settings_repo::SettingsRepository;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct WindowThemePalette {
    pub is_dark: bool,
    pub caption_rgb: (u8, u8, u8),
    pub text_rgb: (u8, u8, u8),
    pub border_rgb: (u8, u8, u8),
}

pub fn window_theme_palette(theme: &str) -> WindowThemePalette {
    match theme {
        "dark" => WindowThemePalette {
            is_dark: true,
            // Matches --glass-canvas smoked slate (#2b343e .. #1d242c)
            caption_rgb: (0x23, 0x2B, 0x34),
            text_rgb: (0xF4, 0xF8, 0xFC),
            border_rgb: (0x43, 0x54, 0x66),
        },
        "crystal" => WindowThemePalette {
            is_dark: false,
            // Matches --glass-canvas liquid optical crystal (#d8e5ef .. #c0d2e1)
            caption_rgb: (0xC6, 0xD7, 0xE5),
            text_rgb: (0x0C, 0x1C, 0x2B),
            border_rgb: (0x88, 0xA4, 0xBC),
        },
        _ => WindowThemePalette {
            is_dark: false,
            // Matches --glass-canvas frosted ice glass (#d7e2ee .. #e7eef6)
            caption_rgb: (0xDE, 0xE8, 0xF2),
            text_rgb: (0x0F, 0x17, 0x2A),
            border_rgb: (0xBD, 0xCE, 0xDF),
        },
    }
}

#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
pub const fn rgb_to_colorref(rgb: (u8, u8, u8)) -> u32 {
    (rgb.0 as u32) | ((rgb.1 as u32) << 8) | ((rgb.2 as u32) << 16)
}

pub fn normalize_theme_name(theme: &str) -> &'static str {
    match theme {
        "dark" => "dark",
        "crystal" => "crystal",
        _ => "light",
    }
}

pub fn apply_window_theme_native(window: &WebviewWindow, theme: &str) {
    let palette = window_theme_palette(theme);
    let tauri_theme = if palette.is_dark {
        Theme::Dark
    } else {
        Theme::Light
    };
    if let Err(e) = window.set_theme(Some(tauri_theme)) {
        tracing::warn!("window.set_theme failed: {e}");
    }

    #[cfg(target_os = "windows")]
    {
        use std::ffi::c_void;

        #[link(name = "dwmapi")]
        extern "system" {
            fn DwmSetWindowAttribute(
                hwnd: *mut c_void,
                dw_attribute: u32,
                pv_attribute: *const c_void,
                cb_attribute: u32,
            ) -> i32;
        }

        const DWMWA_USE_IMMERSIVE_DARK_MODE_BEFORE_20H1: u32 = 19;
        const DWMWA_USE_IMMERSIVE_DARK_MODE: u32 = 20;
        const DWMWA_BORDER_COLOR: u32 = 34;
        const DWMWA_CAPTION_COLOR: u32 = 35;
        const DWMWA_TEXT_COLOR: u32 = 36;

        if let Ok(hwnd) = window.hwnd() {
            let raw_hwnd = hwnd.0 as *mut c_void;
            let dark_flag: i32 = if palette.is_dark { 1 } else { 0 };
            let caption = rgb_to_colorref(palette.caption_rgb);
            let text = rgb_to_colorref(palette.text_rgb);
            let border = rgb_to_colorref(palette.border_rgb);

            unsafe {
                let hr = DwmSetWindowAttribute(
                    raw_hwnd,
                    DWMWA_USE_IMMERSIVE_DARK_MODE,
                    &dark_flag as *const i32 as *const c_void,
                    std::mem::size_of::<i32>() as u32,
                );
                if hr != 0 {
                    let _ = DwmSetWindowAttribute(
                        raw_hwnd,
                        DWMWA_USE_IMMERSIVE_DARK_MODE_BEFORE_20H1,
                        &dark_flag as *const i32 as *const c_void,
                        std::mem::size_of::<i32>() as u32,
                    );
                }
                let _ = DwmSetWindowAttribute(
                    raw_hwnd,
                    DWMWA_CAPTION_COLOR,
                    &caption as *const u32 as *const c_void,
                    std::mem::size_of::<u32>() as u32,
                );
                let _ = DwmSetWindowAttribute(
                    raw_hwnd,
                    DWMWA_TEXT_COLOR,
                    &text as *const u32 as *const c_void,
                    std::mem::size_of::<u32>() as u32,
                );
                let _ = DwmSetWindowAttribute(
                    raw_hwnd,
                    DWMWA_BORDER_COLOR,
                    &border as *const u32 as *const c_void,
                    std::mem::size_of::<u32>() as u32,
                );
            }
        }
    }
}

pub fn load_saved_window_theme(app_data_dir: &std::path::Path) -> &'static str {
    let path = app_data_dir.join("window-theme.txt");
    match std::fs::read_to_string(path) {
        Ok(raw) => normalize_theme_name(raw.trim()),
        Err(_) => "light",
    }
}

#[tauri::command]
pub async fn set_window_theme(
    theme: String,
    window: WebviewWindow,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    let normalized = normalize_theme_name(theme.trim());
    apply_window_theme_native(&window, normalized);
    let _ = std::fs::write(state.app_data_dir.join("window-theme.txt"), normalized);
    Ok(())
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateSettingRequest {
    pub value: String,
}

#[tauri::command]
pub async fn get_settings(
    institution_id: Uuid,
    state: State<'_, AppState>,
) -> Result<Vec<Setting>, AppError> {
    SettingsRepository::new(&state.pool).list_by_institution(institution_id).await.map_err(Into::into)
}

#[tauri::command]
pub async fn update_setting(
    id: Uuid,
    request: UpdateSettingRequest,
    state: State<'_, AppState>,
) -> Result<Setting, AppError> {
    let mut setting = SettingsRepository::new(&state.pool).get_by_id(id)
        .await?
        .ok_or_else(|| AppError::not_found("Setting not found"))?;
        
    setting.value = request.value;
    setting.updated_at = chrono::Utc::now();
    
    SettingsRepository::new(&state.pool).update(&setting).await?;
    Ok(setting)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_window_theme_palette_and_colorref() {
        assert_eq!(rgb_to_colorref((0xC6, 0xD7, 0xE5)), 0x00E5_D7C6);
        assert_eq!(window_theme_palette("dark").is_dark, true);
        assert_eq!(window_theme_palette("light").is_dark, false);
        assert_eq!(window_theme_palette("crystal").is_dark, false);
        assert_ne!(
            window_theme_palette("light").caption_rgb,
            window_theme_palette("crystal").caption_rgb
        );
        assert_eq!(normalize_theme_name("unknown"), "light");
    }
}
