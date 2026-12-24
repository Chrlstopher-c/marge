import {
  ChevronDown, ChevronLeft, Columns2, Ellipsis, Eye, FileDown, FileText, FolderInput, PenLine, Pencil, Pin, PinOff, Trash2, TriangleAlert,
} from "lucide-react";
import { useEffect, useState, type MouseEvent } from "react";
import { api, type Settings } from "../api";
import { applyCorrection } from "../editor/corrections";
import { countWords, isHtml, notebookColor, splitName, titleOf } from "../lib";
import { Segmented } from "../ui/controls";
import { Menu } from "../ui/Menu";
import type { NoteHandle } from "../useNote";
import { Corrections } from "./Corrections";

export type Mode = "source" | "split" | "preview";

type Props = {
  note: NoteHandle;
  settings: Settings;
  night: boolean;
  mode: Mode;
  setMode: (m: Mode) => void;
  notebooks: string[];
  pinned: boolean;
  onBack: () => void;
  onMove: (notebook: string) => void;
  onRename: (file: string) => void;
  onPin: () => void;
  onDraw: () => void;
  onExport: (format: string) => void;
  onTrash: () => void;
};

const LANGS = { auto: "Langue détectée", fr: "Français", en: "English" };

export function NoteScreen({ note, settings, night, mode, setMode, ...p }: Props) {
  const [rendered, setRendered] = useState("");
  const [renaming, setRenaming] = useState(false);
  const open = note.name ?? "";
  const [notebook, file] = splitName(open);
  const html = isHtml(open);

  useEffect(() => {
    if (!open || mode === "source" || html) return;
    let alive = true;
    void api.render(note.content).then((out) => alive && setRendered(out));
    return () => { alive = false; };
  }, [open, note.content, mode, html]);
  useEffect(() => setRenaming(false), [open]);

  // Un lien cliqué dans l'aperçu ne doit pas remplacer l'application.
  const stayHere = (e: MouseEvent) => (e.target as HTMLElement).closest("a") && e.preventDefault();
  const words = countWords(note.content);

  return (
    <section className="note-screen" hidden={!note.name}>
      <header className="topbar">
        <button className="icon-btn" onClick={p.onBack} title="Bibliothèque (Ctrl+L)" aria-label="Retour"><ChevronLeft size={19} /></button>
        <Menu label="Changer de carnet" align="left" className="crumb" items={[
          { label: "Sans carnet", dot: "", checked: !notebook, run: () => p.onMove("") },
          ...p.notebooks.map((n) => ({ label: n, dot: notebookColor(n), checked: n === notebook, run: () => p.onMove(n) })),
        ]}>
          {notebook ? <i className="dot" style={{ background: notebookColor(notebook) }} /> : <FolderInput size={15} />}
          <span>{notebook || "Sans carnet"}</span>
          <ChevronDown size={14} />
        </Menu>
        <span className="slash">/</span>
        {renaming ? (
          <input className="rename" autoFocus defaultValue={file} aria-label="Nom du fichier"
            onBlur={(e) => { setRenaming(false); p.onRename(e.target.value.trim()); }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") setRenaming(false);
            }} />
        ) : (
          <button className="title" onDoubleClick={() => setRenaming(true)} title={`${file} (double-clic pour renommer)`}>
            {titleOf(note.content)}
          </button>
        )}
        <span className={`save ${note.saveState}`}>
          {{ saved: "Enregistré", saving: "Enregistrement…", error: "Non enregistré" }[note.saveState]}
        </span>
        <span className="spacer" />
        {note.problems.grammar && (
          <span className="pill muted" title={note.problems.grammar}><TriangleAlert size={14} /><span>Sans grammaire</span></span>
        )}
        {note.problems.spelling && (
          <span className="pill muted" title={note.problems.spelling}><TriangleAlert size={14} /><span>Sans orthographe</span></span>
        )}
        <Corrections list={note.corrections}
          onApply={(c) => applyCorrection(note.view.current!, c)}
          onReveal={(c) => {
            if (mode === "preview") setMode("source");
            note.view.current!.dispatch({ selection: { anchor: c.from, head: c.from + c.word.length }, scrollIntoView: true });
            note.view.current!.focus();
          }} />
        <Segmented label="Mode" value={mode} onChange={setMode} choices={[
          { value: "source", label: "Écrire (Ctrl+E)", icon: Pencil },
          { value: "split", label: "Côte à côte", icon: Columns2 },
          { value: "preview", label: "Aperçu", icon: Eye },
        ]} />
        <button className="icon-btn" onClick={p.onDraw} title="Dessiner dans la note (Ctrl+D)" aria-label="Dessiner" disabled={html}>
          <PenLine size={17} />
        </button>
        <button className="icon-btn" onClick={p.onPin} aria-pressed={p.pinned} title={p.pinned ? "Désépingler" : "Épingler"} aria-label="Épingler">
          {p.pinned ? <PinOff size={17} /> : <Pin size={17} />}
        </button>
        <Menu label="Plus d’actions" className="icon-btn" items={[
          { label: "Renommer le fichier", icon: Pencil, run: () => setRenaming(true) },
          { label: "Exporter en HTML", icon: FileText, run: () => p.onExport("html") },
          { label: "Exporter en DOCX", icon: FileDown, run: () => p.onExport("docx") },
          { label: "Exporter en PDF", icon: FileDown, run: () => p.onExport("pdf") },
          "separator",
          { label: "Mettre à la corbeille", icon: Trash2, danger: true, run: p.onTrash },
        ]}>
          <Ellipsis size={18} />
        </Menu>
      </header>
      <main className={`pages ${mode}`}>
        <div className="page editor-page">
          <div className="editor" ref={note.host} />
          <div className="page-foot">{words} {words > 1 ? "mots" : "mot"} · {LANGS[settings.lang]}</div>
        </div>
        {mode !== "source" && (
          <div className="page preview-page">
            {html ? (
              // sandbox vide : aucun script d'une note HTML ne s'exécute.
              <iframe title="Aperçu" sandbox="" srcDoc={`<!doctype html><meta charset="utf-8"><style>${frameCss(night)}</style>${note.content}`} />
            ) : (
              // comrak n'émet ni HTML brut ni lien javascript: (testé côté Rust), et la CSP interdit les scripts en ligne.
              <article className="prose" onClick={stayHere} onAuxClick={stayHere} dangerouslySetInnerHTML={{ __html: rendered }} />
            )}
          </div>
        )}
      </main>
    </section>
  );
}

const frameCss = (night: boolean) =>
  `body{font:17px/1.7 Georgia,serif;margin:40px;overflow-wrap:break-word;${night ? "color:#ecebe6;background:#16181e" : "color:#1c2340;background:#fdfcf8"}}a{color:#4a9eff}pre{overflow:auto;padding:12px;background:#8882}table{border-collapse:collapse}td,th{border:1px solid #8886;padding:4px 10px}img{max-width:100%}`;
