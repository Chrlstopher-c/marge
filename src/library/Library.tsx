import { ArrowDownUp, CornerDownLeft, LayoutGrid, PenLine, Plus, Rows3 } from "lucide-react";
import { useState, type CSSProperties } from "react";
import type { Note } from "../api";
import { notebookColor, period } from "../lib";
import type { Filter } from "../Sidebar";
import { Segmented } from "../ui/controls";
import { Menu } from "../ui/Menu";
import { NoteCard, type CardActions } from "./NoteCard";

type Props = CardActions & {
  filter: Filter;
  notes: Note[];
  all: Note[];
  notebooks: string[];
  pins: string[];
  onCapture: (text: string) => void;
  onDraw: () => void;
  onFilter: (f: Filter) => void;
  onAddNotebook: () => void;
};

type Sort = "recent" | "title";
const PAGE = 60;

const heading = (f: Filter) =>
  f.kind === "all" ? "Ta bibliothèque" : f.kind === "pinned" ? "Épinglées" : f.kind === "trash" ? "Corbeille"
    : f.kind === "tag" ? `#${f.value}` : f.value;

export function Library(p: Props) {
  const [view, setView] = useState(() => (localStorage.getItem("view") === "list" ? "list" : "grid"));
  const [sort, setSort] = useState<Sort>("recent");
  const [limit, setLimit] = useState(PAGE);
  const [draft, setDraft] = useState("");
  const trashed = p.filter.kind === "trash";

  const sorted = sort === "recent" ? p.notes : [...p.notes].sort((a, b) => a.title.localeCompare(b.title, "fr"));
  const groups = new Map<string, Note[]>();
  for (const note of sorted.slice(0, limit)) {
    const key = !trashed && p.pins.includes(note.name) ? "Épinglées" : sort === "recent" ? period(note.modified) : "De A à Z";
    groups.set(key, [...(groups.get(key) ?? []), note]);
  }
  const ordered = [...groups].sort(([a], [b]) => Number(b === "Épinglées") - Number(a === "Épinglées"));
  let index = 0;

  const now = new Date();
  const hello = now.getHours() >= 18 || now.getHours() < 5 ? "Bonsoir" : "Bonjour";
  const date = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" }).format(now);
  const capture = () => {
    p.onCapture(draft.trim());
    setDraft("");
  };

  return (
    <section className="library">
      <div className="library-inner">
        <header className="hero">
          <div>
            <p className="hello">{p.filter.kind === "all" ? `${hello}, on est ${date}` : trashed ? "Rien n’est détruit" : `${p.notes.length} ${p.notes.length > 1 ? "notes" : "note"}`}</p>
            <h1>{heading(p.filter)}</h1>
          </div>
          <Menu label="Trier" align="right" items={[
            { label: "Récentes d’abord", checked: sort === "recent", run: () => setSort("recent") },
            { label: "Par titre", checked: sort === "title", run: () => setSort("title") },
          ]}>
            <ArrowDownUp size={16} />
            <span>{sort === "recent" ? "Récentes" : "Titre"}</span>
          </Menu>
          <Segmented label="Affichage" value={view as "grid" | "list"} choices={[
            { value: "grid", label: "Fiches", icon: LayoutGrid },
            { value: "list", label: "Liste", icon: Rows3 },
          ]} onChange={(v) => { setView(v); localStorage.setItem("view", v); }} />
        </header>

        {!trashed && (
          <div className="composer">
            <input value={draft} aria-label="Note rapide" placeholder="Une idée en tête ? Écris-la ici…"
              onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Enter" && capture()} />
            <button className="icon-btn" title="Écrire à la main" aria-label="Écrire à la main" onClick={p.onDraw}><PenLine size={17} /></button>
            <button className="btn primary" onClick={capture}>
              {draft.trim() ? <CornerDownLeft size={15} /> : <Plus size={15} />}
              <span>{draft.trim() ? "Créer" : "Page blanche"}</span>
            </button>
          </div>
        )}

        {p.filter.kind === "all" && (
          <div className="shelf">
            {p.notebooks.map((n) => {
              const count = p.all.filter((x) => x.notebook === n).length;
              return (
                <button key={n} className="cover" style={{ "--cover": notebookColor(n) } as CSSProperties}
                  onClick={() => p.onFilter({ kind: "notebook", value: n })}>
                  <span><strong>{n}</strong><small>{count} {count > 1 ? "notes" : "note"}</small></span>
                </button>
              );
            })}
            <button className="cover new" onClick={p.onAddNotebook}><Plus size={18} />Carnet</button>
          </div>
        )}

        {!p.notes.length && (
          <div className="empty">
            <p>{trashed ? "La corbeille est vide." : "Cette page attend sa première ligne."}</p>
            {!trashed && <small>Ctrl+N pour une note, Ctrl+D pour écrire à la main.</small>}
          </div>
        )}

        {ordered.map(([title, notes]) => (
          <section key={title}>
            <h2 className="group">{title}</h2>
            <div className={view === "list" ? "sheets list" : "sheets"}>
              {notes.map((note) => (
                <NoteCard key={note.name} note={note} index={index++} trashed={trashed} pinned={!trashed && p.pins.includes(note.name)}
                  onOpen={p.onOpen} onPin={p.onPin} onTrash={p.onTrash} onRestore={p.onRestore} />
              ))}
            </div>
          </section>
        ))}
        {sorted.length > limit && <button className="btn more" onClick={() => setLimit(limit + PAGE)}>Afficher plus</button>}
      </div>
    </section>
  );
}
