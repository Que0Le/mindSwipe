// Run: npm test   (Node reads the .ts import directly)
import { test } from "node:test";
import assert from "node:assert/strict";
import { looseMath, splitMath } from "../src/mathSplit.ts";

const t = (text) => ({ math: false, text });
const m = (tex, display = false) => ({ math: true, tex, display });

test("inline and display maths", () => {
  assert.deepEqual(splitMath("Löse $x^2 = 9$."), [t("Löse "), m("x^2 = 9"), t(".")]);
  assert.deepEqual(splitMath("$a$ und $b$"), [m("a"), t(" und "), m("b")]);
  assert.deepEqual(splitMath("Es gilt $$\\frac{1}{2}$$"), [t("Es gilt "), m("\\frac{1}{2}", true)]);
  assert.deepEqual(splitMath("$0{,}5 \\cdot x$"), [m("0{,}5 \\cdot x")]);
});

test("dollar signs that are not maths stay text", () => {
  for (const s of ["", "Kein Mathe", "Kostet 5 $", "5 $ oder 10 $", "$5 und $10", "echo $HOME $PATH", "offen $x^2"]) {
    assert.deepEqual(splitMath(s), s ? [t(s)] : [], s);
  }
});

test("escaped dollar", () => {
  assert.deepEqual(splitMath("Preis: \\$5 und \\$10"), [t("Preis: $5 und $10")]);
  assert.deepEqual(splitMath("$\\$5 + x$"), [m("\\$5 + x")]);
});

test("\\( \\) inline and \\[ \\] display", () => {
  assert.deepEqual(splitMath("Löse \\(x^2 = 9\\)."), [t("Löse "), m("x^2 = 9"), t(".")]);
  assert.deepEqual(splitMath("Es gilt \\[\\frac{1}{2}\\]"), [t("Es gilt "), m("\\frac{1}{2}", true)]);
  assert.deepEqual(splitMath("\\[\na + b\n\\]"), [m("a + b", true)]);
  assert.deepEqual(splitMath("\\(a\nb\\)"), [t("\\(a\nb\\)")], "inline never crosses a line");
});

test("inline $ never crosses a line break", () => {
  assert.deepEqual(splitMath("Kosten $x\nund y$"), [t("Kosten $x\nund y$")]);
  assert.deepEqual(splitMath("Kosten $x\n$y$"), [t("Kosten $x\n"), m("y")]);
});

test("display maths may span lines and eats the line breaks around it", () => {
  assert.deepEqual(splitMath("Gegeben:\n$$\na + b\n$$\nBerechne."), [t("Gegeben:"), m("a + b", true), t("Berechne.")]);
  assert.deepEqual(splitMath("A\n\n$$x$$\n\nB"), [t("A\n"), m("x", true), t("\nB")]);
  assert.deepEqual(splitMath("$a$\n$b$"), [m("a"), t("\n"), m("b")], "inline keeps its line breaks");
});

test("loose maths is flagged, money is not", () => {
  for (const s of ["", "Kostet 5 $", "5 $ oder 10 $", "$5 und $10", "Preis: \\$5 und \\$x", "$x$ und \\(y\\)", "$$a$$"]) {
    assert.equal(looseMath(s), null, s);
  }
  for (const s of ["Löse $x^2 = 9", "Löse $x + 1 $", "\\(x", "\\[ x"]) {
    assert.notEqual(looseMath(s), null, s);
  }
});
