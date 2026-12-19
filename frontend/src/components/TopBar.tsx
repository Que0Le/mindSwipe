import type { MouseEvent, ReactNode } from "react";
import PersonaSwitcher from "./PersonaSwitcher";
import { okToLeave } from "./classroom/format";
import { usePersonaActions } from "./personaActions";

interface Props {
  /** Leads to the home page. Left out on the home page itself: the logo then
   *  goes back to the top. */
  onHome?: () => void;
  /** The page's navigation (←, tabs, its main action), between the logo and
   *  the person: set off from the logo by a divider. */
  nav?: ReactNode;
  navLabel?: string;
  /** The graph page itself: no button that leads to it. */
  onGraphPage?: boolean;
}

/** A link that stays in the app, after asking about unsaved changes; a new tab
 *  or window is left to the browser. */
const inApp = (go: () => void) => (e: MouseEvent) => {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  void okToLeave().then((ok) => ok && go());
};

/** The bar on top of the home page, the classroom and Explore: the logo (a
 *  link home), the page's navigation, the graph page, and who is signed in, so
 *  that never goes out of view. */
export default function TopBar({ onHome, nav, navLabel, onGraphPage }: Props) {
  const { onGraph } = usePersonaActions();
  return (
    <header className={`topbar ${nav ? "has-nav" : ""}`}>
      <a
        className="brand"
        href="/"
        aria-label="mindSwipe"
        onClick={inApp(onHome ?? (() => window.scrollTo({ top: 0, behavior: "smooth" })))}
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
      {!onGraphPage && (
        <a className="topbar-graph" href="/graph" aria-label="Graph" title="Graph of a function" onClick={inApp(onGraph)}>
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
