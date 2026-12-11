import type { ReactNode } from "react";
import type { Persona } from "../auth";
import PersonaSwitcher from "./PersonaSwitcher";

interface Props {
  /** Leads to the home page. Left out on the home page itself: the logo then
   *  goes back to the top. */
  onHome?: () => void;
  onSwitchPersona: (p: Persona) => void;
  onClassLogin: () => void;
  /** The page's navigation (←, tabs, its main action), between the logo and
   *  the person: set off from the logo by a divider. */
  nav?: ReactNode;
  navLabel?: string;
}

/** The bar on top of the home page, the classroom and Explore: the logo (a
 *  link home), the page's navigation, and who is signed in, so that never
 *  goes out of view. */
export default function TopBar({ onHome, onSwitchPersona, onClassLogin, nav, navLabel }: Props) {
  return (
    <header className={`topbar ${nav ? "has-nav" : ""}`}>
      <a
        className="brand"
        href="/"
        aria-label="mindSwipe"
        onClick={(e) => {
          if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return; // new tab: let the browser
          e.preventDefault();
          if (onHome) onHome();
          else window.scrollTo({ top: 0, behavior: "smooth" });
        }}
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
      <PersonaSwitcher onSwitch={onSwitchPersona} onClassLogin={onClassLogin} />
    </header>
  );
}
