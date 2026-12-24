/** Couleurs des carnets : elles servent à les reconnaître, pas à décorer. */
const COVERS = ["#d9536b", "#3f74d6", "#168f73", "#c9791c", "#7f62c4", "#c2568a", "#24849c", "#6d7f36"];

const painted = new Map<string, string>();
const slot = (name: string) => {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return hash % COVERS.length;
};

/** Deux carnets n'ont la même couleur que lorsqu'il n'en reste plus de libre. */
export function paintNotebooks(names: string[]) {
  painted.clear();
  const taken = new Set<number>();
  for (const name of [...names].sort()) {
    let i = slot(name);
    for (let step = 0; step < COVERS.length && taken.has(i); step++) i = (i + 1) % COVERS.length;
    taken.add(i);
    painted.set(name, COVERS[i]);
  }
}

export const notebookColor = (name: string) => painted.get(name) ?? COVERS[slot(name)];

const day = 86_400_000;
const shortDate = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" });
const startOfDay = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);

export function ago(ms: number): string {
  const delta = Date.now() - ms;
  if (delta < 60_000) return "à l'instant";
  if (delta < 3_600_000) return `il y a ${Math.floor(delta / 60_000)} min`;
  if (startOfDay(ms) === startOfDay(Date.now())) return `il y a ${Math.floor(delta / 3_600_000)} h`;
  if (startOfDay(Date.now()) - startOfDay(ms) <= day) return "hier";
  return shortDate.format(ms);
}

export function period(ms: number): string {
  const days = Math.round((startOfDay(Date.now()) - startOfDay(ms)) / day);
  if (days <= 0) return "Aujourd’hui";
  if (days < 7) return "Cette semaine";
  if (days < 31) return "Ce mois-ci";
  return "Plus ancien";
}

export const isHtml = (name: string) => /\.html?$/i.test(name);
export const splitName = (name: string): [notebook: string, file: string] => {
  const slash = name.indexOf("/");
  return slash < 0 ? ["", name] : [name.slice(0, slash), name.slice(slash + 1)];
};
export const joinName = (notebook: string, file: string) => (notebook ? `${notebook}/${file}` : file);
export const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/** Titre affiché d'un texte : sa première ligne parlante. */
export function titleOf(content: string): string {
  for (const line of content.split("\n")) {
    const title = line.replace(/^\s*(#+\s|[-*+>]\s(\[.\]\s)?)/, "").replace(/[*`]/g, "").trim();
    if (title && !title.startsWith("!") && !title.startsWith("<")) return title;
  }
  return "Sans titre";
}
export const countWords = (content: string) =>
  (content.replace(/!?\[[^\]]*\]\([^)]*\)/g, " ").match(/\p{L}+(['’-]\p{L}+)*/gu) ?? []).length;
