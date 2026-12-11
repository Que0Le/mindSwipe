import katex from "katex";
import { splitMath } from "./mathSplit";
import { errText } from "./errors";

/** KaTeX markup for one formula. A typo renders in red instead of throwing.
 *  Safe to inject: KaTeX escapes its input and `trust` stays off. */
export function renderMath(tex: string, display: boolean): string {
  return katex.renderToString(tex, { displayMode: display, throwOnError: false, strict: false });
}

/** The first TeX error in a text's maths, as KaTeX words it, or null. */
export function texError(raw: string): string | null {
  for (const s of splitMath(raw)) {
    if (!s.math) continue;
    try {
      katex.renderToString(s.tex, { displayMode: s.display, throwOnError: true, strict: false });
    } catch (e) {
      return errText(e, "TeX error").replace(/^KaTeX parse error: /, "").replace(/ at position \d+:[\s\S]*$/, "");
    }
  }
  return null;
}
