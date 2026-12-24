//! Ce qu'on montre d'une note sans l'ouvrir : titre, aperçu, étiquettes, dessin.

use serde::Serialize;

#[derive(Serialize, Clone)]
pub struct Line {
    /// "text", "heading", "bullet", "todo", "done" ou "quote".
    pub kind: &'static str,
    pub text: String,
}

#[derive(Serialize, Clone)]
pub struct Note {
    /// Chemin relatif : « note.md » ou « carnet/note.md ».
    pub name: String,
    pub notebook: String,
    pub title: String,
    pub preview: Vec<Line>,
    pub tags: Vec<String>,
    pub drawing: Option<String>,
    pub modified: u64,
}

/// Retire la syntaxe en ligne : gras, code, liens, images, balises.
fn plain(text: &str) -> String {
    let mut out = String::new();
    let mut rest = text;
    while let Some(c) = rest.chars().next() {
        if let Some(after) = rest.strip_prefix('!').filter(|r| r.starts_with('[')) {
            if let Some(end) = after.find(')') {
                rest = &after[end + 1..];
                continue;
            }
        }
        if c == '[' {
            if let Some((label, after)) = rest[1..].split_once("](") {
                if let Some(end) = after.find(')') {
                    out.push_str(label);
                    rest = &after[end + 1..];
                    continue;
                }
            }
        }
        if c == '<' && rest[1..].starts_with(|c: char| c.is_ascii_alphabetic() || c == '/' || c == '!') {
            if let Some(end) = rest.find('>') {
                rest = &rest[end + 1..];
                continue;
            }
        }
        if !matches!(c, '*' | '`' | '~') && !rest.starts_with("__") {
            out.push(c);
        }
        rest = &rest[c.len_utf8()..];
    }
    out.trim().to_string()
}

fn line(raw: &str) -> Option<Line> {
    let raw = raw.trim();
    if raw.starts_with("```") || raw.starts_with('|') || raw.chars().all(|c| matches!(c, '-' | '=' | '*' | '_' | ' ')) {
        return None;
    }
    let prefixes: [(&str, &str); 8] = [
        ("- [ ] ", "todo"),
        ("- [x] ", "done"),
        ("- [X] ", "done"),
        ("- ", "bullet"),
        ("* ", "bullet"),
        ("+ ", "bullet"),
        ("> ", "quote"),
        ("#", "heading"),
    ];
    let (mut kind, mut rest) = prefixes
        .iter()
        .find_map(|(prefix, kind)| raw.strip_prefix(prefix).map(|rest| (*kind, rest)))
        .unwrap_or(("text", raw));
    if kind == "heading" {
        // « #idée » seul sur sa ligne est une étiquette, pas un titre.
        match rest.trim_start_matches('#').strip_prefix(' ') {
            Some(title) => rest = title,
            None => (kind, rest) = ("text", raw),
        }
    }
    let text: String = plain(rest).chars().take(120).collect();
    (!text.is_empty()).then_some(Line { kind, text })
}

/// Étiquettes : des mots précédés de #, hors des blocs de code.
fn tags(content: &str) -> Vec<String> {
    let mut fenced = false;
    let mut found: Vec<String> = Vec::new();
    for raw in content.lines() {
        if raw.trim_start().starts_with("```") {
            fenced = !fenced;
        }
        if fenced {
            continue;
        }
        found.extend(
            raw.split_whitespace()
                .filter_map(|w| w.strip_prefix('#'))
                .map(|w| w.trim_end_matches(|c: char| !c.is_alphanumeric()).to_lowercase())
                .filter(|w| w.chars().next().is_some_and(char::is_alphabetic))
                .filter(|w| w.chars().all(|c| c.is_alphanumeric() || c == '-' || c == '_')),
        );
    }
    found.sort();
    found.dedup();
    found
}

/// Identifiant du premier dessin référencé dans un texte.
fn first_drawing(content: &str) -> Option<String> {
    let rest = &content[content.find("dessins/")? + 8..];
    let id = &rest[..rest.find(".svg")?];
    (!id.is_empty() && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')).then(|| id.to_string())
}

pub fn of(name: &str, content: &str, modified: u64) -> Note {
    let mut lines = content.lines().filter_map(line);
    let (notebook, file) = name.split_once('/').unwrap_or(("", name));
    let title = lines.next().map(|l| l.text.chars().take(70).collect());
    Note {
        name: name.to_string(),
        notebook: notebook.to_string(),
        title: title.unwrap_or_else(|| file.to_string()),
        // Une ligne faite d'étiquettes seules est déjà reprise en pied de carte.
        preview: lines.filter(|l| !l.text.split_whitespace().all(|w| w.starts_with('#'))).take(6).collect(),
        tags: tags(content),
        drawing: first_drawing(content),
        modified,
    }
}

/// Nom de fichier lisible tiré du titre, accents conservés.
pub fn slug(content: &str) -> String {
    let title = content.lines().find_map(line).map(|l| l.text).unwrap_or_default();
    let words: Vec<String> = title
        .to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .map(String::from)
        .collect();
    words.join("-").chars().take(48).collect::<String>().trim_end_matches('-').to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resume_sans_syntaxe() {
        let note = of("x.md", "# Titre **fort**\n\n- [x] fait [ici](http://a.fr)\n![d](dessins/d-1.svg)\n#idée\n", 0);
        assert_eq!(note.title, "Titre fort");
        assert_eq!(note.preview.len(), 1);
        assert_eq!((note.preview[0].kind, note.preview[0].text.as_str()), ("done", "fait ici"));
        assert_eq!(note.drawing.as_deref(), Some("d-1"));
        assert_eq!(note.tags, ["idée"]);
    }
}
