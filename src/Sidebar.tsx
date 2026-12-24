import { Library as LibraryIcon, Moon, PanelLeftClose, PanelLeftOpen, PenLine, Pin, Plus, Search, Settings, SquarePen, Sun, Trash2 } from "lucide-react";
import { useState, type CSSProperties, type ReactNode } from "react";
import type { Library } from "./api";
import { notebookColor } from "./lib";
import logo from "./logo.svg";

export type Filter = { kind: "all" } | { kind: "pinned" } | { kind: "trash" } | { kind: "notebook" | "tag"; value: string };

type Props = {
  library: Library;
  pinned: number;
  filter: Filter | null;
  collapsed: boolean;
  night: boolean;
  adding: boolean;
  setAdding: (v: boolean) => void;
  onFilter: (f: Filter) => void;
  onNew: () => void;
  onDraw: () => void;
  onSearch: () => void;
  onSettings: () => void;
  onTheme: () => void;
  onCollapse: () => void;
  onCreateNotebook: (name: string) => void;
};

export function Sidebar(p: Props) {
  const [name, setName] = useState("");
  const tags = [...new Set(p.library.notes.flatMap((n) => n.tags))].sort((a, b) => a.localeCompare(b, "fr"));
  const active = (f: Filter) =>
    p.filter?.kind === f.kind && (!("value" in f) || ("value" in p.filter && p.filter.value === f.value));
  const item = (f: Filter, icon: ReactNode, label: string, count?: number) => (
    <button className="nav-item" aria-current={active(f)} title={label} onClick={() => p.onFilter(f)}>
      {icon}
      <span>{label}</span>
      {count !== undefined && count > 0 && <small>{count}</small>}
    </button>
  );
  const commit = () => {
    p.setAdding(false);
    if (name.trim()) p.onCreateNotebook(name.trim());
    setName("");
  };

  return (
    <nav className="sidebar" aria-label="Navigation">
      <div className="brand">
        <img src={logo} alt="" />
        <strong>Marge</strong>
        <button className="icon-btn" title={p.collapsed ? "Déplier (Ctrl+\\)" : "Replier (Ctrl+\\)"} aria-label="Replier la barre" onClick={p.onCollapse}>
          {p.collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
        </button>
      </div>
      <button className="search-field" onClick={p.onSearch} title="Rechercher (Ctrl+P)">
        <Search size={16} />
        <span>Rechercher</span>
        <kbd>Ctrl P</kbd>
      </button>
      <div className="new-row">
        <button className="btn primary" onClick={p.onNew} title="Nouvelle note (Ctrl+N)">
          <SquarePen size={16} />
          <span>Nouvelle note</span>
        </button>
        <button className="btn" onClick={p.onDraw} title="Feuille manuscrite (Ctrl+D)" aria-label="Feuille manuscrite">
          <PenLine size={16} />
        </button>
      </div>

      {item({ kind: "all" }, <LibraryIcon size={17} />, "Bibliothèque", p.library.notes.length)}
      {item({ kind: "pinned" }, <Pin size={17} />, "Épinglées", p.pinned)}
      {item({ kind: "trash" }, <Trash2 size={17} />, "Corbeille")}

      <div className="nav-title">
        <span>Carnets</span>
        <button className="icon-btn" aria-label="Nouveau carnet" title="Nouveau carnet" onClick={() => p.setAdding(true)}>
          <Plus size={15} />
        </button>
      </div>
      {p.adding && (
        <input className="nav-input" autoFocus value={name} placeholder="Nom du carnet" aria-label="Nom du carnet"
          onChange={(e) => setName(e.target.value)} onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape") { setName(""); p.setAdding(false); }
          }} />
      )}
      {p.library.notebooks.map((n) => (
        <button key={n} className="nav-item" aria-current={active({ kind: "notebook", value: n })} title={n}
          onClick={() => p.onFilter({ kind: "notebook", value: n })}>
          <i className="book" style={{ "--cover": notebookColor(n) } as CSSProperties} />
          <span>{n}</span>
          <small>{p.library.notes.filter((x) => x.notebook === n).length}</small>
        </button>
      ))}

      {tags.length > 0 && <div className="nav-title"><span>Étiquettes</span></div>}
      <div className="nav-tags">
        {tags.map((t) => (
          <button key={t} className="chip" aria-pressed={active({ kind: "tag", value: t })} onClick={() => p.onFilter({ kind: "tag", value: t })}>
            #{t}
          </button>
        ))}
      </div>

      <div className="sidebar-foot">
        <button className="nav-item" onClick={p.onSettings} title="Réglages (Ctrl+,)">
          <Settings size={17} />
          <span>Réglages</span>
        </button>
        <button className="icon-btn" onClick={p.onTheme} title={p.night ? "Copie de jour" : "Copie de nuit"} aria-label="Changer de thème">
          {p.night ? <Sun size={17} /> : <Moon size={17} />}
        </button>
      </div>
    </nav>
  );
}
