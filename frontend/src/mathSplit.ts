// Splits raw text from the database into plain text and maths:
//   $...$  and \(...\)   maths inside a line (never across a line break)
//   $$...$$ and \[...\]  maths on its own line (may span lines)
//   \$                   a literal dollar sign
// An inline "$" only opens maths if no space follows it, and only closes it if no
// space precedes it and no digit follows, so "5 $ or 10 $" stays text. A line
// break right before or after display maths is dropped: the formula is a block
// of its own already.

export type Segment =
  | { math: false; text: string }
  | { math: true; tex: string; display: boolean };

const TOKEN = new RegExp(
  [
    /\\\$/.source, // \$
    /\$\$([\s\S]+?)\$\$/.source, // $$ display $$
    /\\\[([\s\S]+?)\\\]/.source, // \[ display \]
    /\\\(([^\n]+?)\\\)/.source, // \( inline \)
    /\$(?![\s$])((?:\\[^\n]|[^$\\\n])*?(?:\\[^\n]|[^$\\\s]))\$(?!\d)/.source, // $inline$
  ].join("|"),
  "g"
);

export function splitMath(raw: string): Segment[] {
  const out: Segment[] = [];
  let text = "";
  let last = 0;
  let afterDisplay = false;
  const take = (s: string) => {
    text += afterDisplay && text === "" ? s.replace(/^[ \t]*\r?\n/, "") : s;
    if (s) afterDisplay = false;
  };
  const flush = () => {
    if (text) out.push({ math: false, text });
    text = "";
  };
  for (const m of raw.matchAll(TOKEN)) {
    take(raw.slice(last, m.index));
    last = m.index + m[0].length;
    if (m[0] === "\\$") {
      take("$");
      continue;
    }
    const display = m[1] !== undefined || m[2] !== undefined;
    if (display) text = text.replace(/\r?\n[ \t]*$/, "");
    flush();
    out.push({ math: true, tex: (m[1] ?? m[2] ?? m[3] ?? m[4]).trim(), display });
    afterDisplay = display;
  }
  take(raw.slice(last));
  flush();
  return out;
}

/** Text that was probably meant as maths but stays text: an unclosed `$`,
 *  `\(` or `\[`, or `$x $` with a space before the closing dollar. Null when
 *  all is well. A `$` before a digit or a space is money and never flagged. */
export function looseMath(raw: string): string | null {
  for (const s of splitMath(raw.replace(/\\\$/g, ""))) {
    if (s.math) continue;
    if (/\\[([]/.test(s.text)) return "A \\( or \\[ is never closed.";
    if (/\$[^\s\d$]/.test(s.text)) return "A $ is not read as maths: write $x+1$, with no space before the closing $.";
  }
  return null;
}
