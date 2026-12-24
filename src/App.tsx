import { getCurrentWindow } from "@tauri-apps/api/window";
import { BookOpen, Moon, PenLine, Settings as Gear, SquarePen, Sun } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { api, type Library as Contents, type Note, type Settings } from "./api";
import { drawingChanged } from "./editor/drawings";
import { recheck } from "./editor/corrections";
import { joinName, paintNotebooks, splitName } from "./lib";
import { Library } from "./library/Library";
import { NoteScreen, type Mode } from "./note/NoteScreen";
import { Palette, type Action } from "./Palette";
import { Sidebar, type Filter } from "./Sidebar";
import { useToasts } from "./ui/toasts";
import { useNote } from "./useNote";

// Chargés à la demande : le démarrage reste rapide.
const InkSheet = lazy(() => import("./ink/InkSheet"));
const SettingsPanel = lazy(() => import("./SettingsPanel"));

const newDrawingId = () => `d-${Date.now().toString(36)}`;
const storedPins = (): string[] => JSON.parse(localStorage.getItem("pins") ?? "[]");
const systemDark = () => matchMedia("(prefers-color-scheme: dark)").matches;

export function App() {
  const [settings, setSettings] = useState<Settings | null>(null);
  useEffect(() => void api.settings().then(setSettings), []);
  return settings ? <Shell settings={settings} setSettings={setSettings} /> : null;
}

