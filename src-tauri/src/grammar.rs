//! LanguageTool, lancé en serveur local sur un port libre et arrêté avec l'app.

use crate::mask::{self, Issue, Lang};
use serde_json::Value;
use std::collections::HashMap;
use std::net::TcpListener;
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

/// Processus LanguageTool et date du dernier usage.
type Server = Arc<Mutex<Option<(Child, Instant)>>>;

/// Au-delà, le serveur Java est arrêté pour rendre sa mémoire.
const IDLE: Duration = Duration::from_secs(300);
const STARTUP: Duration = Duration::from_secs(60);

pub struct Grammar {
    server: Server,
    port: u16,
    agent: ureq::Agent,
    cache: Mutex<HashMap<(String, &'static str), Vec<Issue>>>,
}

fn kill(server: &mut Option<(Child, Instant)>) {
    if let Some((mut child, _)) = server.take() {
        let _ = child.kill();
        let _ = child.wait();
    }
}

impl Grammar {
    /// Rien n'est lancé ici : le serveur démarre à la première vérification.
    pub fn new() -> Self {
        let port = TcpListener::bind("127.0.0.1:0").and_then(|l| l.local_addr()).map(|a| a.port()).unwrap_or(8765);
        let agent = ureq::Agent::config_builder()
            // Le serveur est local : jamais de proxy, le texte des notes ne sort pas de la machine.
            .proxy(None)
            .timeout_global(Some(Duration::from_secs(30)))
            .build()
            .into();
        let server: Server = Arc::default();
        let watched = server.clone();
        std::thread::spawn(move || loop {
            std::thread::sleep(Duration::from_secs(30));
            if let Ok(mut server) = watched.lock() {
                if server.as_ref().is_some_and(|(_, used)| used.elapsed() > IDLE) {
                    kill(&mut server);
                }
            }
        });
        Self { server, port, agent, cache: Mutex::default() }
    }

    fn ensure(&self) -> Result<(), String> {
        let mut server = self.server.lock().map_err(|e| e.to_string())?;
        if let Some((child, used)) = server.as_mut() {
            if matches!(child.try_wait(), Ok(None)) {
                *used = Instant::now();
                return Ok(());
            }
        }
        let mut command = Command::new("languagetool");
        command
            .args(["--http", "--port", &self.port.to_string()])
            .env("JAVA_TOOL_OPTIONS", "-Xmx512m")
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        // Si l'app est tuée ou plante, le noyau arrête aussi le serveur : pas de Java orphelin.
        #[cfg(target_os = "linux")]
        unsafe {
            use std::os::unix::process::CommandExt;
            command.pre_exec(|| {
                libc::prctl(libc::PR_SET_PDEATHSIG, libc::SIGKILL);
                Ok(())
            });
        }
        let child = command
            .spawn()
            .map_err(|_| "LanguageTool absent : sudo pacman -S languagetool".to_string())?;
        *server = Some((child, Instant::now()));
        Ok(())
    }

    pub fn stop(&self) {
        if let Ok(mut server) = self.server.lock() {
            kill(&mut server);
        }
    }

    fn query(&self, text: &str, language: &'static str) -> Result<Vec<Issue>, String> {
        let url = format!("http://127.0.0.1:{}/v2/check", self.port);
        // Java met plusieurs secondes à démarrer (bien plus sur une petite machine) : on l'attend.
        let started = Instant::now();
        let mut response = loop {
            match self.agent.post(&url).send_form([("text", text), ("language", language)]) {
                Ok(response) => break response,
                Err(ureq::Error::Io(_) | ureq::Error::ConnectionFailed) if started.elapsed() < STARTUP => {
                    self.ensure()?;
                    std::thread::sleep(Duration::from_millis(500));
                }
                Err(e) => return Err(format!("LanguageTool ne répond pas : {e}")),
            }
        };
        let body: Value = response
            .body_mut()
            .read_json()
            .map_err(|e| e.to_string())?;
        Ok(parse(&body))
    }

