//! Ce qui n'est pas de la prose (code, URL, balises) est remplacé par des espaces
//! avant correction, sans décaler les positions.

use serde::{Deserialize, Serialize};

#[derive(Serialize, Clone, Debug)]
pub struct Issue {
    /// Positions en unités UTF-16, comme dans l'éditeur.
    pub from: usize,
    pub to: usize,
    pub kind: &'static str,
    pub message: String,
    pub suggestions: Vec<String>,
}

#[derive(Deserialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Lang {
    Auto,
    Fr,
    En,
}

impl Lang {
    /// Détection par paragraphe ; le français est le choix par défaut.
    pub fn of(self, paragraph: &str) -> Lang {
        if self != Lang::Auto {
            return self;
        }
        let detector = whatlang::Detector::with_allowlist(vec![whatlang::Lang::Fra, whatlang::Lang::Eng]);
        match detector.detect(paragraph) {
            Some(info) if info.lang() == whatlang::Lang::Eng && info.is_reliable() => Lang::En,
            _ => Lang::Fr,
        }
    }
}

/// Retourne le texte masqué (même longueur UTF-16) et la liste des positions masquées.
pub fn mask(text: &str, html: bool) -> (String, Vec<bool>) {
    let chars: Vec<char> = text.chars().collect();
    let mut hidden = vec![false; chars.len()];
    let starts = |i: usize, p: &str| p.chars().enumerate().all(|(k, c)| chars.get(i + k) == Some(&c));
    let find = |from: usize, p: &str| (from..chars.len()).find(|&i| starts(i, p)).map(|i| i + p.chars().count());

    let mut i = 0;
    while i < chars.len() {
        let line_start = i == 0 || chars[i - 1] == '\n';
        let end = if !html && line_start && (starts(i, "```") || starts(i, "~~~")) {
            let fence: String = chars[i..i + 3].iter().collect();
            Some(find(i + 3, &format!("\n{fence}")).unwrap_or(chars.len()))
        } else if !html && line_start && chars[i] == '/' {
            Some((i..chars.len()).find(|&k| chars[k].is_whitespace()).unwrap_or(chars.len()))
        } else if !html && chars[i] == '`' {
            find(i + 1, "`")
        } else if !html && starts(i, "](") {
            find(i + 2, ")")
        } else if html && (starts(i, "<script") || starts(i, "<style")) {
            let close = if starts(i, "<script") { "</script>" } else { "</style>" };
            Some(find(i, close).unwrap_or(chars.len()))
        } else if chars[i] == '<' && chars.get(i + 1).is_some_and(|c| c.is_ascii_alphabetic() || *c == '/' || *c == '!') {
            find(i + 1, ">")
        } else if html && chars[i] == '&' {
            find(i + 1, ";").filter(|end| end - i <= 10)
        } else if starts(i, "http://") || starts(i, "https://") || starts(i, "www.") {
            Some((i..chars.len()).find(|&k| chars[k].is_whitespace() || chars[k] == ')').unwrap_or(chars.len()))
        } else {
            None
        };
        match end {
            Some(end) => {
                hidden[i..end].fill(true);
                i = end;
            }
            None => i += 1,
        }
    }

    let mut out = String::with_capacity(text.len());
    let mut units = Vec::with_capacity(chars.len());
    for (&c, &h) in chars.iter().zip(&hidden) {
        units.extend(std::iter::repeat_n(h, c.len_utf16()));
        if h && c != '\n' {
            out.extend(std::iter::repeat_n(' ', c.len_utf16()));
        } else {
            out.push(c);
        }
    }
    (out, units)
}

/// Syntaxe Markdown en tête de chaque ligne : (début, longueur, élément de liste), en UTF-16.
/// LanguageTool la prend pour de la ponctuation : ses remarques à cet endroit sont écartées.
pub fn leads(text: &str) -> Vec<(usize, usize, bool)> {
    let mut start = 0;
    let lead = |line: &str| {
        let mut rest = line.trim_start_matches([' ', '\t', '>']);
        let number = rest.trim_start_matches(|c: char| c.is_ascii_digit());
        let item = ["- ", "* ", "+ "]
            .iter()
            .find_map(|m| rest.strip_prefix(m))
            .or_else(|| (number.len() < rest.len()).then(|| number.strip_prefix(". ")).flatten());
        match item {
            Some(item) => rest = ["[ ] ", "[x] ", "[X] "].iter().find_map(|m| item.strip_prefix(m)).unwrap_or(item),
            None if rest.starts_with('#') => rest = rest.trim_start_matches('#').strip_prefix(' ').unwrap_or(rest),
            None => {}
        }
        (line[..line.len() - rest.len()].encode_utf16().count(), item.is_some())
    };
    text.split('\n')
        .map(|line| {
            let (length, list) = lead(line);
            let found = (start, length, list);
            start += line.encode_utf16().count() + 1;
            found
        })
        .collect()
}

/// Paragraphes avec leur position de départ en UTF-16.
pub fn paragraphs(text: &str) -> impl Iterator<Item = (usize, &str)> {
    text.split("\n\n").scan(0, |offset, p| {
        let start = *offset;
        *offset += p.encode_utf16().count() + 2;
        Some((start, p))
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn masque_sans_decaler() {
        let text = "é 🎉 `cod` [lien](http://x.fr) fin\n```\nzzz\n```\n/cmd\nok";
        let (masked, _) = mask(text, false);
        assert_eq!(masked.encode_utf16().count(), text.encode_utf16().count());
        assert!(!masked.contains("cod") && !masked.contains("http") && !masked.contains("zzz") && !masked.contains("cmd"));
        assert!(masked.contains("lien") && masked.ends_with("ok"));
    }

    #[test]
    fn repere_la_syntaxe_de_debut_de_ligne() {
        let found = leads("## Titre\n- [x] fait\n12. un\n> cité\n#tag seul");
        assert_eq!(found.iter().map(|l| (l.1, l.2)).collect::<Vec<_>>(), [(3, false), (6, true), (4, true), (2, false), (0, false)]);
        assert_eq!(found[1].0, 9);
    }

    #[test]
    fn detecte_la_langue() {
        assert_eq!(Lang::Auto.of("This is clearly an English sentence about writing notes every day."), Lang::En);
        assert_eq!(Lang::Auto.of("Ceci est clairement une phrase en français sur la prise de notes."), Lang::Fr);
        assert_eq!(Lang::Auto.of("ok"), Lang::Fr);
    }
}
