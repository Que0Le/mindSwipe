// Prism, loaded only when a card shows code that is not plain: maths-only sets
// do not pay for it. Core brings clike, javascript, markup and css; each other
// language is one more small chunk, loaded the first time it is needed.

import type { Grammar } from "prismjs";
import { tokenLines, type Line, type PrismToken } from "./codeLines";

type Loader = () => Promise<unknown>;

/** Prism component per language; dependencies first. */
const LOADERS: Record<string, Loader[]> = {
  java: [() => import("prismjs/components/prism-java.js")],
  kotlin: [() => import("prismjs/components/prism-kotlin.js")],
  sql: [() => import("prismjs/components/prism-sql.js")],
  python: [() => import("prismjs/components/prism-python.js")],
  typescript: [() => import("prismjs/components/prism-typescript.js")],
  json: [() => import("prismjs/components/prism-json.js")],
  bash: [() => import("prismjs/components/prism-bash.js")],
  c: [() => import("prismjs/components/prism-c.js")],
  cpp: [() => import("prismjs/components/prism-c.js"), () => import("prismjs/components/prism-cpp.js")],
  csharp: [() => import("prismjs/components/prism-csharp.js")],
  javascript: [],
  markup: [],
  css: [],
};

const ALIASES: Record<string, string> = {
  js: "javascript",
  ts: "typescript",
  py: "python",
  sh: "bash",
  shell: "bash",
  html: "markup",
  xml: "markup",
  "c++": "cpp",
  "c#": "csharp",
  cs: "csharp",
  kt: "kotlin",
};

/** The Prism name for a fence's language, or null if we cannot colour it. */
export function prismName(lang: string): string | null {
  const name = ALIASES[lang] ?? lang;
  return name in LOADERS ? name : null;
}

type PrismApi = typeof import("prismjs");
let core: Promise<PrismApi> | null = null;
const grammars = new Map<string, Promise<Grammar | null>>();

function loadCore(): Promise<PrismApi> {
  if (!core) {
    // no automatic highlighting of the page on load: we call it ourselves
    const g = globalThis as { Prism?: { manual?: boolean } };
    g.Prism = { ...g.Prism, manual: true };
    core = import("prismjs").then((m) => ((m as { default?: PrismApi }).default ?? m) as PrismApi);
  }
  return core;
}

/** The grammar for a language, loading it once; null if there is none. */
export function loadGrammar(lang: string): Promise<Grammar | null> {
  const name = prismName(lang);
  if (!name) return Promise.resolve(null);
  let p = grammars.get(name);
  if (!p) {
    p = (async () => {
      const Prism = await loadCore();
      // the components register themselves on the global Prism
      for (const load of LOADERS[name]) await load();
      return Prism.languages[name] ?? null;
    })().catch(() => null);
    grammars.set(name, p);
  }
  return p;
}

/** Highlighted lines. Only call with a grammar from loadGrammar (Prism is loaded). */
export async function highlightLines(code: string, grammar: Grammar): Promise<Line[]> {
  const Prism = await loadCore();
  return tokenLines(Prism.tokenize(code, grammar) as PrismToken[]);
}
