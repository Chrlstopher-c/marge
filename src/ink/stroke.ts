/** Traits manuscrits : lissage, papier et format SVG réouvrable. */
import getStroke from "perfect-freehand";
import type { Paper } from "../api";

export type Point = [x: number, y: number, pressure: number];
export type Stroke = { tool: "pen" | "marker"; color: string; size: number; real: boolean; points: Point[] };

export const PAGE_WIDTH = 1000;
const GAP = 32;
export const SHEET = "#fdfcf8";

export const PEN_INKS = [
  { name: "Encre bleue", color: "#22307a" },
  { name: "Encre noire", color: "#1b1b1f" },
  { name: "Stylo rouge", color: "#d0293f" },
  { name: "Vert", color: "#0f8a63" },
  { name: "Violet", color: "#6b47bd" },
];
export const MARKER_INKS = [
  { name: "Jaune", color: "#ffdc4a" },
  { name: "Vert clair", color: "#7ee8a8" },
  { name: "Rose", color: "#ff9ec0" },
  { name: "Bleu clair", color: "#93c8ff" },
];

export function pathOf(stroke: Stroke, sensitivity: number, done = true): string {
  const marker = stroke.tool === "marker";
  const outline = getStroke(stroke.points, {
    size: marker ? stroke.size * 8 : stroke.size * 1.9,
    thinning: marker ? 0 : 0.62 * sensitivity,
    smoothing: 0.55,
    streamline: 0.32,
    // Sans stylet, l'épaisseur vient de la vitesse : c'est ce qui donne un air d'encre.
    simulatePressure: !marker && !stroke.real && sensitivity > 0,
    last: done,
  });
  if (outline.length < 4) return "";
  const n = (v: number) => Math.round(v * 10) / 10;
  let d = `M${n(outline[0][0])} ${n(outline[0][1])}Q`;
  outline.forEach(([x, y], i) => {
    const [nx, ny] = outline[(i + 1) % outline.length];
    d += `${n(x)} ${n(y)} ${n((x + nx) / 2)} ${n((y + ny) / 2)} `;
  });
  return `${d}Z`;
}

/** Motif du papier entre deux hauteurs, en un seul chemin. */
export function ruling(paper: Paper, top: number, bottom: number): { d: string; dots: boolean } {
  let d = "";
  const first = Math.ceil(top / GAP) * GAP;
  if (paper === "ruled" || paper === "grid") for (let y = first; y <= bottom; y += GAP) d += `M0 ${y}H${PAGE_WIDTH}`;
  if (paper === "grid") for (let x = GAP; x < PAGE_WIDTH; x += GAP) d += `M${x} ${top}V${bottom}`;
  if (paper === "dots") for (let y = first; y <= bottom; y += GAP) for (let x = GAP; x < PAGE_WIDTH; x += GAP) d += `M${x} ${y}h0.01`;
  return { d, dots: paper === "dots" };
}

export const RULE_STYLE = { line: "rgba(62,108,190,0.14)", dot: "rgba(70,80,120,0.34)", margin: "rgba(217,54,79,0.45)" };

export function toSvg(strokes: Stroke[], paper: Paper, sensitivity: number): string {
  // L'image est recadrée sur l'écriture ; les traits gardent leurs coordonnées pour la réouverture.
  const ys = strokes.flatMap((s) => s.points.map((p) => p[1]));
  const top = ys.length ? Math.floor(Math.max(0, Math.min(...ys) - 40)) : 0;
  const height = Math.ceil(Math.max(160, ys.length ? Math.max(...ys) + 40 - top : 0));
  const { d, dots } = ruling(paper, top, top + height);
  const lines = d
    ? `<path d="${d}" fill="none" stroke="${dots ? RULE_STYLE.dot : RULE_STYLE.line}" stroke-width="${dots ? 2.4 : 1}" stroke-linecap="round"/>`
    : "";
  const ink = strokes
    .map((s) => `<path fill="${s.color}"${s.tool === "marker" ? ' fill-opacity="0.45" style="mix-blend-mode:multiply"' : ""} d="${pathOf(s, sensitivity)}"/>`)
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 ${top} ${PAGE_WIDTH} ${height}" width="${PAGE_WIDTH}" height="${height}"><rect y="${top}" width="100%" height="${height}" fill="${SHEET}"/>${lines}<metadata>${JSON.stringify({ paper, strokes })}</metadata>${ink}</svg>`;
}

export function fromSvg(svg: string): { paper: Paper; strokes: Stroke[] } | null {
  const json = /<metadata>(.*?)<\/metadata>/s.exec(svg)?.[1];
  return json ? (JSON.parse(json) as { paper: Paper; strokes: Stroke[] }) : null;
}

/** Gomme : retire les traits entiers passés à moins de `reach` du point. */
export const erase = (strokes: Stroke[], x: number, y: number, reach = 12) =>
  strokes.filter((s) => !s.points.some(([px, py]) => Math.hypot(px - x, py - y) < reach));
