import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { html } from "@codemirror/lang-html";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { EditorSelection, type Extension } from "@codemirror/state";
import { drawSelection, EditorView, keymap, placeholder } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { isHtml } from "../lib";
import { autocorrect } from "./autocorrect";
import { corrections, type CorrectionHooks } from "./corrections";
import { drawings } from "./drawings";
import { livePreview } from "./livePreview";
import { margin } from "./margin";
import { slashMenu } from "./slash";

export type EditorHooks = CorrectionHooks & {
  onChange: (content: string) => void;
  onDrawing: (id: string) => void;
  onNewDrawing: () => void;
};

const highlight = HighlightStyle.define([
  { tag: tags.heading, fontWeight: "600" },
  { tag: tags.strong, fontWeight: "700" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
  { tag: tags.monospace, fontFamily: "var(--mono)" },
  { tag: [tags.url, tags.link], color: "var(--blue)" },
  { tag: [tags.processingInstruction, tags.meta, tags.angleBracket, tags.contentSeparator], color: "var(--faint)" },
  { tag: tags.tagName, color: "var(--blue)" },
  { tag: [tags.attributeName, tags.comment], color: "var(--muted)" },
  { tag: [tags.attributeValue, tags.string], color: "var(--green)" },
]);

/** Ctrl+B et Ctrl+I : entoure la sélection, ou retire la marque si elle y est déjà. */
const wrap = (mark: string) => (view: EditorView) => {
  const n = mark.length;
  view.dispatch(
    view.state.changeByRange((r) => {
      const around = view.state.sliceDoc(r.from - n, r.from) === mark && view.state.sliceDoc(r.to, r.to + n) === mark;
      return around
        ? { changes: [{ from: r.from - n, to: r.from }, { from: r.to, to: r.to + n }], range: EditorSelection.range(r.from - n, r.to - n) }
        : { changes: [{ from: r.from, insert: mark }, { from: r.to, insert: mark }], range: EditorSelection.range(r.from + n, r.to + n) };
    }),
  );
  return true;
};

export function extensions(name: string, hooks: EditorHooks): Extension[] {
  const html_ = isHtml(name);
  return [
    hooks.settings().marginNotes ? margin : [],
    history(),
    drawSelection(),
    EditorView.lineWrapping,
    keymap.of([{ key: "Mod-b", run: wrap("**") }, { key: "Mod-i", run: wrap("*") }, ...defaultKeymap, ...historyKeymap, indentWithTab]),
    html_ ? html() : [markdown({ base: markdownLanguage }), livePreview, drawings(hooks.onDrawing), slashMenu(hooks.onNewDrawing)],
    syntaxHighlighting(highlight),
    autocorrect(() => hooks.settings().autocorrect && hooks.settings().lang !== "en"),
    corrections(html_, hooks),
    placeholder(html_ ? "<h1>Titre</h1>" : "Écris ici. Tape / pour les titres, listes et dessins."),
    EditorView.contentAttributes.of({ spellcheck: "false", "aria-label": "Contenu de la note" }),
    EditorView.updateListener.of((u) => {
      if (u.docChanged) hooks.onChange(u.state.doc.toString());
    }),
  ];
}
