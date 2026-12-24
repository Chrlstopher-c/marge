import { TriangleAlert, X } from "lucide-react";
import { useCallback, useRef, useState } from "react";

export type Toast = { text: string; error?: boolean; action?: { label: string; run: () => void } };
type Shown = Toast & { id: number };

export function useToasts() {
  const [toasts, setToasts] = useState<Shown[]>([]);
  const next = useRef(0);
  const dismiss = useCallback((id: number) => setToasts((all) => all.filter((t) => t.id !== id)), []);
  const push = useCallback((toast: Toast) => {
    const id = ++next.current;
    setToasts((all) => [...all.slice(-2), { ...toast, id }]);
    window.setTimeout(() => dismiss(id), toast.error || toast.action ? 8000 : 4000);
  }, [dismiss]);

  const view = (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={t.error ? "toast error" : "toast"}>
          {t.error && <TriangleAlert size={16} />}
          <span>{t.text}</span>
          {t.action && <button onClick={() => { t.action!.run(); dismiss(t.id); }}>{t.action.label}</button>}
          <button className="close" aria-label="Fermer" onClick={() => dismiss(t.id)}><X size={14} /></button>
        </div>
      ))}
    </div>
  );
  return [view, push] as const;
}
