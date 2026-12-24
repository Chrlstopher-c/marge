//! Les réglages, dans un JSON lisible : ~/.config/dev.marge.notes/settings.json

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Serialize, Deserialize, Clone)]
#[serde(default, rename_all = "camelCase")]
pub struct Settings {
    pub notes_dir: String,
    pub theme: String,
    pub font: String,
    pub font_size: u8,
    pub ruled: bool,
    pub margin_notes: bool,
    pub animations: bool,
    pub spelling: bool,
    pub grammar: bool,
    pub autocorrect: bool,
    pub lang: String,
    pub light_mode: bool,
    pub pen_width: f32,
    pub pressure: f32,
    pub paper: String,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            notes_dir: String::new(),
            theme: "auto".into(),
            font: "serif".into(),
            font_size: 17,
            ruled: true,
            margin_notes: true,
            animations: true,
            spelling: true,
            grammar: true,
            autocorrect: true,
            lang: "auto".into(),
            light_mode: false,
            pen_width: 2.5,
            pressure: 1.0,
            paper: "ruled".into(),
        }
    }
}

/// Moins de 6 Go de RAM : on démarre en mode léger (pas de LanguageTool).
fn small_machine() -> bool {
    let info = fs::read_to_string("/proc/meminfo").unwrap_or_default();
    let total = info.lines().find_map(|l| l.strip_prefix("MemTotal:")?.split_whitespace().next()?.parse::<u64>().ok());
    total.is_some_and(|kb| kb < 6_000_000)
}

pub fn load(file: &Path, home: &Path) -> Settings {
    let saved = fs::read_to_string(file).ok().and_then(|s| serde_json::from_str::<Settings>(&s).ok());
    let mut settings = saved.unwrap_or_else(|| Settings { light_mode: small_machine(), ..Settings::default() });
    if settings.notes_dir.is_empty() {
        settings.notes_dir = home.join("Notes").display().to_string();
    }
    if let Ok(dir) = std::env::var("MARGE_DIR") {
        settings.notes_dir = dir;
    }
    settings
}

pub fn save(file: &PathBuf, settings: &Settings) -> Result<(), String> {
    if let Some(dir) = file.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let json = serde_json::to_string_pretty(settings).map_err(|e| e.to_string())?;
    fs::write(file, json).map_err(|e| e.to_string())
}
