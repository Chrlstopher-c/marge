import { CircleCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Correction } from "../editor/corrections";

type Props = { list: Correction[]; onApply: (c: Correction) => void; onReveal: (c: Correction) => void };

/** La pastille du correcteur : combien de remarques, et lesquelles. */
export function Corrections({ list, onApply, onReveal }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("pointerdown", outside);
    return () => window.removeEventListener("pointerdown", outside);
  }, [open]);

  if (!list.length)
    return (
      <span className="pill ok" title="Rien à reprendre">
        <CircleCheck size={15} />
        <span>Rien à reprendre</span>
      </span>
    );
  return (
    <div className="menu" ref={root} onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <button className="pill warn" aria-expanded={open} onClick={() => setOpen(!open)}>
        <b>{list.length}</b>
        <span>{list.length > 1 ? "remarques" : "remarque"}</span>
      </button>
      {open && (
        <div className="popover corrections right">
          {list.map((c) => (
            <div key={`${c.kind}-${c.from}`} className={`correction ${c.kind}`}>
              <button className="where" onClick={() => { onReveal(c); setOpen(false); }}>
                <span><s>{c.word}</s>{c.fix !== null && <em>{c.fix || "(à retirer)"}</em>}</span>
                <small>{c.message}</small>
              </button>
              {c.fix !== null && <button className="btn small" onClick={() => onApply(c)}>Corriger</button>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
