/** Le Markdown se lit mis en forme : la syntaxe ne réapparaît que là où se trouve le curseur. */
import { syntaxTree } from "@codemirror/language";
import type { Range } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, WidgetType } from "@codemirror/view";

class Glyph extends WidgetType {
  constructor(readonly className: string) {
    super();
  }
  eq(other: Glyph) {
    return other.className === this.className;
  }
  toDOM() {
    const span = document.createElement("span");
    span.className = this.className;
    return span;
  }
}

class TaskBox extends WidgetType {
  constructor(readonly checked: boolean) {
    super();
  }
  eq(other: TaskBox) {
    return other.checked === this.checked;
  }
  toDOM(view: EditorView) {
    const box = document.createElement("button");
    box.className = this.checked ? "cm-task done" : "cm-task";
    box.setAttribute("role", "checkbox");
    box.setAttribute("aria-checked", String(this.checked));
    box.setAttribute("aria-label", "Tâche");
    box.onmousedown = (event) => {
      event.preventDefault();
      const line = view.state.doc.lineAt(view.posAtDOM(box));
      const found = /\[[ xX]\]/.exec(line.text);
      if (!found) return;
      const at = line.from + found.index + 1;
      view.dispatch({ changes: { from: at, to: at + 1, insert: this.checked ? " " : "x" } });
    };
    return box;
  }
}

const hidden = Decoration.replace({});
const bullet = Decoration.replace({ widget: new Glyph("cm-bullet") });
const rule = Decoration.replace({ widget: new Glyph("cm-hr") });

function build(view: EditorView): DecorationSet {
  const { state } = view;
  const { doc } = state;
  const out: Range<Decoration>[] = [];
  const touched = (from: number, to: number) => view.hasFocus && state.selection.ranges.some((r) => r.from <= to && r.to >= from);
  const onLine = (pos: number) => {
    const line = doc.lineAt(pos);
    return touched(line.from, line.to);
  };
  const hide = (from: number, to: number) => to > from && out.push(hidden.range(from, to));
  const onEachLine = (from: number, to: number, className: string) => {
    for (let pos = from; pos <= to; ) {
      const line = doc.lineAt(pos);
      out.push(Decoration.line({ class: className }).range(line.from));
      pos = line.to + 1;
    }
  };

  for (const { from, to } of view.visibleRanges) {
    syntaxTree(state).iterate({
      from,
      to,
      enter(node) {
        const { name } = node;
        if (name.startsWith("ATXHeading")) {
          out.push(Decoration.line({ class: `cm-h cm-h${name.slice(-1)}` }).range(doc.lineAt(node.from).from));
        } else if (name === "HeaderMark") {
          const line = doc.lineAt(node.from);
          if (node.from === line.from && doc.sliceString(node.from, node.from + 1) === "#" && !onLine(node.from))
            hide(node.from, Math.min(line.to, node.to + 1));
        } else if (name === "EmphasisMark" || name === "StrikethroughMark") {
          const parent = node.node.parent!;
          if (!touched(parent.from, parent.to)) hide(node.from, node.to);
        } else if (name === "InlineCode") {
          out.push(Decoration.mark({ class: "cm-code" }).range(node.from, node.to));
          if (!touched(node.from, node.to)) for (const mark of node.node.getChildren("CodeMark")) hide(mark.from, mark.to);
        } else if (name === "Link") {
          const [open, close] = node.node.getChildren("LinkMark");
          const sameLine = doc.lineAt(node.from).number === doc.lineAt(node.to).number;
          // Sans adresse, « [ceci] » est du texte : on n'y touche pas.
          if (!close || !node.node.getChild("URL") || close.from <= open.to) return;
          out.push(Decoration.mark({ class: "cm-link" }).range(open.to, close.from));
          if (sameLine && !touched(node.from, node.to)) {
            hide(open.from, open.to);
            hide(close.from, node.to);
          }
        } else if (name === "Blockquote") {
          onEachLine(node.from, node.to, "cm-quote");
        } else if (name === "QuoteMark") {
          if (!onLine(node.from)) hide(node.from, Math.min(doc.lineAt(node.from).to, node.to + 1));
        } else if (name === "ListMark") {
          const item = node.node.parent!;
          const task = item.getChild("Task");
          if (onLine(node.from)) return;
          if (task) hide(node.from, task.from);
          else if (item.parent?.name === "BulletList") out.push(bullet.range(node.from, node.to));
        } else if (name === "TaskMarker") {
          const checked = /x/i.test(doc.sliceString(node.from, node.to));
          const end = doc.lineAt(node.from).to;
          if (checked && end > node.to + 1) out.push(Decoration.mark({ class: "cm-done" }).range(node.to + 1, end));
          if (!onLine(node.from)) out.push(Decoration.replace({ widget: new TaskBox(checked) }).range(node.from, node.to));
        } else if (name === "HorizontalRule") {
          if (!onLine(node.from)) out.push(rule.range(node.from, node.to));
        } else if (name === "FencedCode") {
          onEachLine(node.from, node.to, "cm-codeblock");
        }
      },
    });
    for (let pos = from; pos <= to; ) {
      const line = doc.lineAt(pos);
      for (const tag of line.text.matchAll(/(?<=^|\s)#\p{L}[\p{L}\p{N}_-]*/gu)) {
        const start = line.from + tag.index;
        if (!/Code|URL/.test(syntaxTree(state).resolveInner(start + 1, 1).name))
          out.push(Decoration.mark({ class: "cm-tag" }).range(start, start + tag[0].length));
      }
      pos = line.to + 1;
    }
  }
  return Decoration.set(out, true);
}

export const livePreview = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = build(view);
    }
    update(u: ViewUpdate) {
      if (u.docChanged || u.selectionSet || u.viewportChanged || u.focusChanged || syntaxTree(u.startState) !== syntaxTree(u.state))
        this.decorations = build(u.view);
    }
  },
  { decorations: (plugin) => plugin.decorations },
);
