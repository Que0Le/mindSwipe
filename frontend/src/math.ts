import katex from "katex";
import { splitMath } from "./mathSplit";
import { sanitizeHtml } from "./sanitize";

/** KaTeX markup for one formula. A typo renders in red instead of throwing.
 *  Safe to inject: KaTeX escapes its input and `trust` stays off. */
export function renderMath(tex: string, display: boolean): string {
  return katex.renderToString(tex, { displayMode: display, throwOnError: false, strict: false });
}

/** Sanitized post HTML with the maths in its text rendered (not inside code). */
export function richHtml(html: string): string {
  const doc = new DOMParser().parseFromString(sanitizeHtml(html), "text/html");
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (node.data.includes("$") && !node.parentElement?.closest("code, pre")) nodes.push(node);
  }
  for (const node of nodes) {
    const parts = splitMath(node.data).map((s) => {
      if (!s.math) return doc.createTextNode(s.text);
      const span = doc.createElement("span");
      span.innerHTML = renderMath(s.tex, s.display);
      return span;
    });
    node.replaceWith(...parts);
  }
  return doc.body.innerHTML;
}

/** The first TeX error in a text's maths, as KaTeX words it, or null. */
export function texError(raw: string): string | null {
  for (const s of splitMath(raw)) {
    if (!s.math) continue;
    try {
      katex.renderToString(s.tex, { displayMode: s.display, throwOnError: true, strict: false });
    } catch (e) {
      return e instanceof Error ? e.message.replace(/^KaTeX parse error: /, "").replace(/ at position \d+:[\s\S]*$/, "") : "TeX error";
    }
  }
  return null;
}
