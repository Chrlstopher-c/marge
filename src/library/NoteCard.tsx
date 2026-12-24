import { Pin, PinOff, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useState, type CSSProperties, type MouseEvent } from "react";
import { api, type Note } from "../api";
import { ago, notebookColor, splitName, svgUrl } from "../lib";

function Thumb({ id }: { id: string }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    api.readDrawing(id).then((svg) => setSrc(svgUrl(svg)), () => {});
  }, [id]);
  return src ? <img className="thumb" src={src} alt="Dessin" loading="lazy" /> : null;
}

export type CardActions = {
  onOpen: (name: string) => void;
  onPin: (name: string) => void;
  onTrash: (name: string) => void;
  onRestore: (id: string) => void;
};

type Props = CardActions & { note: Note; pinned: boolean; trashed: boolean; index: number };

export function NoteCard({ note, pinned, trashed, index, ...on }: Props) {
  const open = () => (trashed ? on.onRestore(note.name) : on.onOpen(note.name));
  const act = (run: (name: string) => void) => (e: MouseEvent) => {
    e.stopPropagation();
    run(note.name);
  };
  // La première ligne de l'aperçu répète souvent un dessin ou une image : on garde le texte.
  const lines = note.preview.slice(0, note.drawing ? 2 : 6);
  return (
    <article className="card" role="button" tabIndex={0} style={{ "--i": Math.min(index, 12) } as CSSProperties}
      onClick={open} onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && open()}
      aria-label={trashed ? `Restaurer ${note.title}` : note.title}>
      {pinned && <span className="ribbon" title="Épinglée" />}
      <h3>{note.title}</h3>
      <div className="card-body">
        {lines.map((line, i) => (
          <p key={i} className={`l-${line.kind}`}>{line.text}</p>
        ))}
        {note.drawing && <Thumb id={note.drawing} />}
        {!lines.length && !note.drawing && <p className="l-empty">Page blanche</p>}
      </div>
      <footer>
        {note.notebook && (
          <span className="book-name"><i className="dot" style={{ background: notebookColor(note.notebook) }} />{note.notebook}</span>
        )}
        {note.tags.slice(0, 2).map((t) => <span key={t} className="tag">#{t}</span>)}
        <time title={splitName(note.name)[1]}>{ago(note.modified)}</time>
      </footer>
      <div className="card-actions">
        {trashed ? (
          <button className="icon-btn" title="Restaurer" aria-label="Restaurer" onClick={act(on.onRestore)}><RotateCcw size={15} /></button>
        ) : (
          <>
            <button className="icon-btn" title={pinned ? "Désépingler" : "Épingler"} aria-label="Épingler" onClick={act(on.onPin)}>
              {pinned ? <PinOff size={15} /> : <Pin size={15} />}
            </button>
            <button className="icon-btn" title="Mettre à la corbeille" aria-label="Mettre à la corbeille" onClick={act(on.onTrash)}>
              <Trash2 size={15} />
            </button>
          </>
        )}
      </div>
    </article>
  );
}
