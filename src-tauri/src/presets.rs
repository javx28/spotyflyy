//! Presets visuales integrados con 8 paletas de color y modos opacos o translúcidos.

use crate::model::{AppearanceConfig, UiMode, VisualPreset};

/// Aspecto con el que se abre Surco la primera vez y al restaurar: el cristal.
pub fn initial_appearance() -> AppearanceConfig {
    builtin_presets().swap_remove(1).appearance
}

/// Devuelve las 8 paletas visuales integradas de Surco.
pub fn builtin_presets() -> Vec<VisualPreset> {
    vec![
        VisualPreset {
            name: "Spotify Clásico".to_string(),
            builtin: true,
            appearance: AppearanceConfig::default(),
        },
        VisualPreset {
            name: "Cristal Nocturno".to_string(),
            builtin: true,
            appearance: AppearanceConfig {
                mode: UiMode::Translucent,
                translucent_opacity: 0.74,
                translucent_blur: 0.72,
                translucent_tint: [30, 30, 32],
                window_transparency: false,
                opaque_bg: [18, 18, 18],
                accent_color: [30, 215, 96],
                panel_opacity: 0.74,
            },
        },
        VisualPreset {
            name: "Vino y Terciopelo".to_string(),
            builtin: true,
            appearance: AppearanceConfig {
                mode: UiMode::DarkOpaque,
                translucent_opacity: 0.80,
                translucent_blur: 0.65,
                translucent_tint: [34, 16, 24],
                window_transparency: false,
                opaque_bg: [27, 16, 21],
                accent_color: [244, 63, 94],
                panel_opacity: 1.0,
            },
        },
        VisualPreset {
            name: "Ciber Cian".to_string(),
            builtin: true,
            appearance: AppearanceConfig {
                mode: UiMode::Translucent,
                translucent_opacity: 0.72,
                translucent_blur: 0.82,
                translucent_tint: [13, 27, 42],
                window_transparency: false,
                opaque_bg: [13, 22, 34],
                accent_color: [56, 189, 248],
                panel_opacity: 0.72,
            },
        },
        VisualPreset {
            name: "Ámbar Analógico".to_string(),
            builtin: true,
            appearance: AppearanceConfig {
                mode: UiMode::Translucent,
                translucent_opacity: 0.78,
                translucent_blur: 0.64,
                translucent_tint: [36, 26, 21],
                window_transparency: false,
                opaque_bg: [24, 18, 15],
                accent_color: [245, 158, 11],
                panel_opacity: 0.78,
            },
        },
        VisualPreset {
            name: "Amatista Loft".to_string(),
            builtin: true,
            appearance: AppearanceConfig {
                mode: UiMode::DarkOpaque,
                translucent_opacity: 0.78,
                translucent_blur: 0.70,
                translucent_tint: [26, 20, 40],
                window_transparency: false,
                opaque_bg: [22, 18, 33],
                accent_color: [168, 85, 247],
                panel_opacity: 1.0,
            },
        },
        VisualPreset {
            name: "Hielo Transparente".to_string(),
            builtin: true,
            appearance: AppearanceConfig {
                mode: UiMode::Translucent,
                translucent_opacity: 0.56,
                translucent_blur: 0.90,
                translucent_tint: [24, 36, 51],
                window_transparency: true,
                opaque_bg: [18, 26, 36],
                accent_color: [96, 165, 250],
                panel_opacity: 0.56,
            },
        },
        VisualPreset {
            name: "OLED Monocromo".to_string(),
            builtin: true,
            appearance: AppearanceConfig {
                mode: UiMode::DarkOpaque,
                translucent_opacity: 0.78,
                translucent_blur: 0.60,
                translucent_tint: [12, 12, 16],
                window_transparency: false,
                opaque_bg: [8, 8, 10],
                accent_color: [244, 244, 245],
                panel_opacity: 1.0,
            },
        },
    ]
}
