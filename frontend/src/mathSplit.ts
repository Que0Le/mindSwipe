// Splits raw text from the database into plain text and maths:
//   $...$    maths inside a line
//   $$...$$  maths on its own line
//   \$       a literal dollar sign
// An inline "$" only opens maths if no space follows it, and only closes it if no
// space precedes it and no digit follows, so "5 $ or 10 $" stays text.

export type Segment =
  | { math: false; text: string }
  | { math: true; tex: string; display: boolean };

const TOKEN = /\\\$|\$\$([\s\S]+?)\$\$|\$(?![\s$])((?:\\[\s\S]|[^$\\])*?(?:\\[\s\S]|[^$\\\s]))\$(?!\d)/g;

export function splitMath(raw: string): Segment[] {
  const out: Segment[] = [];
  let text = "";
  let last = 0;
  const flush = () => {
    if (text) out.push({ math: false, text });
    text = "";
  };
  for (const m of raw.matchAll(TOKEN)) {
    text += raw.slice(last, m.index);
    last = m.index + m[0].length;
    if (m[0] === "\\$") {
      text += "$";
      continue;
    }
    flush();
    out.push({ math: true, tex: m[1] ?? m[2], display: m[1] !== undefined });
  }
  text += raw.slice(last);
  flush();
  return out;
}
