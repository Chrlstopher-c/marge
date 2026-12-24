import { EditorState, Text } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, type Settings } from "./api";
import type { Correction, Kind } from "./editor/corrections";
import { extensions } from "./editor/setup";

type Doc = { name: string; modified: number; content: string; saved: string };
type Hooks = {
  toast: (text: string, error?: boolean) => void;
  drawing: (id: string) => void;
  newDrawing: () => void;
  saved: () => void;
};
export type SaveState = "saved" | "saving" | "error";

/** La note ouverte : chargement, sauvegarde automatique, corrections. */
export function useNote(settings: Settings, hooks: Hooks) {
  const [name, setName] = useState<string | null>(null);
  const [content, setContent] = useState("");
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [corrections, setCorrections] = useState<Correction[]>([]);
  const [problems, setProblems] = useState<Partial<Record<Kind, string>>>({});
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const doc = useRef<Doc | null>(null);
  const saveTimer = useRef<number>(undefined);
  const contentTimer = useRef<number>(undefined);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const live = useRef({ settings, hooks });
  live.current = { settings, hooks };

  // Les sauvegardes passent par une file : jamais deux écritures en parallèle.
  const save = useCallback(() => {
    window.clearTimeout(saveTimer.current);
    const next = queue.current.then(async () => {
      const d = doc.current;
      if (!d || d.content === d.saved) return;
      const text = d.content;
      setSaveState("saving");
      const result = await api.write(d.name, text, d.modified);
      if (result.name !== d.name) {
        live.current.hooks.toast(`Fichier modifié ailleurs : ta version est dans ${result.name}`, true);
        d.name = result.name;
        if (doc.current === d) setName(result.name);
      }
      d.modified = result.modified;
      d.saved = text;
      setSaveState("saved");
      live.current.hooks.saved();
    });
    queue.current = next.catch((error) => {
      setSaveState("error");
      live.current.hooks.toast(`Non enregistré : ${error}`, true);
    });
    return next;
  }, []);

  const load = useCallback((d: Doc) => {
    view.current ??= new EditorView();
    if (view.current.dom.parentElement !== host.current) host.current!.append(view.current.dom);
    const text = Text.of(d.content.split(/\r\n?|\n/));
    setCorrections([]);
    view.current.setState(
      EditorState.create({
        doc: text,
        selection: { anchor: text.length },
        extensions: extensions(d.name, {
          settings: () => live.current.settings,
          onDrawing: (id) => live.current.hooks.drawing(id),
          onNewDrawing: () => live.current.hooks.newDrawing(),
          onCorrections: setCorrections,
          onProblem: (kind, error) => setProblems((p) => ((p[kind] ?? null) === error ? p : { ...p, [kind]: error ?? undefined })),
          onChange: (value) => {
            d.content = value;
            window.clearTimeout(contentTimer.current);
            contentTimer.current = window.setTimeout(() => setContent(value), 150);
            window.clearTimeout(saveTimer.current);
            saveTimer.current = window.setTimeout(() => void save(), 500);
          },
        }),
      }),
    );
    view.current.scrollDOM.scrollTop = 0;
  }, [save]);

  const open = useCallback(async (target: string) => {
    await save();
    const file = await api.read(target);
    const d: Doc = { name: target, modified: file.modified, content: file.content, saved: file.content };
    doc.current = d;
    setName(target);
    setContent(file.content);
    setSaveState("saved");
    load(d);
    // La normalisation des fins de ligne par CodeMirror ne compte pas comme une modification.
    d.content = d.saved = view.current!.state.doc.toString();
    requestAnimationFrame(() => view.current?.focus());
  }, [save, load]);

  /** Enregistre et ferme ; retourne le nom de la note quittée. */
  const close = useCallback(async () => {
    await save();
    const left = doc.current?.name ?? null;
    window.clearTimeout(contentTimer.current);
    doc.current = null;
    setName(null);
    return left;
  }, [save]);

  // Recrée l'éditeur quand un réglage change sa structure.
  useEffect(() => {
    if (doc.current && view.current) load(doc.current);
  }, [settings, load]);

  return { name, content, saveState, corrections, problems, host, view, doc, save, open, close };
}

export type NoteHandle = ReturnType<typeof useNote>;
