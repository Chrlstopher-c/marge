import { invoke } from "@tauri-apps/api/core";

export type Line = { kind: "text" | "heading" | "bullet" | "todo" | "done" | "quote"; text: string };
export type Note = {
  name: string;
  notebook: string;
  title: string;
  preview: Line[];
  tags: string[];
  drawing: string | null;
  modified: number;
};
export type Library = { notebooks: string[]; notes: Note[] };
export type Issue = { from: number; to: number; kind: "spelling" | "grammar"; message: string; suggestions: string[] };
export type Lang = "auto" | "fr" | "en";
export type Paper = "plain" | "ruled" | "dots" | "grid";
export type Settings = {
  notesDir: string;
  theme: "auto" | "jour" | "nuit";
  font: "serif" | "sans" | "mono";
  fontSize: number;
  ruled: boolean;
  marginNotes: boolean;
  animations: boolean;
  spelling: boolean;
  grammar: boolean;
  autocorrect: boolean;
  lang: Lang;
  lightMode: boolean;
  penWidth: number;
  pressure: number;
  paper: Paper;
};

export const api = {
  settings: () => invoke<Settings>("get_settings"),
  saveSettings: (settings: Settings) => invoke<void>("set_settings", { settings }),
  list: (query = "") => invoke<Library>("list_notes", { query }),
  read: (name: string) => invoke<{ content: string; modified: number }>("read_note", { name }),
  create: (notebook = "", content = "") => invoke<string>("create_note", { notebook, content }),
  createNotebook: (name: string) => invoke<void>("create_notebook", { name }),
  write: (name: string, content: string, modified: number) =>
    invoke<{ name: string; modified: number }>("write_note", { name, content, modified }),
  rename: (name: string, to: string) => invoke<string>("rename_note", { name, to }),
  retitle: (name: string) => invoke<string>("retitle_note", { name }),
  trash: (name: string) => invoke<string>("trash_note", { name }),
  listTrash: () => invoke<Note[]>("list_trash"),
  restore: (id: string) => invoke<string>("restore_note", { id }),
  render: (content: string) => invoke<string>("render_markdown", { content }),
  export: (name: string, format: string) => invoke<string>("export_note", { name, format }),
  spell: (text: string, lang: Lang, html: boolean) => invoke<Issue[]>("check_spelling", { text, lang, html }),
  grammar: (text: string, lang: Lang, html: boolean) => invoke<Issue[]>("check_grammar", { text, lang, html }),
  addWord: (word: string) => invoke<void>("add_word", { word }),
  words: () => invoke<string[]>("list_words"),
  removeWord: (word: string) => invoke<void>("remove_word", { word }),
  saveDrawing: (id: string, svg: string) => invoke<void>("save_drawing", { id, svg }),
  readDrawing: (id: string) => invoke<string>("read_drawing", { id }),
  setInk: (active: boolean) => invoke<void>("set_ink", { active }),
};
