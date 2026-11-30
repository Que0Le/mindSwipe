import { useState } from "react";
import { PERSONAS, type Persona, currentPersonaKey } from "../auth";

interface Props {
  onSwitch: (p: Persona) => void;
  onClassLogin?: () => void;
}

// Demo affordance: jump between the seeded personas to show the same code behave
// as Public visitor / Student / Teacher. Switching reloads the app.
export default function PersonaSwitcher({ onSwitch, onClassLogin }: Props) {
  const [open, setOpen] = useState(false);
  const activeKey = currentPersonaKey();
  // A class login shows its user name.
  const classLogin = activeKey.startsWith("class:") ? activeKey.slice(6) : null;
  const active: Persona = classLogin
    ? { key: "student", label: classLogin, sublabel: "Class login", kind: "password" }
    : PERSONAS.find((p) => p.key === activeKey) ?? PERSONAS[0];

  return (
    <div className="persona">
      <button
        className="persona-btn"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <span className="persona-dot" data-role={active.key} />
        <span className="persona-name">{active.label}</span>
        <span className="persona-caret">▾</span>
      </button>
      {open && (
        <>
          <div className="menu-scrim" onClick={() => setOpen(false)} />
          <div className="persona-pop" role="menu">
            <p className="persona-pop-head">View as</p>
            {PERSONAS.map((p) => (
              <button
                key={p.key}
                role="menuitem"
                className={`persona-item ${p.key === activeKey ? "on" : ""}`}
                onClick={() => {
                  setOpen(false);
                  if (p.key !== activeKey) onSwitch(p);
                }}
              >
                <span className="persona-dot" data-role={p.key} />
                <span className="persona-item-text">
                  <strong>{p.label}</strong>
                  <small>{p.sublabel}</small>
                </span>
                {p.key === activeKey && <span className="persona-check">✓</span>}
              </button>
            ))}
            {onClassLogin && (
              <button
                role="menuitem"
                className={`persona-item ${classLogin ? "on" : ""}`}
                onClick={() => {
                  setOpen(false);
                  onClassLogin();
                }}
              >
                <span className="persona-dot" data-role="student" />
                <span className="persona-item-text">
                  <strong>Class login…</strong>
                  <small>{classLogin ? `Signed in as ${classLogin}` : "User name and password from the teacher"}</small>
                </span>
                {classLogin && <span className="persona-check">✓</span>}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
