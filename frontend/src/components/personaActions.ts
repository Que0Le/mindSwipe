import { createContext, useContext } from "react";
import type { Persona } from "../auth";

/** What the person switcher in the top bar can do, set once by App. */
export interface PersonaActions {
  onSwitch: (p: Persona) => void;
  /** Open the class-login dialog. */
  onClassLogin: () => void;
  /** Go to the Settings page. */
  onSettings: () => void;
}

export const PersonaActionsContext = createContext<PersonaActions | null>(null);

export function usePersonaActions(): PersonaActions {
  const a = useContext(PersonaActionsContext);
  if (!a) throw new Error("usePersonaActions needs a PersonaActionsContext provider (App).");
  return a;
}
