import { useState } from "react";

/** Tags as chips. Enter or a comma adds what was typed, Backspace in the
 *  empty field takes the last one off, × removes one. Leaving the field adds
 *  what is still in it. The database tidies them again (clean_tags). */
export default function TagsInput(props: { tags: string[]; onChange: (tags: string[]) => void; placeholder?: string; label?: string }) {
  const { tags, onChange } = props;
  const [text, setText] = useState("");

  const add = (raw: string) => {
    const next = [...tags];
    for (const part of raw.split(",")) {
      const t = part.trim().replace(/\s+/g, " ").slice(0, 40);
      if (t && !next.some((x) => x.toLowerCase() === t.toLowerCase()) && next.length < 20) next.push(t);
    }
    if (next.length !== tags.length) onChange(next);
    setText("");
  };

  return (
    <div className="cls-tags">
      {tags.map((t) => (
        <span className="cls-tag-chip" key={t}>
          {t}
          <button aria-label={`Remove tag ${t}`} onClick={() => onChange(tags.filter((x) => x !== t))}>
            ×
          </button>
        </span>
      ))}
      <input
        value={text}
        placeholder={tags.length ? "" : props.placeholder ?? "Tags: Klasse 7, Wiederholung …"}
        aria-label={props.label ?? "Add a tag"}
        onChange={(e) => (e.target.value.includes(",") ? add(e.target.value) : setText(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            add(text);
          } else if (e.key === "Backspace" && text === "" && tags.length) {
            onChange(tags.slice(0, -1));
          }
        }}
        onBlur={() => text.trim() && add(text)}
      />
    </div>
  );
}