function Shell({ settings, setSettings }: { settings: Settings; setSettings: (s: Settings) => void }) {
  const [contents, setContents] = useState<Contents>({ notebooks: [], notes: [] });
  const [trashed, setTrashed] = useState<Note[]>([]);
  const [filter, setFilter] = useState<Filter>({ kind: "all" });
  const [pins, setPins] = useState(storedPins);
  const [mode, setMode] = useState<Mode>("source");
  const [drawing, setDrawing] = useState<string | null>(null);
  const [panel, setPanel] = useState<"palette" | "settings" | null>(null);
  const [adding, setAdding] = useState(false);
  const [collapsed, setCollapsed] = useState(() => innerWidth < 900 || localStorage.getItem("collapsed") === "yes");
  const [toasts, toast] = useToasts();
  const night = settings.theme === "nuit" || (settings.theme === "auto" && systemDark());

  const fail = useCallback((e: unknown) => toast({ text: String(e), error: true }), [toast]);
  const refresh = useCallback(() => {
    void api.list().then((next) => {
      paintNotebooks(next.notebooks);
      setContents(next);
    }).catch(fail);
    void api.listTrash().then(setTrashed).catch(fail);
  }, [fail]);
  const note = useNote(settings, {
    toast: (text, error) => toast({ text, error }),
    drawing: setDrawing,
    newDrawing: () => insertDrawing(),
    saved: refresh,
  });

  const savePins = (next: string[]) => {
    setPins(next);
    localStorage.setItem("pins", JSON.stringify(next));
  };
  const repin = (from: string, to: string | null) => {
    if (from === to || !pins.includes(from)) return;
    savePins(to ? pins.map((p) => (p === from ? to : p)) : pins.filter((p) => p !== from));
  };

  /** Quitte la note ouverte ; un « note-3.md » prend alors le nom de son titre. */
  const leave = async () => {
    const left = await note.close();
    if (!left) return;
    const named = await api.retitle(left);
    repin(left, named);
    if (named !== left && localStorage.getItem("last") === left) localStorage.setItem("last", named);
  };
  const open = async (name: string) => {
    try {
      if (name !== note.name) await leave();
      await note.open(name);
      localStorage.setItem("last", name);
      refresh();
    } catch (e) {
      fail(e);
    }
  };
  const showLibrary = (next: Filter = filter) => {
    setFilter(next);
    void leave().then(refresh).catch(fail);
  };
  const create = async (content = ""): Promise<boolean> => {
    try {
      const name = await api.create(filter.kind === "notebook" ? filter.value : "", content);
      await open(name);
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  };

  const insertDrawing = () => {
    const view = note.view.current;
    const open = note.doc.current?.name;
    if (!view || !open || /\.html?$/i.test(open)) return;
    const id = newDrawingId();
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    const prefix = open.includes("/") ? "../" : "";
    const text = `${line.length ? "\n\n" : ""}![Dessin](${prefix}dessins/${id}.svg)\n`;
    view.dispatch({ changes: { from: line.to, insert: text }, selection: { anchor: line.to + text.length } });
    setDrawing(id);
  };
  const draw = async () => {
    if (note.doc.current || (await create())) insertDrawing();
  };

  const changeSettings = (next: Settings) => {
    void api.saveSettings(next).then(() => {
      setSettings(next);
      if (next.notesDir !== settings.notesDir) showLibrary({ kind: "all" });
      requestAnimationFrame(() => note.view.current?.dispatch({ effects: recheck.of(null) }));
    }, fail);
  };

  const relocate = async (to: string) => {
    const from = note.name;
    if (!from || to === from) return;
    try {
      await note.close();
      const moved = await api.rename(from, to).catch(async (e) => {
        await note.open(from);
        throw e;
      });
      repin(from, moved);
      await note.open(moved);
      localStorage.setItem("last", moved);
      refresh();
    } catch (e) {
      fail(e);
    }
  };

  const trash = async (name: string) => {
    try {
      if (name === note.name) await note.close();
      const id = await api.trash(name);
      const wasPinned = pins.includes(name);
      repin(name, null);
      refresh();
      toast({
        text: "Note mise à la corbeille",
        action: {
          label: "Annuler",
          run: () => void api.restore(id).then((back) => {
            if (wasPinned) savePins([...storedPins(), back]);
            refresh();
          }, fail),
        },
      });
    } catch (e) {
      fail(e);
    }
  };
  const restore = (id: string) =>
    void api.restore(id).then((back) => {
      toast({ text: "Note restaurée", action: { label: "Ouvrir", run: () => void open(back) } });
      refresh();
    }, fail);

  const exportAs = async (format: string) => {
    try {
      await note.save();
      toast({ text: `Exporté : ${await api.export(note.doc.current!.name, format)}` });
    } catch (e) {
      fail(e);
    }
  };
  const togglePin = (name: string) => savePins(pins.includes(name) ? pins.filter((p) => p !== name) : [...pins, name]);
  const collapse = () => setCollapsed((c) => {
    localStorage.setItem("collapsed", c ? "no" : "yes");
    return !c;
  });
  const flipTheme = () => changeSettings({ ...settings, theme: night ? "jour" : "nuit" });

  useEffect(() => {
    const narrow = matchMedia("(max-width: 899px)");
    const follow = () => setCollapsed(narrow.matches || localStorage.getItem("collapsed") === "yes");
    narrow.addEventListener("change", follow);
    return () => narrow.removeEventListener("change", follow);
  }, []);

  useEffect(() => {
    refresh();
    const closing = getCurrentWindow().onCloseRequested(async (event) => {
      try {
        await note.save();
      } catch (e) {
        event.preventDefault();
        toast({ text: `Impossible d’enregistrer, fenêtre gardée ouverte : ${e}`, error: true });
      }
    });
    return () => void closing.then((off) => off());
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = night ? "nuit" : "jour";
    root.dataset.font = settings.font;
    root.style.setProperty("--size", `${settings.fontSize}px`);
    root.classList.toggle("ruled", settings.ruled);
    root.classList.toggle("no-margin", !settings.marginNotes);
    root.classList.toggle("still", !settings.animations || settings.lightMode);
  }, [settings, night]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.altKey || drawing) return;
      const run: Record<string, () => void> = {
        n: () => void create(),
        p: () => setPanel("palette"),
        k: () => setPanel("palette"),
        l: () => showLibrary({ kind: "all" }),
        d: () => void draw(),
        s: () => void note.save(),
        e: () => setMode((m) => (m === "source" ? "split" : m === "split" ? "preview" : "source")),
        ",": () => setPanel("settings"),
        "\\": collapse,
      };
      const action = run[e.key.toLowerCase()];
      if (!action) return;
      e.preventDefault();
      e.stopPropagation();
      action();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  const live = pins.filter((p) => contents.notes.some((n) => n.name === p));
  const shown = filter.kind === "trash" ? trashed : contents.notes.filter((n) =>
    filter.kind === "all" ? true
      : filter.kind === "pinned" ? pins.includes(n.name)
      : filter.kind === "notebook" ? n.notebook === filter.value
      : n.tags.includes(filter.value));
  const actions: Action[] = [
    { label: "Nouvelle note", icon: SquarePen, hint: "Ctrl N", run: () => void create() },
    { label: "Feuille manuscrite", icon: PenLine, hint: "Ctrl D", run: () => void draw() },
    { label: "Bibliothèque", icon: BookOpen, hint: "Ctrl L", run: () => showLibrary({ kind: "all" }) },
    { label: "Réglages", icon: Gear, hint: "Ctrl ,", run: () => setPanel("settings") },
    { label: night ? "Copie de jour" : "Copie de nuit", icon: night ? Sun : Moon, run: flipTheme },
  ];
  const [notebook] = splitName(note.name ?? "");

  return (
    <div className={collapsed ? "app collapsed" : "app"}>
      <Sidebar library={contents} pinned={live.length} filter={note.name ? null : filter} collapsed={collapsed} night={night}
        adding={adding} setAdding={(v) => { if (v && collapsed) collapse(); setAdding(v); }}
        onFilter={showLibrary} onNew={() => void create()} onDraw={() => void draw()} onSearch={() => setPanel("palette")}
        onSettings={() => setPanel("settings")} onTheme={flipTheme} onCollapse={collapse}
        onCreateNotebook={(value) => void api.createNotebook(value).then(() => showLibrary({ kind: "notebook", value }), fail)} />
      <div className="stage">
        {!note.name && (
          <Library key={filter.kind + ("value" in filter ? filter.value : "")} filter={filter} notes={shown} all={contents.notes}
            notebooks={contents.notebooks} pins={pins} onOpen={(n) => void open(n)} onPin={togglePin} onTrash={(n) => void trash(n)}
            onRestore={restore} onCapture={(text) => void create(text ? `# ${text}\n\n` : "")} onDraw={() => void draw()}
            onFilter={showLibrary} onAddNotebook={() => { if (collapsed) collapse(); setAdding(true); }} />
        )}
        <NoteScreen note={note} settings={settings} night={night} mode={mode} setMode={setMode} notebooks={contents.notebooks}
          pinned={pins.includes(note.name ?? "")} onBack={() => showLibrary()}
          onMove={(target) => note.name && target !== notebook && void relocate(joinName(target, splitName(note.name)[1]))}
          onRename={(value) => value && void relocate(joinName(notebook, /\.\w+$/.test(value) ? value : `${value}.md`))}
          onPin={() => note.name && togglePin(note.name)} onDraw={insertDrawing} onExport={(f) => void exportAs(f)}
          onTrash={() => note.name && void trash(note.name)} />
      </div>
      <Suspense>
        {drawing && <InkSheet id={drawing} settings={settings} onClose={() => setDrawing(null)}
          onSaved={(id) => { note.view.current?.dispatch({ effects: drawingChanged.of(id) }); refresh(); }} />}
        {panel === "settings" && <SettingsPanel settings={settings} onChange={changeSettings} onClose={() => setPanel(null)} />}
      </Suspense>
      {panel === "palette" && <Palette actions={actions} onOpen={(n) => void open(n)} onClose={() => setPanel(null)} />}
      {toasts}
    </div>
  );
}
