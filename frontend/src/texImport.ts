// Import questions from LaTeX worksheets.
//
// Two dialects:
//   * ours (frontend/public/latex/mindswipe.sty). PROVISIONAL: the command set
//     is to be settled against real worksheets (docs/PHASE3.md).
//       \titel{Linear equations}
//       \aufgabe{A phone plan costs 5\,€ a month and 0.10\,€ a minute.}
//       \teil{Cost of 30 minutes in €?}        \loesung{8}
//       \teil{How many minutes for 12\,€?}[2]  \loesung{70}  \erklaerung{...}
//       \teil{Which is larger?}  \wahl{$\frac35$}  \richtig{$\frac23$}
//       \teil{Is 7 a prime?}  \loesung{ja}     (not a number: checked as text)
//     English names work too: \task \subtask \answer \explanation \option \correct.
//   * the `exam` class: \question, parts / \part, choices / \choice /
//     \CorrectChoice, checkboxes, solution. Read as-is, nothing to add.
//
// Unreadable pieces are reported by line and skipped; everything else imports.
// Missing answers are not errors: the teacher types them into the form.

import { parseNumber, keyIsComplete, type AnswerType, type PartKey, PART_LABELS } from "./answers.ts";
import { splitMath } from "./mathSplit.ts";

export interface ImportedChoice {
  id: string;
  text: string;
}

export interface ImportedPart {
  prompt: string;
  answerType: AnswerType;
  choices: ImportedChoice[];
  key: PartKey;
  solution: string;
  points: number;
  line: number;
}

export interface ImportedQuestion {
  text: string;
  parts: ImportedPart[];
  line: number;
}

export interface ImportIssue {
  line: number;
  level: "error" | "warning";
  message: string;
}

export interface ImportResult {
  format: "mindswipe" | "exam" | "none";
  title: string | null;
  questions: ImportedQuestion[];
  issues: ImportIssue[];
}

// ---------------------------------------------------------------------------
// Source scanning
// ---------------------------------------------------------------------------

class Source {
  readonly s: string;
  private readonly lineStarts: number[];
  constructor(raw: string) {
    // Blank out comments but keep every character position (line numbers stay right).
    this.s = raw.replace(/\r\n?/g, "\n").replace(/(^|[^\\])%[^\n]*/g, (m, pre: string) => pre + " ".repeat(m.length - pre.length));
    this.lineStarts = [0];
    for (let i = 0; i < this.s.length; i++) if (this.s[i] === "\n") this.lineStarts.push(i + 1);
  }
  line(pos: number): number {
    let lo = 0;
    let hi = this.lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.lineStarts[mid] <= pos) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  }
  /** Command name at pos (pos points at the backslash). */
  command(pos: number): { name: string; end: number } {
    const m = /^\\([A-Za-z@]+|.)/.exec(this.s.slice(pos, pos + 64));
    if (!m) return { name: "", end: pos + 1 };
    let end = pos + m[0].length;
    if (/^[A-Za-z@]/.test(m[1]) && this.s[end] === "*") end++; // starred form
    return { name: m[1], end };
  }
  skipSpace(pos: number, newlines = true): number {
    while (pos < this.s.length && (this.s[pos] === " " || this.s[pos] === "\t" || (newlines && this.s[pos] === "\n"))) pos++;
    return pos;
  }
  /** A balanced {...} group starting at pos (after optional spaces). null if none. */
  group(pos: number): { text: string; end: number } | null | "unbalanced" {
    const start = this.skipSpace(pos);
    if (this.s[start] !== "{") return null;
    let depth = 0;
    for (let i = start; i < this.s.length; i++) {
      const c = this.s[i];
      if (c === "\\") {
        i++;
        continue;
      }
      if (c === "{") depth++;
      else if (c === "}" && --depth === 0) return { text: this.s.slice(start + 1, i), end: i + 1 };
    }
    return "unbalanced";
  }
  /** An optional [...] argument at pos (spaces, no blank line). */
  optional(pos: number): { text: string; end: number } | null {
    const start = this.skipSpace(pos, false);
    if (this.s[start] !== "[") return null;
    const close = this.s.indexOf("]", start);
    if (close < 0 || this.s.slice(start, close).includes("\n\n")) return null;
    return { text: this.s.slice(start + 1, close), end: close + 1 };
  }
}

