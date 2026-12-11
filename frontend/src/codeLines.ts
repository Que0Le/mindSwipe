// Prism's token stream cut into lines, so each line of a code block is its own
// row (numbers, marks, wrapping). A token may span lines (a block comment, a
// text block): it is split, and every piece keeps the token's classes.

/** The shape of Prism's tokens, without importing Prism. */
export type PrismToken = string | { type: string; alias?: string | string[]; content: PrismToken | PrismToken[] };

/** A piece of a line: its text and its classes ("" for none). */
export interface Piece {
  text: string;
  cls: string;
}
export type Line = Piece[];

/** Plain code as lines: one piece per line. */
export function plainLines(code: string): Line[] {
  return code.split("\n").map((text) => (text ? [{ text, cls: "" }] : []));
}

export function tokenLines(tokens: PrismToken[]): Line[] {
  const lines: Line[] = [[]];
  const walk = (t: PrismToken | PrismToken[], cls: string) => {
    if (Array.isArray(t)) {
      for (const x of t) walk(x, cls);
      return;
    }
    if (typeof t === "string") {
      t.split("\n").forEach((text, i) => {
        if (i > 0) lines.push([]);
        if (text) lines[lines.length - 1].push({ text, cls });
      });
      return;
    }
    const alias = t.alias === undefined ? [] : Array.isArray(t.alias) ? t.alias : [t.alias];
    const own = [t.type, ...alias].map((a) => `tk-${a}`).join(" ");
    walk(t.content, cls ? `${cls} ${own}` : own);
  };
  walk(tokens, "");
  return lines;
}
