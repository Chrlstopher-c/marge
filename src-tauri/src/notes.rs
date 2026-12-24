use serde::Serialize;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Mutex, RwLock};
use std::time::UNIX_EPOCH;
use std::collections::HashMap;
use base64::Engine;

use crate::summary::{self, Note};

const EXTENSIONS: [&str; 5] = ["md", "markdown", "txt", "html", "htm"];

/// Dossiers réservés : ils ne sont pas des carnets.
const RESERVED: [&str; 2] = ["dessins", "exports"];

pub struct Store {
    root: RwLock<PathBuf>,
    /// Résumés déjà calculés : on ne relit que les fichiers modifiés.
    cache: Mutex<HashMap<PathBuf, (u64, Note, String)>>,
}

#[derive(Serialize)]
pub struct Library {
    notebooks: Vec<String>,
    notes: Vec<Note>,
}

#[derive(Serialize)]
pub struct Doc {
    content: String,
    modified: u64,
}

#[derive(Serialize)]
pub struct Saved {
    name: String,
    modified: u64,
}

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

/// Millisecondes depuis 1970 : assez petit pour rester exact côté JavaScript.
fn mtime(path: &Path) -> Result<u64, String> {
    let time = fs::metadata(path).and_then(|m| m.modified()).map_err(err)?;
    Ok(time.duration_since(UNIX_EPOCH).map_err(err)?.as_millis() as u64)
}

pub fn render(content: &str) -> String {
    let mut options = comrak::Options::default();
    options.extension.table = true;
    options.extension.tasklist = true;
    options.extension.strikethrough = true;
    options.extension.autolink = true;
    options.extension.footnotes = true;
    comrak::markdown_to_html(content, &options)
}

fn valid_part(part: &str) -> bool {
    !part.is_empty() && !part.starts_with('.') && !part.contains(['/', '\\', '\0'])
}