// ---------------------------------------------------------------------------
// Text cleanup: keep maths as $...$, turn common text macros into characters
// ---------------------------------------------------------------------------

const TEXT_MACROS: [RegExp, string][] = [
  // LaTeX eats the space after \euro but keeps it after \euro{}.
  [/\\(?:euro|EUR|texteuro)(?:\{\}|\b\s?)/g, "€"],
  [/\\(?:textdegree|degree)(?:\{\}|\b\s?)/g, "°"],
  [/\\,|\\thinspace\b\s?/g, " "],
  [/\\[;:]|\\quad\b\s?|\\qquad\b\s?|~/g, " "],
  [/\\\\(?:\[[^\]]*\])?/g, "\n"],
  [/\\(?:textbf|textit|emph|underline|text|mbox|textrm|textsf)\{([^{}]*)\}/g, "$1"],
  [/\\(?:noindent|par|newline|medskip|smallskip|bigskip|hfill|vfill|centering)\b\s?/g, ""],
  [/\\(?:vspace|hspace)\*?\{[^{}]*\}/g, ""],
  [/``|''/g, '"'],
];

export function cleanText(raw: string): string {
  // \( \) and \[ \] are maths too.
  const unified = raw
    .replace(/\\\(([\s\S]*?)\\\)/g, (_m, t: string) => `$${t.trim()}$`)
    .replace(/\\\[([\s\S]*?)\\\]/g, (_m, t: string) => `$$${t.trim()}$$`);
  const out = splitMath(unified).map((seg) => {
    if (seg.math) return seg.display ? `$$${seg.tex}$$` : `$${seg.tex}$`;
    let t = seg.text;
    for (const [re, rep] of TEXT_MACROS) t = t.replace(re, rep);
    t = t.replace(/\\([%&#_])/g, "$1");
    return t.replace(/\$/g, "\\$");
  });
  return out
    .join("")
    .replace(/[ \t]*\n[ \t]*/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/(?<!\n)\n(?!\n)/g, " ") // single line breaks are spaces in LaTeX
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function points(opt: string | undefined, line: number, issues: ImportIssue[]): number {
  if (opt == null) return 1;
  const n = Number(opt.trim());
  if (Number.isInteger(n) && n >= 0 && n <= 100) return n;
  issues.push({ line, level: "warning", message: `"[${opt}]" is not a number of points; using 1.` });
  return 1;
}

function newPart(line: number, prompt = "", pts = 1): ImportedPart {
  return { prompt, answerType: "number", choices: [], key: {}, solution: "", points: pts, line };
}

/** Body between \begin{document} and \end{document}, or everything. */
function bodyRange(src: Source): [number, number] {
  const b = src.s.indexOf("\\begin{document}");
  const e = src.s.lastIndexOf("\\end{document}");
  return [b >= 0 ? b + "\\begin{document}".length : 0, e >= 0 ? e : src.s.length];
}

// After parsing: choice types, labels, missing answers.
function finish(questions: ImportedQuestion[], issues: ImportIssue[]): void {
  questions.forEach((q, qi) => {
    if (q.parts.length === 0) {
      issues.push({ line: q.line, level: "warning", message: `Question ${qi + 1} has no parts; added one for its answer.` });
      q.parts.push(newPart(q.line));
    }
    q.parts.forEach((p, pi) => {
      const label = `${qi + 1}${PART_LABELS[pi] ?? pi + 1}`;
      if (p.choices.length > 0) {
        const correct = p.key.correct ?? [];
        p.answerType = "choice";
        if (p.key.value) {
          issues.push({ line: p.line, level: "warning", message: `${label}: a choice question has an answer value; it was dropped.` });
          delete p.key.value;
        }
        if (correct.length === 0)
          issues.push({ line: p.line, level: "warning", message: `${label}: no choice is marked correct. Mark one in the form.` });
      } else if (p.key.value != null && p.key.value.trim() !== "" && parseNumber(p.key.value) == null) {
        // a word or phrase: the student must type exactly this (case aside)
        p.answerType = "text";
        p.key = { accepted: [p.key.value.trim()] };
        issues.push({
          line: p.line,
          level: "warning",
          message: `${label}: "${p.key.accepted![0]}" is not a number, so it is checked as text. Check it in the form.`,
        });
      } else if (!keyIsComplete(p.answerType, p.key)) {
        issues.push({ line: p.line, level: "warning", message: `${label} has no answer yet. Type it in the form.` });
      }
    });
  });
}

// ---------------------------------------------------------------------------
// Our dialect
// ---------------------------------------------------------------------------

const ALIASES: Record<string, string> = {
  aufgabe: "aufgabe", task: "aufgabe",
  teil: "teil", subtask: "teil",
  loesung: "loesung", "lösung": "loesung", answer: "loesung",
  erklaerung: "erklaerung", explanation: "erklaerung",
  wahl: "wahl", option: "wahl",
  richtig: "richtig", correct: "richtig",
  titel: "titel", title: "titel",
};

// Layout commands that may sit between questions; skipped with their arguments.
const SKIP_WITH_ARG = new Set(["section", "subsection", "subsubsection", "paragraph", "author", "date", "vspace", "hspace", "label", "usepackage", "documentclass", "input", "include", "newpage", "pagebreak"]);
const SKIP_PLAIN = new Set(["maketitle", "newpage", "clearpage", "pagebreak", "noindent", "par", "medskip", "smallskip", "bigskip", "hfill", "vfill", "centering", "item", "\\", "loesungen", "loesungenzeigen", "showsolutions", "tableofcontents", ","]);

function parseOurs(src: Source, issues: ImportIssue[]): { title: string | null; questions: ImportedQuestion[] } {
  const [start, stop] = bodyRange(src);
  const s = src.s;
  const questions: ImportedQuestion[] = [];
  let title: string | null = null;
  let q: ImportedQuestion | null = null;
  let part: ImportedPart | null = null;
  let strayLine = 0;
  const warnedUnknown = new Set<string>();

  const needPart = (line: number): ImportedPart | null => {
    if (!q) return null;
    if (!part) {
      part = newPart(line);
      q.parts.push(part);
    }
    return part;
  };

  let i = start;
  while (i < stop) {
    const c = s[i];
    if (c !== "\\") {
      if (!/\s/.test(c) && c !== "{" && c !== "}") {
        const line = src.line(i);
        if (line !== strayLine) {
          issues.push({ line, level: "warning", message: "Text outside \\aufgabe{…} or \\teil{…} was skipped." });
          strayLine = line;
        }
      }
      i++;
      continue;
    }
    const at = i;
    const line = src.line(at);
    const { name, end } = src.command(at);
    i = end;
    const cmd = ALIASES[name.toLowerCase()];

    if (name === "begin" || name === "end") {
      const g = src.group(i);
      if (g && g !== "unbalanced") i = g.end;
      continue;
    }
    if (!cmd) {
      if (!SKIP_PLAIN.has(name)) {
        // skip the command together with its arguments
        const o = src.optional(i);
        if (o) i = o.end;
        for (let g = src.group(i); g && g !== "unbalanced"; g = src.group(i)) i = g.end;
        if (!SKIP_WITH_ARG.has(name) && !warnedUnknown.has(name)) {
          warnedUnknown.add(name);
          issues.push({ line, level: "warning", message: `\\${name} is not an import command and was skipped.` });
        }
      }
      continue;
    }

    // [pts] may come before or after the {argument}.
    const before = src.optional(i);
    if (before) i = before.end;
    const g = src.group(i);
    if (g === "unbalanced") {
      issues.push({ line, level: "error", message: `\\${name}{ is never closed. Everything after line ${line} was skipped.` });
      break;
    }
    if (!g) {
      issues.push({ line, level: "error", message: `\\${name} needs its text in {braces}.` });
      continue;
    }
    i = g.end;
    const after = cmd === "teil" ? src.optional(i) : null;
    if (after) i = after.end;
    const text = cleanText(g.text);

    switch (cmd) {
      case "titel":
        title = text;
        break;
      case "aufgabe":
        q = { text, parts: [], line };
        part = null;
        questions.push(q);
        break;
      case "teil":
        if (!q) {
          issues.push({ line, level: "error", message: "\\teil comes before any \\aufgabe; it was skipped." });
          break;
        }
        part = newPart(line, text, points((before ?? after)?.text, line, issues));
        q.parts.push(part);
        break;
      case "loesung": {
        const p = needPart(line);
        if (!p) {
          issues.push({ line, level: "error", message: "\\loesung comes before any \\aufgabe; it was skipped." });
          break;
        }
        if (p.key.value) issues.push({ line, level: "warning", message: "A second \\loesung for the same part replaced the first." });
        p.key.value = g.text.trim();
        break;
      }
      case "erklaerung": {
        const p = needPart(line);
        if (!p) {
          issues.push({ line, level: "error", message: "\\erklaerung comes before any \\aufgabe; it was skipped." });
          break;
        }
        p.solution = text;
        break;
      }
      case "wahl":
      case "richtig": {
        const p = needPart(line);
        if (!p) {
          issues.push({ line, level: "error", message: `\\${name} comes before any \\aufgabe; it was skipped.` });
          break;
        }
        const id = `c${p.choices.length + 1}`;
        p.choices.push({ id, text });
        if (cmd === "richtig") p.key.correct = [...(p.key.correct ?? []), id];
        break;
      }
    }
  }
  return { title, questions };
}

// ---------------------------------------------------------------------------
// The exam class
// ---------------------------------------------------------------------------

const EXAM_CHOICE_ENVS = new Set(["choices", "oneparchoices", "checkboxes", "oneparcheckboxes"]);
const EXAM_SOLUTION_ENVS = new Set(["solution", "solutionorbox", "solutionorlines", "solutionordottedlines", "solutionorgrid"]);

/** A checkable value from a worked solution: the whole text, or its last "= value". */
function valueFromSolution(text: string): { value: string; guessed: boolean } | null {
  const t = text.trim();
  if (parseNumber(t) != null) return { value: t, guessed: false };
  const m = /=\s*\$?\s*([-−]?[\d.,/ ]*\d)\s*\$?\s*\.?\s*$/.exec(t.replace(/\$\s*\.?$/, "$"));
  if (m && parseNumber(m[1]) != null) return { value: m[1].trim(), guessed: true };
  return null;
}

function parseExam(src: Source, issues: ImportIssue[]): { title: string | null; questions: ImportedQuestion[] } {
  const s = src.s;
  const questions: ImportedQuestion[] = [];
  const titleM = /\\title\{([^{}]*)\}/.exec(s);
  const title = titleM ? cleanText(titleM[1]) : null;

  let q: ImportedQuestion | null = null;
  let part: ImportedPart | null = null;
  // where running text goes
  type Target = { kind: "question" } | { kind: "part" } | { kind: "choice"; correct: boolean } | { kind: "solution" } | { kind: "none" };
  let target: Target = { kind: "none" };
  let buf = "";
  let bufLine = 0;
  let inChoices = false;
  let inQuestions = false;
  let warnedSubpart = false;

  const flush = () => {
    const text = cleanText(buf);
    buf = "";
    if (!text) return;
    switch (target.kind) {
      case "question":
        if (q) q.text = q.text ? `${q.text}\n\n${text}` : text;
        break;
      case "part":
        if (part) part.prompt = part.prompt ? `${part.prompt} ${text}` : text;
        break;
      case "choice": {
        const p = part ?? (q ? implicitPart(bufLine) : null);
        if (!p) break;
        const last = p.choices[p.choices.length - 1];
        if (last) last.text = last.text ? `${last.text} ${text}` : text;
        break;
      }
      case "solution": {
        const p = part ?? (q ? implicitPart(bufLine) : null);
        if (!p) break;
        p.solution = p.solution ? `${p.solution}\n${text}` : text;
        break;
      }
      case "none":
        if (inQuestions) issues.push({ line: bufLine, level: "warning", message: "Text outside a \\question was skipped." });
    }
  };
  const implicitPart = (line: number): ImportedPart => {
    const p = newPart(line);
    q!.parts.push(p);
    part = p;
    return p;
  };

  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c !== "\\") {
      if (inQuestions) {
        if (!buf.trim()) bufLine = src.line(i);
        buf += c;
      }
      i++;
      continue;
    }
    const at = i;
    const line = src.line(at);
    const { name, end } = src.command(at);

    if (name === "begin" || name === "end") {
      const g = src.group(end);
      const env = g && g !== "unbalanced" ? g.text.trim() : "";
      const isStructural =
        env === "questions" || env === "parts" || env === "subparts" || env === "subsubparts" ||
        EXAM_CHOICE_ENVS.has(env) || EXAM_SOLUTION_ENVS.has(env);
      if (!isStructural || !g || g === "unbalanced") {
        if (inQuestions) buf += s.slice(at, g && g !== "unbalanced" ? g.end : end);
        i = g && g !== "unbalanced" ? g.end : end;
        continue;
      }
      i = g.end;
      flush();
      const opening = name === "begin";
      if (env === "questions") {
        inQuestions = opening;
        target = { kind: "none" };
      } else if (env === "parts" || env === "subparts" || env === "subsubparts") {
        target = { kind: "none" };
        if (!opening && env === "parts") part = null;
      } else if (EXAM_CHOICE_ENVS.has(env)) {
        inChoices = opening;
        if (opening && !part && q) implicitPart(line);
        target = { kind: "none" };
      } else if (EXAM_SOLUTION_ENVS.has(env)) {
        if (opening) {
          const o = src.optional(i);
          if (o) i = o.end;
          target = { kind: "solution" };
          bufLine = line;
        } else {
          // turn the solution into an answer key where possible
          const p = part;
          if (p && p.choices.length === 0 && !p.key.value) {
            const v = valueFromSolution(p.solution);
            if (v) {
              p.key.value = v.value;
              if (v.guessed)
                issues.push({ line, level: "warning", message: `Answer "${v.value}" was taken from the end of the solution; check it.` });
            }
          }
          target = { kind: "none" };
        }
      }
      continue;
    }

    if (!inQuestions) {
      i = end;
      continue;
    }

    if (name === "question" || name === "titledquestion") {
      flush();
      i = end;
      let heading = "";
      if (name === "titledquestion") {
        const g = src.group(i);
        if (g && g !== "unbalanced") {
          heading = cleanText(g.text);
          i = g.end;
        }
      }
      const o = src.optional(i);
      if (o) i = o.end;
      q = { text: heading ? `${heading}.` : "", parts: [], line };
      part = null;
      questions.push(q);
      if (o) q.parts.push((part = newPart(line, "", points(o.text, line, issues))));
      target = { kind: "question" };
      // A point value on the question belongs to its implicit part; real \part
      // commands below replace it.
      if (part) (part as ImportedPart & { implicit?: boolean }).implicit = true;
      continue;
    }

    if (name === "part" || name === "subpart" || name === "subsubpart") {
      flush();
      i = end;
      if (!q) {
        issues.push({ line, level: "error", message: `\\${name} comes before any \\question; it was skipped.` });
        continue;
      }
      if (name !== "part" && !warnedSubpart) {
        warnedSubpart = true;
        issues.push({ line, level: "warning", message: "Subparts were imported as parts." });
      }
      const o = src.optional(i);
      if (o) i = o.end;
      // drop an implicit part that only carried the question's points
      const only = q.parts.length === 1 ? (q.parts[0] as ImportedPart & { implicit?: boolean }) : null;
      if (only?.implicit && !only.prompt && only.choices.length === 0 && !only.key.value) q.parts = [];
      part = newPart(line, "", points(o?.text, line, issues));
      q.parts.push(part);
      target = { kind: "part" };
      continue;
    }

    if (inChoices && (name === "choice" || name === "CorrectChoice" || name === "correctchoice")) {
      flush();
      i = end;
      const p = part ?? (q ? implicitPart(line) : null);
      if (!p) continue;
      const id = `c${p.choices.length + 1}`;
      p.choices.push({ id, text: "" });
      if (name !== "choice") p.key.correct = [...(p.key.correct ?? []), id];
      target = { kind: "choice", correct: name !== "choice" };
      bufLine = line;
      continue;
    }

    // Any other command is part of the running text.
    if (!buf.trim()) bufLine = line;
    buf += s.slice(at, end);
    i = end;
  }
  flush();
  for (const qq of questions) for (const p of qq.parts) delete (p as ImportedPart & { implicit?: boolean }).implicit;
  return { title, questions };
}

// ---------------------------------------------------------------------------

export function importTex(raw: string): ImportResult {
  const src = new Source(raw);
  const issues: ImportIssue[] = [];
  const isExam = /\\begin\{questions\}/.test(src.s);
  const ours = /\\(aufgabe|task)\s*[[{]/.test(src.s);
  if (!isExam && !ours) {
    return {
      format: "none",
      title: null,
      questions: [],
      issues: [{ line: 1, level: "error", message: "No questions found: expected \\aufgabe{…} or an exam \\begin{questions}." }],
    };
  }
  const { title, questions } = isExam ? parseExam(src, issues) : parseOurs(src, issues);
  finish(questions, issues);
  issues.sort((a, b) => a.line - b.line);
  return { format: isExam ? "exam" : "mindswipe", title, questions, issues };
}
