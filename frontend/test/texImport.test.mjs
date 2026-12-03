// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { importTex, cleanText } from "../src/texImport.ts";

const warnings = (r) => r.issues.map((i) => `${i.line}: ${i.message}`);

test("our format: the draft from PHASE3.md", () => {
  const r = importTex(String.raw`\aufgabe{A phone plan costs 5\,€ a month and 0.10\,€ a minute.}
\teil{Cost of 30 minutes in €?}        \loesung{8}
\teil{How many minutes for 12\,€?}[2]  \loesung{70}
`);
  assert.equal(r.format, "mindswipe");
  assert.equal(r.questions.length, 1);
  const [q] = r.questions;
  assert.equal(q.text, "A phone plan costs 5\u202f€ a month and 0.10\u202f€ a minute.");
  assert.deepEqual(
    q.parts.map((p) => [p.prompt, p.key.value, p.points, p.answerType]),
    [["Cost of 30 minutes in €?", "8", 1, "number"], ["How many minutes for 12\u202f€?", "70", 2, "number"]]
  );
  assert.deepEqual(r.issues, []);
});

test("our format: choices, explanation, missing answers, problems by line", () => {
  const r = importTex(String.raw`\documentclass{article}
\usepackage{mindswipe}
\begin{document}
\titel{Fractions}
\aufgabe{Which is larger?}
\teil{}  \wahl{$\frac35$}  \richtig{$\frac23$}
\aufgabe{Which equal $\frac12$?}
\teil[2]{Choose all}  \richtig{$\frac24$} \wahl{$\frac35$} \richtig{$0{,}5$}
\aufgabe{Solve $3x + 4 = 19$.}
\teil{$x = $}  % answer still missing
\erklaerung{$3x = 15$}
\teil{Check it} \loesung{five}
\loesung{3}
some stray words
\foo{bar}
\end{document}`);
  assert.equal(r.title, "Fractions");
  assert.equal(r.questions.length, 3);
  const [a, b, c] = r.questions;
  assert.equal(a.parts[0].answerType, "choice");
  assert.deepEqual(a.parts[0].key.correct, ["c2"]);
  assert.equal(b.parts[0].answerType, "choice");
  assert.equal(b.parts[0].points, 2);
  assert.deepEqual(b.parts[0].key.correct, ["c1", "c3"]);
  assert.equal(c.parts[0].solution, "$3x = 15$");
  assert.equal(c.parts[0].key.value, undefined);
  assert.equal(c.parts[1].key.value, "3"); // the second \loesung wins
  assert.deepEqual(warnings(r), [
    "10: 3a has no answer yet. Type it in the form.",
    "13: A second \\loesung for the same part replaced the first.",
    "14: Text outside \\aufgabe{…} or \\teil{…} was skipped.",
    "15: \\foo is not an import command and was skipped.",
  ]);
});

test("our format: an answer that is not a number is checked as text", () => {
  const r = importTex("\\aufgabe{Is 7 a prime?}\n\\teil{} \\loesung{ ja }");
  const p = r.questions[0].parts[0];
  assert.equal(p.answerType, "text");
  assert.deepEqual(p.key, { accepted: ["ja"] });
  assert.deepEqual(warnings(r), ['2: 1a: "ja" is not a number, so it is checked as text. Check it in the form.']);
});

test("our format: an unclosed brace stops with an error, earlier questions stay", () => {
  const r = importTex("\\aufgabe{One}\n\\teil{a} \\loesung{1}\n\\aufgabe{Two\n\\teil{b}");
  assert.equal(r.questions.length, 1);
  assert.equal(r.issues[0].level, "error");
  assert.equal(r.issues[0].line, 3);
});

test("our format: \\teil before \\aufgabe is reported", () => {
  const r = importTex("\\teil{lost} \\loesung{1}\n\\aufgabe{Q} \\loesung{2}");
  assert.equal(r.questions.length, 1);
  assert.equal(r.questions[0].parts[0].key.value, "2");
  assert.ok(warnings(r).some((w) => w.startsWith("1: \\teil comes before")));
});

test("the exam class", () => {
  const r = importTex(String.raw`\documentclass{exam}
\title{Test 3}
\begin{document}
\begin{questions}
\question A rectangle has a perimeter of 26 cm.
\begin{parts}
\part[2] Width in cm?
\begin{solution} $2w + 2(w+3) = 26$, so $w = 5$. \end{solution}
\part Area?
\begin{solution} 40 \end{solution}
\end{parts}
\question[1] Which is larger?
\begin{choices}
\choice $\frac35$
\CorrectChoice $\frac23$
\end{choices}
\question[3] Explain why.
\end{questions}
\end{document}`);
  assert.equal(r.format, "exam");
  assert.equal(r.title, "Test 3");
  assert.equal(r.questions.length, 3);
  const [a, b, c] = r.questions;
  assert.equal(a.text, "A rectangle has a perimeter of 26 cm.");
  assert.deepEqual(a.parts.map((p) => [p.prompt, p.points, p.key.value]), [["Width in cm?", 2, "5"], ["Area?", 1, "40"]]);
  assert.equal(b.parts.length, 1);
  assert.equal(b.parts[0].answerType, "choice");
  assert.deepEqual(b.parts[0].choices.map((x) => x.text), ["$\\frac35$", "$\\frac23$"]);
  assert.deepEqual(b.parts[0].key.correct, ["c2"]);
  assert.equal(c.parts[0].points, 3);
  assert.deepEqual(warnings(r), [
    '8: Answer "5" was taken from the end of the solution; check it.',
    "17: 3a has no answer yet. Type it in the form.",
  ]);
});

test("nothing to import", () => {
  const r = importTex("\\section{Hello} just text");
  assert.equal(r.format, "none");
  assert.equal(r.issues[0].level, "error");
});

test("text cleanup keeps maths and turns macros into characters", () => {
  assert.equal(cleanText("Kostet 5\\,\\euro{} und \\textbf{mehr}"), "Kostet 5\u202f€ und mehr");
  assert.equal(cleanText("Löse \\(x^2 = 4\\) und 50\\%"), "Löse $x^2 = 4$ und 50%");
  assert.equal(cleanText("Preis 5 \\$ \n weiter"), "Preis 5 \\$ weiter");
});

test("the example worksheet imports cleanly", () => {
  const src = readFileSync(new URL("../public/latex/beispiel.tex", import.meta.url), "utf8");
  const r = importTex(src);
  assert.equal(r.format, "mindswipe");
  assert.ok(r.questions.length >= 3);
  assert.deepEqual(r.issues, []);
});

test("the example in Edit tips and Import LaTeX imports cleanly", async () => {
  const { EXAMPLE_TEX } = await import("../src/components/classroom/exampleTex.ts");
  const r = importTex(EXAMPLE_TEX);
  assert.equal(r.title, "Linear equations");
  assert.deepEqual(r.questions.map((q) => q.parts.map((p) => p.answerType).join(",")), ["number,number", "number,number", "choice", "text"]);
  assert.deepEqual(r.questions[2].parts[0].key.correct, ["c1", "c3"]);
  assert.deepEqual(warnings(r), ['16: 4a: "ja" is not a number, so it is checked as text. Check it in the form.']);
});