fn is_drawing_id(id: &str) -> bool {
    !id.is_empty() && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

fn file_parts(path: &Path) -> (String, String) {
    let part = |p: Option<&std::ffi::OsStr>| p.unwrap_or_default().to_string_lossy().into_owned();
    (part(path.file_stem()), part(path.extension()))
}

/// Premier nom libre : note.md, note-2.md, note-3.md…
fn free(dir: &Path, stem: &str, ext: &str) -> PathBuf {
    let mut path = dir.join(format!("{stem}.{ext}"));
    let mut n = 2;
    while path.exists() {
        path = dir.join(format!("{stem}-{n}.{ext}"));
        n += 1;
    }
    path
}

fn atomic_write(path: &Path, content: &str) -> Result<(), String> {
    // Un lien symbolique vers une note ailleurs doit rester un lien.
    let target = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    let tmp = target.with_file_name(format!(".{}.tmp", target.file_name().unwrap_or_default().to_string_lossy()));
    let mut file = fs::File::create(&tmp).map_err(err)?;
    file.write_all(content.as_bytes()).map_err(err)?;
    if let Ok(meta) = fs::metadata(&target) {
        file.set_permissions(meta.permissions()).map_err(err)?;
    }
    file.sync_all().map_err(err)?;
    fs::rename(&tmp, &target).map_err(err)
}

impl Store {
    pub fn open(root: PathBuf) -> std::io::Result<Self> {
        fs::create_dir_all(&root)?;
        Ok(Self { root: RwLock::new(root), cache: Mutex::default() })
    }

    pub fn set_root(&self, root: PathBuf) -> Result<(), String> {
        fs::create_dir_all(&root).map_err(err)?;
        *self.root.write().map_err(err)? = root;
        Ok(())
    }

    fn root(&self) -> PathBuf {
        self.root.read().map(|r| r.clone()).unwrap_or_default()
    }

    fn notebook_dir(&self, notebook: &str) -> Result<PathBuf, String> {
        if notebook.is_empty() {
            return Ok(self.root());
        }
        if !valid_part(notebook) || RESERVED.contains(&notebook) {
            return Err(format!("Nom de carnet refusé : {notebook}"));
        }
        Ok(self.root().join(notebook))
    }

    /// Un nom de note est « fichier » ou « carnet/fichier » : jamais plus profond, jamais caché.
    fn path(&self, name: &str) -> Result<PathBuf, String> {
        let (notebook, file) = name.split_once('/').unwrap_or(("", name));
        let ext = Path::new(file).extension().and_then(|e| e.to_str()).unwrap_or("");
        if !valid_part(file) || !EXTENSIONS.contains(&ext.to_lowercase().as_str()) {
            return Err(format!("Nom refusé : {name} (.md, .txt ou .html)"));
        }
        Ok(self.notebook_dir(notebook)?.join(file))
    }

    fn name_of(&self, path: &Path) -> String {
        let root = self.root();
        path.strip_prefix(&root).unwrap_or(path).to_string_lossy().into_owned()
    }

    fn scan(&self, notebook: &str, query: &str, notes: &mut Vec<Note>) -> Result<(), String> {
        let mut cache = self.cache.lock().map_err(err)?;
        for entry in fs::read_dir(self.notebook_dir(notebook)?).map_err(err)?.flatten() {
            let Ok(file) = entry.file_name().into_string() else { continue };
            let name = if notebook.is_empty() { file } else { format!("{notebook}/{file}") };
            let Ok(path) = self.path(&name) else { continue };
            let Ok(modified) = mtime(&path) else { continue };
            if cache.get(&path).is_none_or(|c| c.0 != modified) {
                let Ok(content) = fs::read_to_string(&path) else { continue };
                let haystack = format!("{name}\n{content}").to_lowercase();
                cache.insert(path.clone(), (modified, summary::of(&name, &content, modified), haystack));
            }
            let (_, note, haystack) = &cache[&path];
            if query.split_whitespace().all(|word| haystack.contains(word)) {
                notes.push(note.clone());
            }
        }
        Ok(())
    }

    pub fn list(&self, query: &str) -> Result<Library, String> {
        let query = query.to_lowercase();
        let mut notebooks: Vec<String> = fs::read_dir(self.root())
            .map_err(err)?
            .flatten()
            .filter(|e| e.path().is_dir())
            .filter_map(|e| e.file_name().into_string().ok())
            .filter(|n| valid_part(n) && !RESERVED.contains(&n.as_str()))
            .collect();
        notebooks.sort_by_key(|n| n.to_lowercase());
        let mut notes = Vec::new();
        self.scan("", &query, &mut notes)?;
        for notebook in &notebooks {
            self.scan(notebook, &query, &mut notes)?;
        }
        notes.sort_by(|a, b| b.modified.cmp(&a.modified).then_with(|| a.name.cmp(&b.name)));
        Ok(Library { notebooks, notes })
    }

    pub fn read(&self, name: &str) -> Result<Doc, String> {
        let path = self.path(name)?;
        let content = fs::read_to_string(&path).map_err(|e| format!("{name} : {e}"))?;
        Ok(Doc { content, modified: mtime(&path)? })
    }

    pub fn create(&self, notebook: &str, content: &str) -> Result<String, String> {
        let path = free(&self.notebook_dir(notebook)?, "note", "md");
        let mut file = fs::OpenOptions::new().write(true).create_new(true).open(&path).map_err(err)?;
        file.write_all(content.as_bytes()).map_err(err)?;
        Ok(self.name_of(&path))
    }

    pub fn create_notebook(&self, notebook: &str) -> Result<(), String> {
        if notebook.is_empty() {
            return Err("Donne un nom au carnet".into());
        }
        fs::create_dir(self.notebook_dir(notebook)?).map_err(|e| format!("{notebook} : {e}"))
    }

    /// Écriture atomique. Si le fichier a changé sur disque depuis la lecture,
    /// on écrit une copie au lieu d'écraser la version de l'autre.
    pub fn write(&self, name: &str, content: &str, modified: u64) -> Result<Saved, String> {
        let mut path = self.path(name)?;
        if path.exists() && mtime(&path)? != modified && fs::read_to_string(&path).map_err(err)? != content {
            let (stem, ext) = file_parts(&path);
            path = free(path.parent().unwrap_or(&self.root()), &format!("{stem}-conflit"), &ext);
        }
        atomic_write(&path, content)?;
        Ok(Saved { name: self.name_of(&path), modified: mtime(&path)? })
    }

    pub fn rename(&self, name: &str, to: &str) -> Result<String, String> {
        let to = if Path::new(to).extension().is_some() { to.to_string() } else { format!("{to}.md") };
        let (from, target) = (self.path(name)?, self.path(&to)?);
        if target.exists() {
            return Err(format!("{to} existe déjà"));
        }
        fs::rename(&from, &target).map_err(err)?;
        // Les liens vers les dessins sont relatifs : ils suivent la profondeur de la note.
        if name.contains('/') != to.contains('/') {
            let content = fs::read_to_string(&target).map_err(err)?;
            let fixed = if to.contains('/') {
                content.replace("](dessins/", "](../dessins/")
            } else {
                content.replace("](../dessins/", "](dessins/")
            };
            atomic_write(&target, &fixed)?;
        }
        Ok(to)
    }

    /// Déplace dans .trash en gardant le carnet, et retourne de quoi annuler.
    pub fn trash(&self, name: &str) -> Result<String, String> {
        let path = self.path(name)?;
        let (notebook, _) = name.split_once('/').unwrap_or(("", name));
        let bin = self.root().join(".trash").join(notebook);
        fs::create_dir_all(&bin).map_err(err)?;
        let (stem, ext) = file_parts(&path);
        let target = free(&bin, &stem, &ext);
        fs::rename(&path, &target).map_err(err)?;
        let root = self.root().join(".trash");
        Ok(target.strip_prefix(&root).unwrap_or(&target).to_string_lossy().into_owned())
    }

    /// Chemin d'une note dans la corbeille : mêmes règles que pour une note.
    fn trashed(&self, id: &str) -> Result<PathBuf, String> {
        self.path(id)?;
        Ok(self.root().join(".trash").join(id))
    }

    pub fn list_trash(&self) -> Result<Vec<Note>, String> {
        let bin = self.root().join(".trash");
        let mut notes = Vec::new();
        let mut folders = vec![String::new()];
        folders.extend(
            fs::read_dir(&bin)
                .into_iter()
                .flatten()
                .flatten()
                .filter(|e| e.path().is_dir())
                .filter_map(|e| e.file_name().into_string().ok()),
        );
        for folder in folders {
            for entry in fs::read_dir(bin.join(&folder)).into_iter().flatten().flatten() {
                let Ok(file) = entry.file_name().into_string() else { continue };
                let id = if folder.is_empty() { file } else { format!("{folder}/{file}") };
                let Ok(path) = self.trashed(&id) else { continue };
                let (Ok(content), Ok(modified)) = (fs::read_to_string(&path), mtime(&path)) else { continue };
                notes.push(summary::of(&id, &content, modified));
            }
        }
        notes.sort_by(|a, b| b.modified.cmp(&a.modified).then_with(|| a.name.cmp(&b.name)));
        Ok(notes)
    }

    pub fn restore(&self, id: &str) -> Result<String, String> {
        let source = self.trashed(id)?;
        let (notebook, _) = id.split_once('/').unwrap_or(("", id));
        let dir = self.notebook_dir(notebook)?;
        fs::create_dir_all(&dir).map_err(err)?;
        let (stem, ext) = file_parts(&source);
        let target = free(&dir, &stem, &ext);
        fs::rename(&source, &target).map_err(err)?;
        Ok(self.name_of(&target))
    }

    /// « note-3.md » prend le nom de son titre. Un fichier nommé à la main ne bouge jamais.
    pub fn retitle(&self, name: &str) -> Result<String, String> {
        let path = self.path(name)?;
        let (stem, ext) = file_parts(&path);
        let is_default = stem == "note" || stem.strip_prefix("note-").is_some_and(|n| n.parse::<u32>().is_ok());
        if !is_default {
            return Ok(name.to_string());
        }
        let slug = summary::slug(&fs::read_to_string(&path).map_err(err)?);
        if slug.is_empty() || slug == stem {
            return Ok(name.to_string());
        }
        let target = free(path.parent().unwrap_or(&self.root()), &slug, &ext);
        fs::rename(&path, &target).map_err(err)?;
        Ok(self.name_of(&target))
    }

    fn drawing_path(&self, id: &str) -> Result<PathBuf, String> {
        if !is_drawing_id(id) {
            return Err(format!("Dessin refusé : {id}"));
        }
        Ok(self.root().join("dessins").join(format!("{id}.svg")))
    }

    pub fn save_drawing(&self, id: &str, svg: &str) -> Result<(), String> {
        let path = self.drawing_path(id)?;
        fs::create_dir_all(self.root().join("dessins")).map_err(err)?;
        atomic_write(&path, svg)
    }

    pub fn read_drawing(&self, id: &str) -> Result<String, String> {
        fs::read_to_string(self.drawing_path(id)?).map_err(|e| format!("Dessin {id} : {e}"))
    }

    /// Le Markdown en HTML, dessins intégrés pour que l'aperçu et l'export soient autonomes.
    pub fn render(&self, content: &str) -> String {
        let mut html = render(content);
        for prefix in ["dessins/", "../dessins/"] {
            let marker = format!("src=\"{prefix}");
            while let Some(at) = html.find(&marker) {
                let from = at + 5;
                let Some(len) = html[from..].find('"') else { break };
                let id = html[from + prefix.len()..from + len].trim_end_matches(".svg").to_string();
                let data = self.read_drawing(&id).map(|svg| base64::engine::general_purpose::STANDARD.encode(svg));
                let url = data.map(|d| format!("data:image/svg+xml;base64,{d}")).unwrap_or_default();
                html.replace_range(from..from + len, &url);
            }
        }
        html
    }

    pub fn export(&self, name: &str, format: &str) -> Result<String, String> {
        let source = self.path(name)?;
        if !["html", "docx", "pdf"].contains(&format) {
            return Err(format!("Format inconnu : {format}"));
        }
        let dir = self.root().join("exports");
        fs::create_dir_all(&dir).map_err(err)?;
        let target = free(&dir, &file_parts(&source).0, format);
        let content = fs::read_to_string(&source).map_err(err)?;
        let is_html = name.to_lowercase().ends_with(".html") || name.to_lowercase().ends_with(".htm");
        let body = if is_html { content } else { format!("<!doctype html>\n<meta charset=\"utf-8\">\n{}", self.render(&content)) };
        if format == "html" {
            fs::write(&target, body).map_err(err)?;
            return Ok(target.display().to_string());
        }
        // pandoc lit le HTML déjà autonome : les dessins suivent sans accès au disque.
        let mut pandoc = Command::new("pandoc");
        pandoc.args(["--from", "html", "--sandbox", "-o"]).arg(&target).stdin(std::process::Stdio::piped());
        if format == "pdf" {
            pandoc.arg("--pdf-engine=typst");
        }
        let mut child = pandoc
            .stderr(std::process::Stdio::piped())
            .spawn()
            .map_err(|e| format!("pandoc introuvable ({e}) : sudo pacman -S pandoc-cli typst"))?;
        child.stdin.take().ok_or("pandoc sans entrée")?.write_all(body.as_bytes()).map_err(err)?;
        let out = child.wait_with_output().map_err(err)?;
        if !out.status.success() {
            return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
        }
        Ok(target.display().to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn store() -> (tempfile::TempDir, Store) {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::open(dir.path().into()).unwrap();
        (dir, store)
    }

    #[test]
    fn refuse_les_chemins() {
        let (_dir, store) = store();
        for name in ["../x.md", "/etc/passwd", ".cache.md", "a.sh"] {
            assert!(store.read(name).is_err(), "{name}");
        }
    }

    #[test]
    fn ne_jamais_ecraser_une_modification_externe() {
        let (dir, store) = store();
        let name = store.create("", "").unwrap();
        fs::write(dir.path().join(&name), "externe").unwrap();
        let saved = store.write(&name, "la mienne", 0).unwrap();
        assert_eq!(saved.name, "note-conflit.md");
        assert_eq!(fs::read_to_string(dir.path().join(&name)).unwrap(), "externe");
    }

    #[test]
    fn corbeille_et_renommage_sans_ecrasement() {
        let (dir, store) = store();
        let a = store.create("", "").unwrap();
        let b = store.create("", "").unwrap();
        assert!(store.rename(&a, &b).is_err());
        let id = store.trash(&a).unwrap();
        assert!(dir.path().join(".trash").join(&id).exists());
        assert_eq!(store.list_trash().unwrap().len(), 1);
        assert_eq!(store.restore(&id).unwrap(), a);
        assert!(store.restore("../x.md").is_err());
    }

    #[test]
    fn le_markdown_ne_laisse_pas_passer_de_script() {
        assert!(!render("<script>alert(1)</script>\n\n[x](javascript:alert(1))").contains("alert(1)</script>"));
        assert!(!render("[x](javascript:alert(1))").contains("javascript:"));
    }

    #[test]
    fn carnets_etiquettes_et_dessins() {
        let (_dir, store) = store();
        store.create_notebook("cours").unwrap();
        assert!(store.create_notebook("dessins").is_err());
        let name = store.create("", "").unwrap();
        store.save_drawing("d-1", "<svg/>").unwrap();
        store.write(&name, "# Titre #Idée\n![x](dessins/d-1.svg)", store.read(&name).unwrap().modified).unwrap();
        let moved = store.rename(&name, &format!("cours/{name}")).unwrap();
        let library = store.list("titre").unwrap();
        assert_eq!(library.notes[0].tags, ["idée"]);
        assert_eq!(library.notes[0].notebook, "cours");
        assert_eq!(library.notes[0].drawing.as_deref(), Some("d-1"));
        assert!(store.read(&moved).unwrap().content.contains("](../dessins/d-1.svg)"));
        assert!(store.render("![x](../dessins/d-1.svg)").contains("data:image/svg+xml;base64,"));
    }

    #[test]
    fn le_fichier_prend_le_nom_du_titre_une_seule_fois() {
        let (_dir, store) = store();
        let a = store.create("", "# Idées du mardi !\ntexte").unwrap();
        assert_eq!(store.retitle(&a).unwrap(), "idées-du-mardi.md");
        let b = store.create("", "# Idées du mardi\n").unwrap();
        assert_eq!(store.retitle(&b).unwrap(), "idées-du-mardi-2.md");
        assert_eq!(store.retitle("idées-du-mardi.md").unwrap(), "idées-du-mardi.md");
    }
}
