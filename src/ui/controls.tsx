import type { LucideIcon } from "lucide-react";
import type { CSSProperties } from "react";

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <input type="checkbox" role="switch" aria-label={label} checked={checked} onChange={(e) => onChange(e.target.checked)} />;
}

export function Slider(props: { value: number; min: number; max: number; step?: number; label: string; onChange: (v: number) => void }) {
  const fill = ((props.value - props.min) / (props.max - props.min)) * 100;
  return (
    <input type="range" aria-label={props.label} min={props.min} max={props.max} step={props.step ?? 1} value={props.value}
      style={{ "--fill": `${fill}%` } as CSSProperties} onChange={(e) => props.onChange(Number(e.target.value))} />
  );
}

export type Choice<T> = { value: T; label: string; icon?: LucideIcon };

/** Sélecteur à segments avec pastille glissante. */
export function Segmented<T extends string>(props: { value: T; choices: Choice<T>[]; onChange: (v: T) => void; label: string }) {
  const at = props.choices.findIndex((c) => c.value === props.value);
  return (
    <div className="segmented" role="radiogroup" aria-label={props.label}
      style={{ "--at": at, "--count": props.choices.length } as CSSProperties}>
      {props.choices.map((c) => (
        <button key={c.value} role="radio" aria-checked={c.value === props.value} title={c.label} aria-label={c.label}
          onClick={() => props.onChange(c.value)}>
          {c.icon ? <c.icon size={16} /> : c.label}
        </button>
      ))}
    </div>
  );
}
