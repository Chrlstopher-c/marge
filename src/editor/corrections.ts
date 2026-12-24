/** Orthographe vite, grammaire à la pause, et de quoi appliquer une correction d'un geste. */
import { type Diagnostic, forEachDiagnostic, setDiagnostics, setDiagnosticsEffect } from "@codemirror/lint";
import { type EditorState, type Extension, StateEffect } from "@codemirror/state";
import { EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view";
import { api, type Issue, type Settings } from "../api";

/** Relance la correction sans toucher au texte (mot ajouté, réglage changé). */
export const recheck = StateEffect.define<null>();

export type Kind = Issue["kind"];
export type Correction = { kind: Kind; from: number; word: string; fix: string | null; message: string };
type Found = Diagnostic & { source: Kind; fix: string | null };

export type CorrectionHooks = {
  settings: () => Settings;
  onCorrections: (list: Correction[]) => void;
  onProblem: (kind: Kind, error: string | null) => void;
};

const ignored = new Set<string>();

export function collect(state: EditorState): Correction[] {
  const list: Correction[] = [];
  forEachDiagnostic(state, (d, from, to) => {
    const { source: kind, fix, message } = d as Found;
    list.push({ kind, from, word: state.sliceDoc(from, to), fix, message });
  });
  return list.sort((a, b) => a.from - b.from);
}

/** Remplace le texte et retire aussitôt les alertes devenues fausses. */
export function fixAt(view: EditorView, from: number, to: number, insert: string) {
  view.dispatch({ changes: { from, to, insert }, userEvent: "input.fix" });
  const rest: Diagnostic[] = [];
  forEachDiagnostic(view.state, (d, start, end) => {
    if (end < from || start > from + insert.length) rest.push({ ...d, from: start, to: end });
  });
  view.dispatch(setDiagnostics(view.state, rest));
}

export function applyCorrection(view: EditorView, item: Correction) {
  if (item.fix !== null) fixAt(view, item.from, item.from + item.word.length, item.fix);
}

function toDiagnostic(issue: Issue, state: EditorState): Found {
  const word = state.sliceDoc(issue.from, issue.to);
  const actions: NonNullable<Diagnostic["actions"]>[number][] = issue.suggestions.slice(0, 3).map((s) => ({
    name: s || "Retirer",
    apply: (view, from, to) => fixAt(view, from, to, s),
  }));
  if (issue.kind === "spelling")
    actions.push({
      name: "Ajouter au dictionnaire",
      markClass: "quiet",
      apply: (view) => void api.addWord(word).then(() => view.dispatch({ effects: recheck.of(null) })),
    });
  actions.push({
    name: "Ignorer",
    markClass: "quiet",
    apply: (view) => {
      ignored.add(`${issue.kind}:${word}`);
      view.dispatch({ effects: recheck.of(null) });
    },
  });
  return {
    from: issue.from,
    to: issue.to,
    severity: issue.kind === "spelling" ? "error" : "warning",
    source: issue.kind,
    message: issue.message,
    fix: issue.suggestions[0] ?? null,
    actions,
  };
}

export function corrections(isHtml: boolean, hooks: CorrectionHooks): Extension {
  return ViewPlugin.fromClass(
    class {
      timers: number[] = [];
      dead = false;
      constructor(readonly view: EditorView) {
        this.schedule(40, 300);
      }
      update(u: ViewUpdate) {
        const forced = u.transactions.some((t) => t.effects.some((e) => e.is(recheck)));
        if (forced) this.schedule(0, 0);
        else if (u.docChanged) this.schedule(250, 1100);
        if (u.docChanged || u.transactions.some((t) => t.effects.some((e) => e.is(setDiagnosticsEffect))))
          hooks.onCorrections(collect(u.state));
      }
      schedule(spelling: number, grammar: number) {
        this.timers.forEach(clearTimeout);
        this.timers = [
          window.setTimeout(() => void this.run("spelling"), spelling),
          window.setTimeout(() => void this.run("grammar"), grammar),
        ];
      }
      async run(kind: Kind) {
        const { doc } = this.view.state;
        const s = hooks.settings();
        const enabled = kind === "spelling" ? s.spelling : s.grammar && !s.lightMode;
        let issues: Issue[] = [];
        if (enabled) {
          try {
            issues = await (kind === "spelling" ? api.spell : api.grammar)(doc.toString(), s.lang, isHtml);
          } catch (error) {
            hooks.onProblem(kind, String(error));
            return;
          }
        }
        hooks.onProblem(kind, null);
        // Le texte a changé entre-temps : les positions ne valent plus rien.
        if (this.dead || this.view.state.doc !== doc) return;
        const keep: Diagnostic[] = [];
        forEachDiagnostic(this.view.state, (d, from, to) => {
          if (d.source !== kind) keep.push({ ...d, from, to });
        });
        const fresh = issues
          .filter((i) => i.to <= doc.length && !ignored.has(`${i.kind}:${doc.sliceString(i.from, i.to)}`))
          .map((i) => toDiagnostic(i, this.view.state));
        this.view.dispatch(setDiagnostics(this.view.state, [...keep, ...fresh]));
      }
      destroy() {
        this.dead = true;
        this.timers.forEach(clearTimeout);
      }
    },
  );
}
