mod config;
mod grammar;
mod mask;
mod notes;
mod spell;
mod summary;
#[cfg(target_os = "linux")]
mod tablet;

use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{Manager, RunEvent, State};

use config::Settings;
use grammar::Grammar;
use mask::{Issue, Lang};
use notes::{Doc, Library, Saved, Store};
use spell::Speller;
use summary::Note;

type Result<T> = std::result::Result<T, String>;

struct Config {
    file: PathBuf,
    current: Mutex<Settings>,
}

#[tauri::command]
fn get_settings(config: State<Config>) -> Result<Settings> {
    Ok(config.current.lock().map_err(|e| e.to_string())?.clone())
}

#[tauri::command]
fn set_settings(config: State<Config>, store: State<Store>, grammar: State<Grammar>, settings: Settings) -> Result<()> {
    let mut current = config.current.lock().map_err(|e| e.to_string())?;
    if settings.notes_dir != current.notes_dir {
        let dir = PathBuf::from(&settings.notes_dir);
        if !dir.is_absolute() {
            return Err("Le dossier des notes doit être un chemin complet (/home/…)".into());
        }
        store.set_root(dir)?;
    }
    if !settings.grammar || settings.light_mode {
        grammar.stop();
    }
    config::save(&config.file, &settings)?;
    *current = settings;
    Ok(())
}

#[tauri::command(async)]
fn list_notes(store: State<Store>, query: String) -> Result<Library> {
    store.list(&query)
}

#[tauri::command]
fn read_note(store: State<Store>, name: String) -> Result<Doc> {
    store.read(&name)
}

#[tauri::command]
fn create_note(store: State<Store>, notebook: String, content: String) -> Result<String> {
    store.create(&notebook, &content)
}

#[tauri::command]
fn create_notebook(store: State<Store>, name: String) -> Result<()> {
    store.create_notebook(&name)
}

#[tauri::command]
fn save_drawing(store: State<Store>, id: String, svg: String) -> Result<()> {
    store.save_drawing(&id, &svg)
}

#[tauri::command]
fn read_drawing(store: State<Store>, id: String) -> Result<String> {
    store.read_drawing(&id)
}

#[tauri::command]
fn write_note(store: State<Store>, name: String, content: String, modified: u64) -> Result<Saved> {
    store.write(&name, &content, modified)
}

#[tauri::command]
fn rename_note(store: State<Store>, name: String, to: String) -> Result<String> {
    store.rename(&name, &to)
}

#[tauri::command]
fn trash_note(store: State<Store>, name: String) -> Result<String> {
    store.trash(&name)
}

#[tauri::command]
fn list_trash(store: State<Store>) -> Result<Vec<Note>> {
    store.list_trash()
}

#[tauri::command]
fn restore_note(store: State<Store>, id: String) -> Result<String> {
    store.restore(&id)
}

#[tauri::command]
fn retitle_note(store: State<Store>, name: String) -> Result<String> {
    store.retitle(&name)
}

#[tauri::command]
fn render_markdown(store: State<Store>, content: String) -> String {
    store.render(&content)
}

#[tauri::command(async)]
fn export_note(store: State<Store>, name: String, format: String) -> Result<String> {
    store.export(&name, &format)
}

#[tauri::command(async)]
fn check_spelling(speller: State<Speller>, text: String, lang: Lang, html: bool) -> Result<Vec<Issue>> {
    speller.check(&text, lang, html)
}

#[tauri::command(async)]
fn check_grammar(grammar: State<Grammar>, text: String, lang: Lang, html: bool) -> Result<Vec<Issue>> {
    grammar.check(&text, lang, html)
}

#[tauri::command]
fn add_word(speller: State<Speller>, word: String) -> Result<()> {
    speller.add_word(&word)
}

#[tauri::command]
fn list_words(speller: State<Speller>) -> Result<Vec<String>> {
    speller.words()
}

#[tauri::command]
fn remove_word(speller: State<Speller>, word: String) -> Result<()> {
    speller.remove_word(&word)
}

#[tauri::command]
fn set_ink(active: bool) {
    #[cfg(target_os = "linux")]
    tablet::set_active(active);
    let _ = active;
}

pub fn run() {
    // WebKitGTK affiche une fenêtre blanche avec certains pilotes NVIDIA.
    if std::path::Path::new("/proc/driver/nvidia").exists() {
        std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
    }
    let app = tauri::Builder::default()
        .setup(|app| {
            let home = app.path().home_dir()?;
            let file = app.path().app_config_dir()?.join("settings.json");
            let settings = config::load(&file, &home);
            app.manage(Store::open(PathBuf::from(&settings.notes_dir))?);
            app.manage(Speller::new(app.path().app_data_dir()?.join("words.txt")));
            app.manage(Grammar::new());
            app.manage(Config { file, current: Mutex::new(settings) });
            #[cfg(target_os = "linux")]
            if let Some(window) = app.get_webview_window("main") {
                tablet::watch(&window)?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_settings, set_settings, create_notebook, save_drawing, read_drawing,
            list_notes, read_note, create_note, write_note, rename_note, trash_note,
            render_markdown, export_note, check_spelling, check_grammar, add_word,
            list_words, remove_word, set_ink,
            list_trash, restore_note, retitle_note
        ])
        .build(tauri::generate_context!())
        .expect("Marge n'a pas pu démarrer");
    app.run(|handle, event| {
        if let RunEvent::Exit = event {
            handle.state::<Grammar>().stop();
        }
    });
}
