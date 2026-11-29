// Run: npm test   (Node reads the .ts import directly)
import { test } from "node:test";
import assert from "node:assert/strict";
import { splitMath } from "../src/mathSplit.ts";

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
