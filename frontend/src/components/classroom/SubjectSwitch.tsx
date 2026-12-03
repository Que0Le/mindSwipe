import { useState } from "react";

/** "Mathe · Chemie · All": which subject a teacher with several is looking at.
 *  null is All. Remembered under `key` on this device; a remembered subject
 *  the teacher no longer has falls back to All. */
export function useSubject(key: string, subjects: string[]): [string | null, (s: string | null) => void] {
  const storageKey = `ms_subject_${key}`;
  const [value, setValue] = useState<string | null>(() => {
    try {
      return localStorage.getItem(storageKey);
    } catch {
      return null;
    }
  });
  const set = (s: string | null) => {
    setValue(s);
    try {
      if (s) localStorage.setItem(storageKey, s);
      else localStorage.removeItem(storageKey);
    } catch {
      /* ignore */
    }
  };
  return [value && subjects.includes(value) ? value : null, set];
}

/** The switch itself; nothing for one subject or none. */
export default function SubjectSwitch(props: { subjects: string[]; value: string | null; onChange: (s: string | null) => void }) {
  if (props.subjects.length < 2) return null;
  const chip = (label: string, v: string | null) => (
    <button
      key={label}
      role="radio"
      aria-checked={props.value === v}
      className={`seg-chip ${props.value === v ? "on" : ""}`}
      onClick={() => props.onChange(v)}
    >
      {label}
    </button>
  );
  return (
    <div className="cls-chips cls-subjects" role="radiogroup" aria-label="Subject">
      {props.subjects.map((s) => chip(s, s))}
      {chip("All", null)}
    </div>
  );
}
