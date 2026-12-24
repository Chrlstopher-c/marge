import { FileText, Search, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, type Note } from "./api";
import { notebookColor } from "./lib";

export type Action = { label: string; icon: LucideIcon; hint?: string; run: () => void };
type Props = { actions: Action[]; onOpen: (name: string) => void; onClose: () => void };

/** Ctrl+P : une seule boîte pour trouver une note ou lancer une action. */
export function Palette({ actions, onOpen, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [notes, setNotes] = useState<Note[]>([]);
  const [index, setIndex] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let alive = true;
    void api.list(query).then((l) => alive && setNotes(l.notes.slice(0, 7)));
    setIndex(0);
    return () => { alive = false; };
  }, [query]);
  useEffect(() => list.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" }), [index]);

  const found = actions.filter((a) => a.label.toLowerCase().includes(query.toLowerCase()));
  const runs = [...notes.map((n) => () => onOpen(n.name)), ...found.map((a) => a.run)];
  const run = (i: number) => {
    if (!runs[i]) return;
    onClose();
    runs[i]();
  };
  const row = (i: number) => ({ role: "option", "aria-selected": i === index, onClick: () => run(i), onMouseMove: () => setIndex(i) });

  return (
    <div className="veil top" onPointerDown={onClose}>
      <div className="palette" role="dialog" aria-label="Rechercher" onPointerDown={(e) => e.stopPropagation()}>
        <div className="palette-input">
          <Search size={19} />
          <input autoFocus value={query} placeholder="Une note, un mot, une action…" aria-label="Rechercher"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              else if (e.key === "Enter") run(index);
              else if (e.key === "ArrowDown") setIndex(Math.min(index + 1, runs.length - 1));
              else if (e.key === "ArrowUp") setIndex(Math.max(index - 1, 0));
              else return;
              e.preventDefault();
            }} />
        </div>
        <div className="palette-list" role="listbox" ref={list}>
          {notes.length > 0 && <h4>Notes</h4>}
          {notes.map((n, i) => (
            <button key={n.name} {...row(i)}>
              <FileText size={17} style={n.notebook ? { color: notebookColor(n.notebook) } : undefined} />
              <span><strong>{n.title}</strong><small>{n.preview.map((l) => l.text).join(" · ") || n.name}</small></span>
              {n.notebook && <em>{n.notebook}</em>}
            </button>
          ))}
          {found.length > 0 && <h4>Actions</h4>}
          {found.map((a, i) => (
            <button key={a.label} {...row(notes.length + i)}>
              <a.icon size={17} />
              <span><strong>{a.label}</strong></span>
              {a.hint && <kbd>{a.hint}</kbd>}
            </button>
          ))}
          {!runs.length && <p className="nothing">Rien ne correspond à « {query} ».</p>}
        </div>
        <footer><span><kbd>↑</kbd><kbd>↓</kbd> choisir</span><span><kbd>↵</kbd> ouvrir</span><span><kbd>Échap</kbd> fermer</span></footer>
      </div>
    </div>
  );
}
