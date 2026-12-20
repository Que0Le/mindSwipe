import { createContext, useContext } from "react";
import type { Persona } from "../auth";

/** What the top bar (its links, the person switcher) can do, set once by App. */
export interface PersonaActions {
  onSwitch: (p: Persona) => void;
  /** Open the class-login dialog. */
  onClassLogin: () => void;
  /** Go to the Settings page. */
  onSettings: () => void;
  /** Go to the graph page. */
  onGraph: () => void;
  /** Go to the Live practice page. */
  onJoin: () => void;
}

export const PersonaActionsContext = createContext<PersonaActions | null>(null);

export function usePersonaActions(): PersonaActions {
  const a = useContext(PersonaActionsContext);
  if (!a) throw new Error("usePersonaActions needs a PersonaActionsContext provider (App).");
  return a;
}
