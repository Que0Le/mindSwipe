import type { ReactNode } from "react";

/** An on/off switch with its label: a checkbox drawn as a sliding knob. */
export default function Switch(props: { checked: boolean; onChange: (on: boolean) => void; children: ReactNode }) {
  return (
    <label className="lib-switch">
      <input type="checkbox" role="switch" checked={props.checked} onChange={(e) => props.onChange(e.target.checked)} />
      <span aria-hidden="true" />
      {props.children}
    </label>
  );
}
