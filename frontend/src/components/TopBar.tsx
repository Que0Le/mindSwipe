import type { Persona } from "../auth";
import PersonaSwitcher from "./PersonaSwitcher";

interface Props {
  /** Leads to the home page; without it (on the home page) the logo is plain text. */
  onHome?: () => void;
  onSwitchPersona: (p: Persona) => void;
  onClassLogin: () => void;
}

/** The bar on top of the home page, the classroom and Explore: the logo and
 *  who is signed in, so that never goes out of view. */
export default function TopBar({ onHome, onSwitchPersona, onClassLogin }: Props) {
  return (
    <header className="topbar">
      {onHome ? (
        <a
          className="brand"
          href="/"
          onClick={(e) => {
            if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return; // new tab: let the browser
            e.preventDefault();
            onHome();
          }}
        >
          mindSwipe
        </a>
      ) : (
        <div className="brand">mindSwipe</div>
      )}
      <PersonaSwitcher onSwitch={onSwitchPersona} onClassLogin={onClassLogin} />
    </header>
  );
}
