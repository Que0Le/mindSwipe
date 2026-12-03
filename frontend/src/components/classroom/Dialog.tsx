import type { ReactNode } from "react";
import { useEscape } from "./useEscape";

/** A modal dialog: a title, any content, closed by Escape or a click outside. */
export default function Dialog(props: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEscape(props.onClose);
  return (
    <div className="tool-scrim" onClick={props.onClose}>
      <div
        className={`tool-modal cls-dialog ${props.wide ? "cls-dialog-wide" : ""}`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={props.title}
      >
        <h2>{props.title}</h2>
        {props.children}
      </div>
    </div>
  );
}
