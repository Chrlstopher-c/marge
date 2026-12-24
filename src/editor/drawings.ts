import { StateEffect, StateField, type EditorState, type Extension } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, WidgetType } from "@codemirror/view";
import { api } from "../api";
import { svgUrl } from "../lib";

/** Un dessin vient d'être modifié : il faut recharger son image. */
export const drawingChanged = StateEffect.define<string>();

class Drawing extends WidgetType {
  constructor(readonly id: string, readonly version: number, readonly edit: (id: string) => void) {
    super();
  }
  eq(other: Drawing) {
    return other.id === this.id && other.version === this.version;
  }
  toDOM(view: EditorView) {
    const figure = document.createElement("div");
    figure.className = "drawing";
    const open = document.createElement("button");
    open.className = "drawing-open";
    open.title = "Reprendre ce dessin";
    open.onclick = () => this.edit(this.id);
    const image = new Image();
    image.alt = "Dessin manuscrit";
    image.onload = () => view.requestMeasure();
    api.readDrawing(this.id).then(
      (svg) => (image.src = svgUrl(svg)),
      () => (open.textContent = "Feuille vide, clique pour écrire"),
    );
    open.append(image);
    const remove = document.createElement("button");
    remove.className = "drawing-remove";
    remove.title = "Retirer de la note (le fichier reste dans dessins/)";
    remove.setAttribute("aria-label", "Retirer le dessin de la note");
    remove.textContent = "×";
    remove.onclick = () => {
      const marker = `dessins/${this.id}.svg`;
      const line = view.state.doc.lineAt(view.posAtDOM(figure));
      if (!line.text.includes(marker)) return;
      const rest = line.text.replace(new RegExp(`!\\[[^\\]]*\\]\\((?:\\.\\./)?${marker}\\)`), "");
      const to = rest ? line.to : Math.min(view.state.doc.length, line.to + 1);
      view.dispatch({ changes: { from: line.from, to, insert: rest }, userEvent: "delete" });
    };
    figure.append(open, remove);
    return figure;
  }
}

const IMAGE = /!\[[^\]]*\]\((?:\.\.\/)?dessins\/([A-Za-z0-9-]+)\.svg\)/g;

/** Affiche chaque dessin à la place de sa ligne Markdown (ou dessous quand on l'édite). */
export function drawings(edit: (id: string) => void): Extension {
  const versions = new Map<string, number>();
  const build = (state: EditorState) => {
    const found = [];
    for (let n = 1; n <= state.doc.lines; n++) {
      const line = state.doc.line(n);
      if (!line.text.includes("dessins/")) continue;
      const matches = [...line.text.matchAll(IMAGE)];
      const alone = matches.length === 1 && line.text.trim() === matches[0][0];
      const editing = state.selection.ranges.some((r) => r.from <= line.to && r.to >= line.from);
      for (const match of matches) {
        const widget = new Drawing(match[1], versions.get(match[1]) ?? 0, edit);
        found.push(
          alone && !editing
            ? Decoration.replace({ widget, block: true }).range(line.from, line.to)
            : Decoration.widget({ widget, block: true, side: 1 }).range(line.to),
        );
      }
    }
    return Decoration.set(found);
  };
  return StateField.define<DecorationSet>({
    create: build,
    update(value, tr) {
      const changed = tr.effects.filter((e) => e.is(drawingChanged));
      for (const e of changed) versions.set(e.value, (versions.get(e.value) ?? 0) + 1);
      return tr.docChanged || tr.selection || changed.length ? build(tr.state) : value;
    },
    provide: (field) => EditorView.decorations.from(field),
  });
}
