// Splits raw text from the database into plain text, maths and code
// (docs/CARDS.md). Code is cut out first, so nothing inside it is maths:
//   ```java lines=12 mark=3,5-7 plain title=Main.java
//   ...
//   ```                 a block: the fences stand on lines of their own
//   `x++`  ``a`b``      inline code, within one line
//   ![alt](media:3f9a1c0b7d2e44)   a file: audio for now (docs/MEDIA.md)
//   \![                             a literal "![", not a file
// The text between goes through splitMath. A line break right before or after
// a block or a file is dropped, as for display maths: it is a line of its own.

import { looseMath, splitMath } from "./mathSplit.ts";

export interface CodeBlock {
  /** Lower case; "" when none is given. */
  lang: string;
  /** The first line number, or null for no numbers. */
  start: number | null;
  /** Highlighting off unless the learner asks (the author's default). */
  plain: boolean;
  /** Highlighted lines, in the numbers shown (from 1 without numbers). */
  mark: number[];
  title: string;
}

export type RichSegment =
  | { kind: "text"; text: string }
  | { kind: "math"; tex: string; display: boolean }
  | { kind: "code"; code: string; block: null }
  | { kind: "code"; code: string; block: CodeBlock }
  | { kind: "media"; id: string; alt: string };

// A fence: opening line (up to 3 spaces, ```, the settings), the code, and a
// closing line of only ```. The line break before it is part of the match.
const FENCE = /(^|\n)[ \t]{0,3}```([^`\n]*)\n(?:([\s\S]*?)\n)?[ \t]{0,3}```[ \t]*(?=\n|$)/g;
const INLINE = /``([^\n]+?)``|`([^`\n]+)`/g;
// A file token, or its escape.
const MEDIA = /\\!\[|!\[([^\]\n]*)\]\(media:([A-Za-z0-9]{6,40})\)/g;

/** The settings after the opening ```. Unknown words are ignored. */
export function parseInfo(info: string): CodeBlock {
  const out: CodeBlock = { lang: "", start: null, plain: false, mark: [], title: "" };
  const words = info.match(/[^\s=]+(?:=(?:"[^"]*"|\S*))?/g) ?? [];
  words.forEach((w, i) => {
    const eq = w.indexOf("=");
    const name = (eq < 0 ? w : w.slice(0, eq)).toLowerCase();
    const value = eq < 0 ? null : w.slice(eq + 1).replace(/^"(.*)"$/, "$1");
    if (name === "lines") {
      const n = value === null ? 1 : Number.parseInt(value, 10);
      out.start = Number.isFinite(n) && n >= 0 ? n : 1;
    } else if (name === "plain" && value === null) {
      out.plain = true;
    } else if (name === "mark" && value) {
      out.mark = parseLines(value);
    } else if (name === "title" && value !== null) {
      out.title = value;
    } else if (i === 0 && value === null && /^[a-z0-9_+#.-]+$/i.test(w)) {
      out.lang = w.toLowerCase();
    }
  });
  return out;
}

/** "3,5-7" → [3, 5, 6, 7]. At most 500 lines, so a typo cannot hang the page. */
function parseLines(s: string): number[] {
  const out = new Set<number>();
  for (const part of s.split(",")) {
    const m = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(part);
    if (!m) continue;
    const a = Number(m[1]);
    const b = m[2] === undefined ? a : Number(m[2]);
    for (let n = Math.min(a, b); n <= Math.max(a, b) && out.size < 500; n++) out.add(n);
  }
  return [...out].sort((x, y) => x - y);
}

function fromMath(text: string): RichSegment[] {
  return splitMath(text).map((s) =>
    s.math ? { kind: "math", tex: s.tex, display: s.display } : { kind: "text", text: s.text }
  );
}

/** Text without code: files, the rest maths. */
function fromMedia(text: string): RichSegment[] {
  const out: RichSegment[] = [];
  let pending = "";
  let last = 0;
  for (const m of text.matchAll(MEDIA)) {
    pending += text.slice(last, m.index);
    last = m.index + m[0].length;
    if (m[0] === "\\![") {
      pending += "![";
      continue;
    }
    out.push(...fromMath(pending.replace(/\n[ \t]*$/, "")));
    pending = "";
    out.push({ kind: "media", alt: m[1].trim(), id: m[2] });
    if (text[last] === "\n") last++;
  }
  out.push(...fromMath(pending + text.slice(last)));
  return out;
}

/** Text without blocks: inline code, then files, the rest maths. */
function splitInline(text: string, out: RichSegment[]) {
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    const code = m[1] !== undefined ? m[1].replace(/^ (.*) $/, "$1") : m[2];
    out.push(...fromMedia(text.slice(last, m.index)));
    out.push({ kind: "code", code, block: null });
    last = m.index + m[0].length;
  }
  out.push(...fromMedia(text.slice(last)));
}

/** The ids of the files a text shows, once each, in order. */
export function mediaIds(raw: string): string[] {
  const ids: string[] = [];
  for (const s of splitRich(raw)) if (s.kind === "media" && !ids.includes(s.id)) ids.push(s.id);
  return ids;
}

export function splitRich(raw: string): RichSegment[] {
  const src = raw.replace(/\r\n?/g, "\n");
  const out: RichSegment[] = [];
  let last = 0;
  for (const m of src.matchAll(FENCE)) {
    // blank lines around a block (a Markdown habit) would add gaps: the
    // block keeps its own margins
    splitInline(src.slice(last, m.index).replace(/(\n[ \t]*)+$/, ""), out);
    out.push({ kind: "code", code: m[3] ?? "", block: parseInfo(m[2]) });
    last = m.index + m[0].length;
    last += /^([ \t]*\n)*/.exec(src.slice(last))![0].length;
  }
  splitInline(src.slice(last), out);
  return out.filter((s) => s.kind !== "text" || s.text !== "");
}

/** The text with all code replaced by spaces of the same length: what the
 *  maths checks look at, so `$` in Java is never flagged. */
export function withoutCode(raw: string): string {
  const blank = (s: string) => s.replace(/[^\n]/g, " ");
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(FENCE, blank)
    .replace(INLINE, blank);
}

/** An opening ``` that is never closed, then loose maths outside code. Null
 *  when all is well. */
export function looseRich(raw: string): string | null {
  const rest = withoutCode(raw);
  if (/(^|\n)[ \t]{0,3}```/.test(rest)) return "A ``` code block is never closed: end it with a line of only ```.";
  return looseMath(rest);
}

/** Whether the caret sits inside an open or closed code block. */
export function inCodeBlock(raw: string, caret: number): boolean {
  const before = raw.slice(0, caret).replace(/\r\n?/g, "\n");
  const fences = before.match(/(^|\n)[ \t]{0,3}```/g)?.length ?? 0;
  return fences % 2 === 1;
}
