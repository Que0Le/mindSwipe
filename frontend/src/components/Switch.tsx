interface Props {
  on: boolean;
  label: string;
  title?: string;
  onChange: (on: boolean) => void;
}

/** A button with a knob: on or off at once, like Presenting. */
export default function Switch({ on, label, title, onChange }: Props) {
  return (
    <button className={`cls-present ${on ? "on" : ""}`} role="switch" aria-checked={on} title={title} onClick={() => onChange(!on)}>
      <span className="cls-knob" />
      {label}
    </button>
  );
}
