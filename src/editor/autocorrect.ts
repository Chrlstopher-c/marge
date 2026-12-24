import { isolateHistory } from "@codemirror/commands";
import { syntaxTree } from "@codemirror/language";
import { EditorView } from "@codemirror/view";

// Uniquement des fautes sans aucune lecture valide, en français comme en anglais.
const SAFE: Record<string, string> = {
  parceque: "parce que",
  biensur: "bien sûr",
  "malgrés": "malgré",
  aplication: "application",
  "développment": "développement",
  apres: "après",
  deja: "déjà",
  tres: "très",
  voila: "voilà",
  teh: "the",
  recieve: "receive",
  seperate: "separate",
};

export const autocorrect = (enabled: () => boolean) =>
  EditorView.inputHandler.of((view, from, to, text) => {
    if (!enabled() || !/^[ .,;!?]$/.test(text)) return false;
    const line = view.state.doc.lineAt(from);
    const word = /(?<![\p{L}\p{N}_./\\`-])\p{L}+$/u.exec(line.text.slice(0, from - line.from))?.[0];
    if (!word) return false;
    const fix = SAFE[word.toLowerCase()];
    if (!fix || /Code|URL|Link|HTML/.test(syntaxTree(view.state).resolveInner(from, -1).name)) return false;
    const cased = word[0] === word[0].toUpperCase() ? fix[0].toUpperCase() + fix.slice(1) : fix;
    // La frappe d'abord, la correction ensuite : Ctrl+Z n'annule que la correction.
    view.dispatch({ changes: { from, to, insert: text }, selection: { anchor: from + text.length }, userEvent: "input.type" });
    view.dispatch({ changes: { from: from - word.length, to: from, insert: cased }, annotations: isolateHistory.of("full") });
    return true;
  });
