import type { Persona } from "../auth";
import PersonaSwitcher from "./PersonaSwitcher";

interface Props {
  /** Leads to the home page. Left out on the home page itself: the logo then
   *  goes back to the top. */
  onHome?: () => void;
  onSwitchPersona: (p: Persona) => void;
  onClassLogin: () => void;
}

/** The bar on top of the home page, the classroom and Explore: the logo (a
 *  link home) and who is signed in, so that never goes out of view. */
export default function TopBar({ onHome, onSwitchPersona, onClassLogin }: Props) {
  return (
    <header className="topbar">
      <a
        className="brand"
        href="/"
        onClick={(e) => {
          if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return; // new tab: let the browser
          e.preventDefault();
          if (onHome) onHome();
          else window.scrollTo({ top: 0, behavior: "smooth" });
        }}
      >
        mindSwipe
      </a>
      <PersonaSwitcher onSwitch={onSwitchPersona} onClassLogin={onClassLogin} />
    </header>
  );
}
