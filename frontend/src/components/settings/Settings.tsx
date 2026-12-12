import TopBar from "../TopBar";
import ThemePicker from "./ThemePicker";
import { setThemePanel, themeOf, useTheme } from "../../themeStore";
import { deviceMode, MODES, PLAYER_MODE_KEY, type PlayerMode } from "../classroom/QuestionPlayer";
import { useStoredChoice } from "../classroom/useStored";

const MODE_LABEL: Record<PlayerMode, { name: string; note: string }> = {
  swipe: { name: "Swipe", note: "One question per screen, swipe up for the next, like short videos." },
  pages: { name: "Pages", note: "One question per page, with Back and Next." },
};

/** The person's settings. For now kept on this device: the theme and how
 *  to go through questions. */
export default function Settings({ onClose }: { onClose: () => void }) {
  const theme = themeOf(useTheme());
  const [mode, setMode] = useStoredChoice<PlayerMode>(PLAYER_MODE_KEY, MODES, deviceMode);
  return (
    <div className="cls">
      <TopBar
        onHome={onClose}
        navLabel="Settings"
        nav={
          <span className="cls-tab on" aria-current="page">
            Settings
          </span>
        }
      />
      <main className="cls-body">
        <div className="cls-page st-page">
          <h1 className="sr-only">Settings</h1>

          <section className="st-section" aria-labelledby="st-look">
            <div className="st-head">
              <h2 id="st-look" className="cls-h2">
                Theme
              </h2>
              <span className="cls-muted">{theme.name}</span>
              <span className="cls-grow" />
              <button className="btn-secondary btn-sm" onClick={() => setThemePanel(true)}>
                Own colours…
              </button>
            </div>
            <ThemePicker large />
            {/* how the theme paints each kind of button; a sample, so it does nothing */}
            <div className="st-buttons" aria-label="Buttons in this theme" role="group">
              <button className="btn-primary btn-sm" tabIndex={-1}>Save</button>
              <button className="btn-secondary btn-sm" tabIndex={-1}>Cancel</button>
              <button className="btn-ghost btn-sm" tabIndex={-1}>More</button>
              <button className="btn-danger btn-sm" tabIndex={-1}>Delete</button>
              <button className="btn-success btn-sm" tabIndex={-1}>Done</button>
              <button className="btn-warning btn-sm" tabIndex={-1}>Overwrite</button>
              <button className="btn-secondary btn-sm" tabIndex={-1} aria-pressed="true">On</button>
              <button className="btn-primary btn-sm" tabIndex={-1} disabled>Not yet</button>
            </div>
            <p className="cls-muted st-note">
              Every theme keeps text easy to read (WCAG contrast). With own colours the floating box tells you when it isn't. You
              can also open it from the menu under your name, on any page.
            </p>
          </section>

          <section className="st-section" aria-labelledby="st-questions">
            <h2 id="st-questions" className="cls-h2">
              Going through questions
            </h2>
            <div className="st-options" role="radiogroup" aria-labelledby="st-questions">
              {MODES.map((m) => (
                <label key={m} className={`st-option ${mode === m ? "on" : ""}`}>
                  <input type="radio" name="player-mode" checked={mode === m} onChange={() => setMode(m)} />
                  <span>
                    <strong>{MODE_LABEL[m].name}</strong>
                    <small className="cls-muted">{MODE_LABEL[m].note}</small>
                  </span>
                </label>
              ))}
            </div>
          </section>

          <p className="cls-muted st-note">Settings are kept on this device and browser.</p>
        </div>
      </main>
    </div>
  );
}
