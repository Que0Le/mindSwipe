import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "katex/dist/katex.min.css";
import "./css/styles.css";
import "./css/buttons.css";
import "./css/rich.css";
import "./css/classroom.css";
import "./css/class-home.css";
import "./css/question.css";
import "./css/editor.css";
import "./css/class-page.css";
import "./css/library.css";
import "./css/explore.css";
import "./css/market.css";
import "./css/settings.css";
import "./css/graph.css";
import "./css/live.css";
import "./css/fields.css";
import { applyTheme } from "./themeStore";
import { startNav } from "./nav";

// the chosen colours before the first paint
applyTheme();
startNav();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// Register the service worker only in a production build. In dev it interferes
// with Vite's HMR, and we don't need offline-shell behaviour while developing.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Non-fatal: the app runs fine without the shell cache.
    });
  });
}
