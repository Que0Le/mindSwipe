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
