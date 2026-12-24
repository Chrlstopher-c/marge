import { listen } from "@tauri-apps/api/event";
import { Check, Eraser, Highlighter, PenLine, Redo2, ScrollText, Undo2 } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { api, type Paper, type Settings } from "../api";
import { Menu } from "../ui/Menu";
import { erase, fromSvg, MARKER_INKS, PAGE_WIDTH, pathOf, PEN_INKS, ruling, RULE_STYLE, SHEET, toSvg, type Stroke } from "./stroke";

type Sample = { phase: "down" | "move" | "up"; x: number; y: number; pressure: number; pen: boolean; eraser: boolean };
type Props = { id: string; settings: Settings; onClose: () => void; onSaved: (id: string) => void };
type Tool = "pen" | "marker" | "eraser";

const SIZES = [{ value: 1.6, label: "Fin" }, { value: 2.5, label: "Moyen" }, { value: 4.2, label: "Large" }];
const PAPERS: { value: Paper; label: string }[] = [
  { value: "plain", label: "Uni" }, { value: "ruled", label: "Ligné" }, { value: "dots", label: "Points" }, { value: "grid", label: "Carreaux" },
];

// Canvas en rendu CPU : accéléré par le GPU, WebKitGTK peut laisser une bande jamais rafraîchie.
const context = (el: HTMLCanvasElement) => el.getContext("2d", { willReadFrequently: true })!;

