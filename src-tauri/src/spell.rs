use crate::mask::{self, Issue, Lang};
use spellbook::Dictionary;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::Write;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};

pub struct Speller {
    fr: OnceLock<Option<Dictionary>>,
    en: OnceLock<Option<Dictionary>>,
    words_file: PathBuf,
    words: Mutex<HashSet<String>>,
    suggestions: Mutex<HashMap<String, Vec<String>>>,
}

fn load(names: &[&str]) -> Option<Dictionary> {
    names.iter().find_map(|name| {
        let base = format!("/usr/share/hunspell/{name}");
        let aff = fs::read_to_string(format!("{base}.aff")).ok()?;
        let dic = fs::read_to_string(format!("{base}.dic")).ok()?;
        Dictionary::new(&aff, &dic).ok()
    })
}

fn known(dict: &Dictionary, word: &str) -> bool {
    if dict.check(word) {
        return true;
    }
    // Élisions et mots composés que le dictionnaire ne liste pas d'un bloc.
    let parts: Vec<&str> = word.split(['\'', '-']).filter(|p| !p.is_empty()).collect();
    parts.len() > 1 && parts.iter().all(|p| p.chars().count() == 1 || dict.check(p))
}

/// Le mot sans accents ni cédille, en minuscules.
fn bare(word: &str) -> String {
    word.to_lowercase()
        .chars()
        .map(|c| match c {
            'à' | 'â' | 'ä' => 'a',
            'ç' => 'c',
            'é' | 'è' | 'ê' | 'ë' => 'e',
            'î' | 'ï' => 'i',
            'ô' | 'ö' => 'o',
            'ù' | 'û' | 'ü' => 'u',
            other => other,
        })
        .collect()
}

/// Mots d'un texte avec leur position UTF-16.
fn words(text: &str) -> Vec<(usize, &str)> {
    let inside = |c: char| c.is_alphanumeric() || matches!(c, '\'' | '’' | '-' | '_' | '@' | '.');
    let mut out = Vec::new();
    let (mut start, mut start_unit, mut unit) = (None, 0, 0);
    for (byte, c) in text.char_indices().chain([(text.len(), ' ')]) {
        if inside(c) {
            if start.is_none() {
                start = Some(byte);
                start_unit = unit;
            }
        } else if let Some(s) = start.take() {
            let raw = &text[s..byte];
            let head = raw.len() - raw.trim_start_matches(['\'', '’', '-', '.', '_']).len();
            let word = raw[head..].trim_end_matches(['\'', '’', '-', '.', '_']);
            // Les fichiers, e-mails, identifiants et mots avec chiffres ne sont pas de la prose.
            if word.chars().count() > 1
                && !word.contains(['.', '_', '@'])
                && !word.chars().any(|c| c.is_numeric())
            {
                out.push((start_unit + raw[..head].encode_utf16().count(), word));
            }
        }
        unit += c.len_utf16();
    }
    out
}

impl Speller {
    pub fn new(words_file: PathBuf) -> Self {
        let words = fs::read_to_string(&words_file).unwrap_or_default();
        Self {
            fr: OnceLock::new(),
            en: OnceLock::new(),
            words: Mutex::new(words.lines().map(str::to_lowercase).collect()),
            words_file,
            suggestions: Mutex::default(),
        }
    }

    fn dictionary(&self, lang: Lang) -> Result<&Dictionary, String> {
        let dict = match lang {
            Lang::En => self.en.get_or_init(|| load(&["en_US", "en_GB"])),
            _ => self.fr.get_or_init(|| load(&["fr_FR", "fr"])),
        };
        dict.as_ref().ok_or_else(|| "Dictionnaire absent : sudo pacman -S hunspell-fr hunspell-en_us".into())
    }

    pub fn check(&self, text: &str, lang: Lang, html: bool) -> Result<Vec<Issue>, String> {
        let (masked, _) = mask::mask(text, html);
        let custom = self.words.lock().map_err(|e| e.to_string())?.clone();
        let mut issues = Vec::new();
        let mut suggested = 0;
        for (offset, paragraph) in mask::paragraphs(&masked) {
            if paragraph.trim().is_empty() {
                continue;
            }
            let dict = self.dictionary(lang.of(paragraph))?;
            for (at, word) in words(paragraph) {
                let normal = word.replace('’', "'");
                if custom.contains(&normal.to_lowercase()) || known(dict, &normal) {
                    continue;
                }
                let mut cache = self.suggestions.lock().map_err(|e| e.to_string())?;
                let mut suggestions = cache.get(&normal).cloned().unwrap_or_default();
                if !cache.contains_key(&normal) && suggested < 40 {
                    dict.suggest(&normal, &mut suggestions);
                    // Un accent oublié est la faute la plus probable : « Ca » est « Ça » avant « CA ».
                    let plain = bare(&normal);
                    suggestions.sort_by_key(|s| bare(s) != plain || s.to_lowercase() == normal.to_lowercase());
                    suggestions.truncate(4);
                    cache.insert(normal.clone(), suggestions.clone());
                    suggested += 1;
                }
                // On garde l'apostrophe que la personne a tapée.
                let (keep, drop) = if word.contains('’') { ('’', '\'') } else { ('\'', '’') };
                suggestions.iter_mut().for_each(|s| *s = s.replace(drop, &keep.to_string()));
                let from = offset + at;
                issues.push(Issue {
                    from,
                    to: from + word.encode_utf16().count(),
                    kind: "spelling",
                    message: format!("Mot inconnu : {word}"),
                    suggestions,
                });
            }
        }
        Ok(issues)
    }

    pub fn words(&self) -> Result<Vec<String>, String> {
        let mut words: Vec<String> = self.words.lock().map_err(|e| e.to_string())?.iter().cloned().collect();
        words.sort();
        Ok(words)
    }

    pub fn remove_word(&self, word: &str) -> Result<(), String> {
        let mut words = self.words.lock().map_err(|e| e.to_string())?;
        words.remove(word);
        let text: String = words.iter().map(|w| format!("{w}\n")).collect();
        fs::write(&self.words_file, text).map_err(|e| e.to_string())
    }

    pub fn add_word(&self, word: &str) -> Result<(), String> {
        let word = word.replace('’', "'");
        if let Some(dir) = self.words_file.parent() {
            fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        }
        let mut file = fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&self.words_file)
            .map_err(|e| e.to_string())?;
        writeln!(file, "{word}").map_err(|e| e.to_string())?;
        self.words.lock().map_err(|e| e.to_string())?.insert(word.to_lowercase());
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn francais_avec_les_vrais_dictionnaires() {
        let speller = Speller::new("/nonexistent".into());
        if speller.dictionary(Lang::Fr).is_err() {
            return;
        }
        let text = "🎉 L’application d'aujourd'hui, peut-être. Une aplication cassée, main.rs v2.";
        let found = speller.check(text, Lang::Fr, false).unwrap();
        assert_eq!(found.len(), 1, "{found:?}");
        let units: Vec<u16> = text.encode_utf16().collect();
        assert_eq!(String::from_utf16_lossy(&units[found[0].from..found[0].to]), "aplication");
        assert!(found[0].suggestions.iter().any(|s| s == "application"));
        let first = |text: &str| speller.check(text, Lang::Fr, false).unwrap().remove(0).suggestions.remove(0);
        assert_eq!(first("Ca marche"), "Ça");
        assert_eq!(first("un probleme"), "problème");
    }
}
