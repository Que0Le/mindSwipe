import type { ReactNode } from "react";

/** The bar on top of a focus page (a student's list, a set to practise):
 *  a way back, then whatever the page puts there (title, mode switch). */
export default function BackBar(props: { backLabel: string; onBack: () => void; children?: ReactNode }) {
  return (
    <header className="cls-top">
      <button className="back" onClick={props.onBack}>
        {props.backLabel}
      </button>
      {props.children}
    </header>
  );
}

/** A focus page whose content is gone or not for this person. */
export function Unavailable(props: { backLabel: string; onBack: () => void; message: string }) {
  return (
    <div className="cls">
      <BackBar backLabel={props.backLabel} onBack={props.onBack} />
      <div className="cls-body">
        <p className="sec-empty">{props.message}</p>
      </div>
    </div>
  );
}
