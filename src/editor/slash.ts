/** « / » en début de ligne : les blocs sans retenir la syntaxe Markdown. */
import { autocompletion, type Completion, type CompletionContext } from "@codemirror/autocomplete";
import type { EditorView } from "@codemirror/view";

const today = () => new Intl.DateTimeFormat("fr-FR", { dateStyle: "full" }).format(new Date());

const insert = (text: () => string, caret?: number) => (view: EditorView, _: Completion, from: number, to: number) => {
  const value = text();
  view.dispatch({ changes: { from, to, insert: value }, selection: { anchor: from + (caret ?? value.length) } });
};

export function slashMenu(draw: () => void) {
  const glyphs = new Map<string, string>();
  const block = (glyph: string, label: string, name: string, detail: string, apply: Completion["apply"]): Completion => {
    glyphs.set(label, glyph);
    return { label, displayLabel: name, detail, apply };
  };
  const options: Completion[] = [
    block("H1", "/titre", "Titre", "#", insert(() => "# ")),
    block("H2", "/soustitre", "Sous-titre", "##", insert(() => "## ")),
    block("•", "/liste", "Liste", "-", insert(() => "- ")),
    block("✓", "/tache", "Case à cocher", "- [ ]", insert(() => "- [ ] ")),
    block("”", "/citation", "Citation", ">", insert(() => "> ")),
    block("</>", "/code", "Bloc de code", "```", insert(() => "```\n\n```", 4)),
    block("—", "/separateur", "Séparateur", "---", insert(() => "---\n")),
    block("31", "/date", "Date du jour", "", insert(today)),
    block("✎", "/dessin", "Dessin à la main", "Ctrl+D", (view, _, from, to) => {
      view.dispatch({ changes: { from, to } });
      draw();
    }),
  ];
  // Sans priorité, CodeMirror trierait les blocs par ordre alphabétique.
  options.forEach((option, index) => (option.boost = options.length - index));
  return autocompletion({
    icons: false,
    addToOptions: [
      {
        position: 20,
        render: (completion) => {
          const tile = document.createElement("span");
          tile.className = "slash-glyph";
          tile.textContent = glyphs.get(completion.label) ?? "";
          return tile;
        },
      },
    ],
    override: [
      (context: CompletionContext) => {
        const word = context.matchBefore(/\/\p{L}*/u);
        if (!word || context.state.sliceDoc(context.state.doc.lineAt(word.from).from, word.from).trim()) return null;
        return { from: word.from, options, validFor: /^\/\p{L}*$/u };
      },
    ],
  });
}