export default function InkSheet({ id, settings, onClose, onSaved }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const cache = useRef(document.createElement("canvas"));
  const paths = useRef(new WeakMap<Stroke, Path2D>());
  const strokes = useRef<Stroke[]>([]);
  const undone = useRef<Stroke[]>([]);
  const active = useRef<Stroke | "eraser" | null>(null);
  const scroll = useRef(0);
  const frame = useRef(0);
  const dirty = useRef(false);
  const [tool, setTool] = useState<Tool>("pen");
  const [ink, setInk] = useState({ pen: PEN_INKS[0].color, marker: MARKER_INKS[0].color });
  const [size, setSize] = useState(settings.penWidth);
  const [paper, setPaper] = useState<Paper>(settings.paper);
  const [penSeen, setPenSeen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = useRef({ tool, ink, size, paper });
  current.current = { tool, ink, size, paper };

  const transform = (ctx: CanvasRenderingContext2D) => {
    const scale = (canvas.current!.clientWidth / PAGE_WIDTH) * devicePixelRatio;
    ctx.setTransform(scale, 0, 0, scale, 0, -scroll.current * scale);
  };

  const drawStroke = (ctx: CanvasRenderingContext2D, stroke: Stroke, done: boolean) => {
    let path = done ? paths.current.get(stroke) : undefined;
    if (!path) {
      path = new Path2D(pathOf(stroke, settings.pressure, done));
      if (done) paths.current.set(stroke, path);
    }
    ctx.globalCompositeOperation = stroke.tool === "marker" ? "multiply" : "source-over";
    ctx.globalAlpha = stroke.tool === "marker" ? 0.45 : 1;
    ctx.fillStyle = stroke.color;
    ctx.fill(path);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  };

  const show = () => {
    const el = canvas.current;
    if (!el) return;
    const ctx = context(el);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(cache.current, 0, 0);
    if (active.current && active.current !== "eraser") {
      transform(ctx);
      drawStroke(ctx, active.current, false);
    }
  };

  /** Papier et traits terminés : redessinés seulement quand ils changent. */
  const rebuild = () => {
    const el = canvas.current;
    if (!el || !el.clientWidth) return;
    const width = Math.round(el.clientWidth * devicePixelRatio);
    const height = Math.round(el.clientHeight * devicePixelRatio);
    // Réaffecter la taille, même identique, vide le canvas et force à le repeindre en entier.
    el.width = cache.current.width = width;
    el.height = cache.current.height = height;
    const ctx = context(cache.current);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = SHEET;
    ctx.fillRect(0, 0, width, height);
    transform(ctx);
    const bottom = scroll.current + (el.clientHeight / el.clientWidth) * PAGE_WIDTH;
    const { d, dots } = ruling(current.current.paper, scroll.current, bottom);
    ctx.lineCap = "round";
    ctx.strokeStyle = dots ? RULE_STYLE.dot : RULE_STYLE.line;
    ctx.lineWidth = dots ? 2.4 : 1;
    ctx.stroke(new Path2D(d));
    for (const stroke of strokes.current) if (stroke !== active.current) drawStroke(ctx, stroke, true);
    show();
  };

  const paintSoon = () => {
    if (!frame.current) frame.current = requestAnimationFrame(() => { frame.current = 0; show(); });
  };

  const input = (s: Sample) => {
    const el = canvas.current!;
    const box = el.getBoundingClientRect();
    const scale = box.width / PAGE_WIDTH;
    const x = (s.x - box.left) / scale;
    const y = (s.y - box.top) / scale + scroll.current;
    if (s.pen) setPenSeen(true);
    if (s.phase === "up") {
      const done = active.current;
      active.current = null;
      if (done && done !== "eraser") rebuild();
      return;
    }
    if (s.phase === "down") {
      if (document.elementFromPoint(s.x, s.y) !== el) return;
      const t = current.current;
      if (t.tool === "eraser" || s.eraser) active.current = "eraser";
      else {
        active.current = { tool: t.tool, color: t.ink[t.tool], size: t.size, real: s.pen, points: [] };
        strokes.current.push(active.current);
        undone.current = [];
      }
      dirty.current = true;
    }
    if (!active.current) return;
    if (active.current === "eraser") {
      const rest = erase(strokes.current, x, y);
      if (rest.length !== strokes.current.length) {
        strokes.current = rest;
        rebuild();
      }
    } else {
      active.current.points.push([Math.round(x * 10) / 10, Math.round(y * 10) / 10, Math.round(s.pressure * 100) / 100]);
      paintSoon();
    }
  };

  useEffect(() => {
    let alive = true;
    api.readDrawing(id).then(
      (svg) => {
        const saved = alive && fromSvg(svg);
        if (!saved) return;
        strokes.current = saved.strokes;
        setPaper(saved.paper);
        rebuild();
      },
      () => {}, // dessin neuf : le fichier n'existe pas encore
    );
    void api.setInk(true);
    const unlisten = listen<Sample>("pen", (e) => input(e.payload));
    const resize = new ResizeObserver(rebuild);
    resize.observe(canvas.current!);
    return () => {
      alive = false;
      cancelAnimationFrame(frame.current);
      void api.setInk(false);
      void unlisten.then((off) => off());
      resize.disconnect();
    };
  }, [id]);
  useEffect(rebuild, [paper]);

  const move = (from: typeof strokes, to: typeof undone) => {
    const stroke = from.current.pop();
    if (!stroke) return;
    to.current.push(stroke);
    dirty.current = true;
    rebuild();
  };
  const undo = () => move(strokes, undone);
  const redo = () => move(undone, strokes);

  const close = async () => {
    try {
      if (dirty.current) {
        await api.saveDrawing(id, toSvg(strokes.current, paper, settings.pressure));
        onSaved(id);
      }
      onClose();
    } catch (e) {
      setError(`Dessin non enregistré : ${e}`);
    }
  };

  const inks = tool === "marker" ? MARKER_INKS : PEN_INKS;
  const pick = (color: string) => {
    const next = tool === "eraser" ? "pen" : tool;
    setTool(next);
    setInk((all) => ({ ...all, [next]: color }));
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const letter = e.key.toLowerCase();
      if (e.key === "Escape") void close();
      else if (e.ctrlKey && letter === "z") e.shiftKey ? redo() : undo();
      else if (e.ctrlKey) return;
      else if (letter === "p") setTool("pen");
      else if (letter === "m") setTool("marker");
      else if (letter === "g" || letter === "e") setTool("eraser");
      else if (inks[Number(letter) - 1]) pick(inks[Number(letter) - 1].color);
      else return;
      e.stopPropagation();
      e.preventDefault();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  });

  const toolButton = (value: Tool, label: string, Icon: typeof PenLine) => (
    <button className="icon-btn" aria-pressed={tool === value} title={label} aria-label={label} onClick={() => setTool(value)}>
      <Icon size={19} />
    </button>
  );

  return (
    <div className="ink" role="dialog" aria-label="Feuille manuscrite">
      <header>
        <h2>Feuille manuscrite</h2>
        <span className={penSeen ? "pill ok" : "pill muted"}>
          {penSeen ? "Stylet détecté, pression active" : "Souris ou stylet, molette pour descendre"}
        </span>
        {error && <span className="pill warn">{error}</span>}
        <span className="spacer" />
        <button className="btn primary" onClick={() => void close()}><Check size={16} /><span>Terminer</span></button>
      </header>
      <div className="ink-stage">
        <canvas ref={canvas} className={tool}
          onWheel={(e) => { scroll.current = Math.max(0, scroll.current + e.deltaY); rebuild(); }} />
      </div>
      <div className="dock" role="toolbar" aria-label="Outils">
        {toolButton("pen", "Stylo (P)", PenLine)}
        {toolButton("marker", "Surligneur (M)", Highlighter)}
        {toolButton("eraser", "Gomme (G)", Eraser)}
        <hr />
        {inks.map((c, i) => (
          <button key={c.color} className="ink-dot" title={`${c.name} (${i + 1})`} aria-label={c.name}
            aria-pressed={tool !== "eraser" && ink[tool === "marker" ? "marker" : "pen"] === c.color}
            style={{ "--ink-color": c.color } as CSSProperties} onClick={() => pick(c.color)} />
        ))}
        <hr />
        {SIZES.map((s) => (
          <button key={s.value} className="icon-btn" aria-pressed={size === s.value} title={s.label} aria-label={s.label} onClick={() => setSize(s.value)}>
            <i className="nib" style={{ width: s.value * 3 + 2, height: s.value * 3 + 2 }} />
          </button>
        ))}
        <hr />
        <button className="icon-btn" title="Annuler (Ctrl+Z)" aria-label="Annuler" onClick={undo}><Undo2 size={19} /></button>
        <button className="icon-btn" title="Rétablir (Ctrl+Maj+Z)" aria-label="Rétablir" onClick={redo}><Redo2 size={19} /></button>
        <Menu label="Papier" className="icon-btn" up items={PAPERS.map((p) => ({
          label: p.label, checked: paper === p.value, run: () => { dirty.current = true; setPaper(p.value); },
        }))}>
          <ScrollText size={19} />
        </Menu>
      </div>
    </div>
  );
}
