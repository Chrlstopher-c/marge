/** La marge : chaque correction est annotée à la main en face de sa ligne. */
import { setDiagnosticsEffect } from "@codemirror/lint";
import { RangeSet } from "@codemirror/state";
import { type EditorView, GutterMarker, gutter } from "@codemirror/view";
import { applyCorrection, collect, type Correction } from "./corrections";

const ROW = 32;

class MarginNote extends GutterMarker {
  constructor(readonly items: Correction[], readonly room: number) {
    super();
  }
  key() {
    return `${this.room}|${this.items.map((i) => `${i.from}:${i.fix}`).join()}`;
  }
  eq(other: MarginNote) {
    return this.key() === other.key();
  }
  toDOM(view: EditorView) {
    const box = document.createElement("div");
    box.className = "mnote";
    const shown = this.items.slice(0, this.room);
    shown.forEach((item, index) => {
      const button = document.createElement("button");
      button.className = item.kind;
      button.textContent = item.fix === null ? `${item.word} ?` : item.fix || `retirer « ${item.word} »`;
      if (index === shown.length - 1 && this.items.length > shown.length) button.textContent += `  +${this.items.length - shown.length}`;
      button.title = item.message;
      button.onmousedown = (e) => e.preventDefault();
      button.onclick = () => applyCorrection(view, item);
      box.append(button);
    });
    return box;
  }
}

export const margin = gutter({
  class: "cm-margin",
  lineMarker(view, block) {
    const items = collect(view.state).filter((c) => c.from >= block.from && c.from <= block.to);
    return items.length ? new MarginNote(items, Math.max(1, Math.floor(block.height / ROW))) : null;
  },
  lineMarkerChange: (u) => u.transactions.some((t) => t.effects.some((e) => e.is(setDiagnosticsEffect))),
  initialSpacer: () => new MarginNote([], 0),
  markers: () => RangeSet.empty,
});
