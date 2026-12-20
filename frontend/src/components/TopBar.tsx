import type { MouseEvent, ReactNode } from "react";
import PersonaSwitcher from "./PersonaSwitcher";
import { okToLeave } from "../nav";
import { usePersonaActions } from "./personaActions";

interface Props {
  /** Leads to the home page. Left out on the home page itself: the logo then
   *  goes back to the top. */
  onHome?: () => void;
  /** The page's navigation (←, tabs, its main action), between the logo and
   *  the person: set off from the logo by a divider. */
  nav?: ReactNode;
  navLabel?: string;
  /** The page itself: no link that leads to it. */
  here?: "graph" | "join";
}

/** A link that stays in the app; a new tab or window is left to the browser. */
const inApp = (go: () => void) => (e: MouseEvent) => {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  go();
};

/** The bar on top of the home page, the classroom and Explore: the logo (a
 *  link home), the page's navigation, Live practice, the graph page, and who is signed in, so
 *  that never goes out of view. */
export default function TopBar({ onHome, nav, navLabel, here }: Props) {
  const { onGraph, onJoin } = usePersonaActions();
  return (
    <header className={`topbar ${nav ? "has-nav" : ""}`}>
      <a
        className="brand"
        href="/"
        aria-label="mindSwipe"
        onClick={inApp(() => {
          if (onHome) void okToLeave().then((ok) => ok && onHome());
          else window.scrollTo({ top: 0, behavior: "smooth" });
        })}
      >
        <span className="brand-long">mindSwipe</span>
        <span className="brand-short" aria-hidden="true">
          mS
        </span>
      </a>
      {nav && (
        <>
          <span className="topbar-divider" aria-hidden="true" />
          <nav className="topbar-nav" aria-label={navLabel}>
            {nav}
          </nav>
        </>
      )}
      <span className="topbar-space" />
      {here !== "join" && (
        <a className="topbar-link" href="/join" aria-label="Live practice" title="Live practice" onClick={inApp(onJoin)}>
          <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
            <circle cx="7.5" cy="7" r="3" />
            <path d="M2 17c0-3.5 2.3-5.5 5.5-5.5S13 13.5 13 17M15.5 6v6M12.5 9h6" />
          </svg>
          <span>Live practice</span>
        </a>
      )}
      {here !== "graph" && (
        <a className="topbar-link" href="/graph" aria-label="Graph" title="Graph of a function" onClick={inApp(onGraph)}>
          <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden="true">
            <path d="M3 2v15h15" strokeWidth="1.5" />
            <path d="M6 4c2 12 8 12 10 0" strokeWidth="2" />
          </svg>
          <span>Graph</span>
        </a>
      )}
      <PersonaSwitcher />
    </header>
  );
}
