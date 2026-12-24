import "@fontsource-variable/fraunces/opsz.css";
import "@fontsource-variable/fraunces/opsz-italic.css";
import "@fontsource-variable/instrument-sans/wght.css";
import "@fontsource/caveat/latin-600.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/shell.css";
import "./styles/library.css";
import "./styles/note.css";
import "./styles/editor.css";
import "./styles/ink.css";
import "./styles/overlays.css";

createRoot(document.getElementById("root")!).render(<App />);