    pub fn check(&self, text: &str, lang: Lang, html: bool) -> Result<Vec<Issue>, String> {
        self.ensure()?;
        let (masked, hidden) = mask::mask(text, html);
        let leads = if html { Vec::new() } else { mask::leads(text) };
        let units: Vec<u16> = text.encode_utf16().collect();
        let mut issues = Vec::new();
        for (offset, paragraph) in mask::paragraphs(&masked) {
            if paragraph.trim().is_empty() {
                continue;
            }
            let language = if lang.of(paragraph) == Lang::En { "en-US" } else { "fr" };
            let key = (paragraph.to_string(), language);
            let cached = self.cache.lock().map_err(|e| e.to_string())?.get(&key).cloned();
            let found = match cached {
                Some(found) => found,
                None => {
                    let found = self.query(paragraph, language)?;
                    let mut cache = self.cache.lock().map_err(|e| e.to_string())?;
                    if cache.len() > 2000 {
                        cache.clear();
                    }
                    cache.insert(key, found.clone());
                    found
                }
            };
            issues.extend(found.into_iter().filter_map(|mut i| {
                i.from += offset;
                i.to += offset;
                // Une alerte qui touche du code masqué ne concerne pas la prose.
                (!hidden.get(i.from..i.to)?.contains(&true) && !about_syntax(&i, &leads, &units)).then_some(i)
            }));
        }
        Ok(issues)
    }
}

/// La remarque porte-t-elle sur la syntaxe de la ligne plutôt que sur la prose ?
fn about_syntax(issue: &Issue, leads: &[(usize, usize, bool)], units: &[u16]) -> bool {
    let after = leads.partition_point(|l| l.0 <= issue.from);
    let Some(&(start, length, list)) = after.checked_sub(1).and_then(|n| leads.get(n)) else { return false };
    if issue.from < start + length {
        return true;
    }
    // Un élément de liste commence souvent sans majuscule, et c'est voulu.
    list && issue.from == start + length
        && units.get(issue.from..issue.to).is_some_and(|typed| {
            let typed = String::from_utf16_lossy(typed).to_lowercase();
            issue.suggestions.first().is_some_and(|s| s.to_lowercase() == typed)
        })
}

/// L'orthographe est déjà gérée par Hunspell : on ne garde que le reste.
fn parse(body: &Value) -> Vec<Issue> {
    let matches = body["matches"].as_array().map(Vec::as_slice).unwrap_or_default();
    matches
        .iter()
        .filter(|m| m["rule"]["issueType"] != "misspelling")
        .filter_map(|m| {
            let from = m["offset"].as_u64()? as usize;
            let length = m["length"].as_u64()? as usize;
            let suggestions = m["replacements"].as_array()?;
            Some(Issue {
                from,
                to: from + length,
                kind: "grammar",
                message: m["message"].as_str()?.to_string(),
                suggestions: suggestions.iter().take(4).filter_map(|r| r["value"].as_str().map(String::from)).collect(),
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Lancé à la main avec un vrai `languagetool` dans le PATH : cargo test -- --ignored
    #[test]
    #[ignore]
    fn accords_avec_un_vrai_languagetool() {
        let grammar = Grammar::new();
        let text = "🎉 Les idée que j'ai noté hier son vraiment bonne.";
        let found = grammar.check(text, Lang::Fr, false);
        grammar.stop();
        let found = found.expect("serveur jamais prêt");
        println!("{found:#?}");
        assert!(found.len() >= 2);
    }

    #[test]
    #[ignore]
    fn ne_reprend_pas_la_syntaxe_markdown() {
        let grammar = Grammar::new();
        let text = "## À faire\n\n- [x] choisir le nom\n\n- un carnet par sujet\n- des étiquettes pour croiser";
        let found = grammar.check(text, Lang::Fr, false);
        grammar.stop();
        assert_eq!(found.expect("serveur jamais prêt").len(), 0);
    }
}
