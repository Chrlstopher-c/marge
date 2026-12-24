import { Check, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export type MenuItem =
  | { label: string; run: () => void; icon?: LucideIcon; dot?: string; hint?: string; checked?: boolean; danger?: boolean }
  | "separator";

type Props = { items: MenuItem[]; label: string; children: ReactNode; className?: string; align?: "left" | "right"; up?: boolean };

/** Menu déroulant maison : les listes natives de GTK jurent avec le reste. */
export function Menu({ items, label, children, className = "btn", align = "right", up }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLButtonElement>("[role=menuitem]")?.focus();
    const outside = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("pointerdown", outside);
    return () => window.removeEventListener("pointerdown", outside);
  }, [open]);

  const onKey = (e: KeyboardEvent) => {
    if (!open) return;
    const rows = [...root.current!.querySelectorAll<HTMLButtonElement>("[role=menuitem]")];
    const at = rows.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "Escape") {
      setOpen(false);
      trigger.current?.focus();
    } else if (e.key === "ArrowDown") rows[(at + 1) % rows.length]?.focus();
    else if (e.key === "ArrowUp") rows[(at - 1 + rows.length) % rows.length]?.focus();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div className="menu" ref={root} onKeyDown={onKey}>
      <button ref={trigger} className={className} aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open}
        onClick={() => setOpen(!open)}>
        {children}
      </button>
      {open && (
        <div className={`popover menu-list ${align} ${up ? "up" : ""}`} role="menu">
          {items.map((item, i) =>
            item === "separator" ? (
              <hr key={i} />
            ) : (
              <button key={item.label} role="menuitem" className={item.danger ? "danger" : ""}
                onClick={() => { setOpen(false); item.run(); }}>
                {item.icon && <item.icon size={16} />}
                {item.dot !== undefined && <i className="dot" style={{ background: item.dot || "var(--faint)" }} />}
                <span>{item.label}</span>
                {item.hint && <kbd>{item.hint}</kbd>}
                {item.checked && <Check size={15} />}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
