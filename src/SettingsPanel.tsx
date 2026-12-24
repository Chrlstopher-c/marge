import { Gauge, Keyboard, Palette, PenLine, SpellCheck, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, type Settings } from "./api";
import { Segmented, Slider, Switch } from "./ui/controls";

type Props = { settings: Settings; onChange: (s: Settings) => void; onClose: () => void };

const TABS = [
  { id: "look", label: "Apparence", icon: Palette },
  { id: "fix", label: "Correction", icon: SpellCheck },
  { id: "ink", label: "Manuscrit", icon: PenLine },
  { id: "perf", label: "Performance", icon: Gauge },
  { id: "keys", label: "Raccourcis", icon: Keyboard },
] as const;

const KEYS: [string, string][] = [
  ["Rechercher", "Ctrl P"], ["Nouvelle note", "Ctrl N"], ["Bibliothèque", "Ctrl L"], ["Dessiner", "Ctrl D"],
  ["Écrire, côte à côte, aperçu", "Ctrl E"], ["Gras, italique", "Ctrl B / Ctrl I"], ["Menu des blocs", "/"],
  ["Réglages", "Ctrl ,"], ["Replier la barre", "Ctrl \\"],
];

const Row = ({ label, help, children }: { label: string; help?: string; children: ReactNode }) => (
  <div className="row">
    <span>{label}{help && <small>{help}</small>}</span>
    {children}
  </div>
);

export default function SettingsPanel({ settings: s, onChange, onClose }: Props) {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("look");
  const [words, setWords] = useState<string[]>([]);
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => dialog.current?.focus(), []);
  const [dir, setDir] = useState(s.notesDir);
  useEffect(() => void api.words().then(setWords), []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => onChange({ ...s, [key]: value });
  const toggle = (key: "ruled" | "marginNotes" | "animations" | "spelling" | "grammar" | "autocorrect" | "lightMode", label: string) => (
    <Switch label={label} checked={s[key]} onChange={(v) => set(key, v)} />
  );

  return (
    <div className="veil" onPointerDown={onClose}>
      <div className="settings" ref={dialog} tabIndex={-1} role="dialog" aria-label="Réglages" onPointerDown={(e) => e.stopPropagation()}>
        <aside>
          <h2>Réglages</h2>
          {TABS.map((t) => (
            <button key={t.id} className="nav-item" aria-current={tab === t.id} onClick={() => setTab(t.id)}>
              <t.icon size={17} /><span>{t.label}</span>
            </button>
          ))}
        </aside>
        <div className="settings-body">
          <button className="icon-btn close" aria-label="Fermer" onClick={onClose}><X size={18} /></button>
          <h3>{TABS.find((t) => t.id === tab)!.label}</h3>

          {tab === "look" && (
            <>
              <div className="tiles">
                {([["jour", "Copie de jour"], ["nuit", "Copie de nuit"], ["auto", "Comme le système"]] as const).map(([value, label]) => (
                  <button key={value} className="tile" aria-pressed={s.theme === value} onClick={() => set("theme", value)}>
                    <i className={`swatch-sheet ${value}`}><b /><b /><b /></i>
                    <span>{label}</span>
                  </button>
                ))}
              </div>
              <div className="tiles">
                {([["serif", "Fraunces"], ["sans", "Instrument"], ["mono", "JetBrains"]] as const).map(([value, label]) => (
                  <button key={value} className={`tile font-${value}`} aria-pressed={s.font === value} onClick={() => set("font", value)}>
                    <i className="specimen">Aa</i>
                    <span>{label}</span>
                  </button>
                ))}
              </div>
              <Row label="Taille du texte" help={`${s.fontSize} px`}>
                <Slider label="Taille du texte" min={14} max={22} value={s.fontSize} onChange={(v) => set("fontSize", v)} />
              </Row>
              <Row label="Réglure du papier">{toggle("ruled", "Réglure du papier")}</Row>
              <Row label="Annotations dans la marge">{toggle("marginNotes", "Annotations dans la marge")}</Row>
              <Row label="Animations">{toggle("animations", "Animations")}</Row>
            </>
          )}

          {tab === "fix" && (
            <>
              <Row label="Orthographe">{toggle("spelling", "Orthographe")}</Row>
              <Row label="Grammaire" help="LanguageTool, en local. Environ 500 Mo de RAM tant qu’il tourne.">{toggle("grammar", "Grammaire")}</Row>
              <Row label="Corriger seul les typos sûres" help="Ctrl+Z annule la correction.">{toggle("autocorrect", "Typos automatiques")}</Row>
              <Row label="Langue">
                <Segmented label="Langue" value={s.lang} onChange={(v) => set("lang", v)} choices={[
                  { value: "auto", label: "Auto" }, { value: "fr", label: "Français" }, { value: "en", label: "English" },
                ]} />
              </Row>
              <h4>Dictionnaire personnel</h4>
              <div className="words">
                {!words.length && <small>Vide. Ajoute un mot depuis une remarque dans le texte.</small>}
                {words.map((w) => (
                  <button key={w} className="chip" title="Retirer" onClick={() => void api.removeWord(w).then(() => api.words()).then(setWords)}>
                    {w}<X size={12} />
                  </button>
                ))}
              </div>
            </>
          )}

          {tab === "ink" && (
            <>
              <Row label="Épaisseur par défaut">
                <Segmented label="Épaisseur" value={String(s.penWidth)} onChange={(v) => set("penWidth", Number(v))} choices={[
                  { value: "1.6", label: "Fin" }, { value: "2.5", label: "Moyen" }, { value: "4.2", label: "Large" },
                ]} />
              </Row>
              <Row label="Effet de la pression" help="Tout à gauche : trait régulier.">
                <Slider label="Effet de la pression" min={0} max={1.4} step={0.1} value={s.pressure} onChange={(v) => set("pressure", v)} />
              </Row>
              <Row label="Papier">
                <Segmented label="Papier" value={s.paper} onChange={(v) => set("paper", v)} choices={[
                  { value: "plain", label: "Uni" }, { value: "ruled", label: "Ligné" }, { value: "dots", label: "Points" }, { value: "grid", label: "Carreaux" },
                ]} />
              </Row>
            </>
          )}

          {tab === "perf" && (
            <>
              <Row label="Mode léger" help="Ni LanguageTool ni animations. Activé d’office sous 6 Go de RAM.">{toggle("lightMode", "Mode léger")}</Row>
              <Row label="Dossier des notes" help="Entrée pour appliquer.">
                <input type="text" aria-label="Dossier des notes" value={dir} onChange={(e) => setDir(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && set("notesDir", dir.trim())} />
              </Row>
            </>
          )}

          {tab === "keys" && KEYS.map(([label, keys]) => <Row key={label} label={label}><kbd>{keys}</kbd></Row>)}
        </div>
      </div>
    </div>
  );
}
