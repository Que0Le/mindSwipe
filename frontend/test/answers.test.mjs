// Run: npm test. Same cases as supabase/tests/classroom_test.sql, so the
// editor and the database agree on what a number is.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseNumber, isCorrect, keyIsComplete } from "../src/answers.ts";

test("numbers as students write them", () => {
  const cases = [
    ["5", 5], ["-5", -5], ["−5", -5], [" 7 ", 7], ["+3", 3],
    ["0,5", 0.5], ["0.5", 0.5], [".5", 0.5], [",5", 0.5], ["1/2", 0.5], ["-1/2", -0.5],
    ["1 1/2", 1.5], ["\\frac{1}{2}", 0.5], ["\\dfrac{3}{4}", 0.75], ["\\frac12", 0.5],
    ["$0{,}875$", 0.875], ["1.000,5", 1000.5], ["1.000.000", 1000000],
    ["1,000.5", 1000.5], ["1 000", 1000], ["1.500", 1.5], ["1,500", 1.5],
    ["0,875", 0.875], ["7/8", 0.875],
  ];
  for (const [text, want] of cases) assert.equal(parseNumber(text), want, text);
  for (const text of ["abc", "", "1/0", "1,2,3", "5 cm", "x=5", null]) assert.equal(parseNumber(text), null, String(text));
});

test("checking a response", () => {
  assert.ok(isCorrect("number", { value: "1/2" }, { value: "0,5" }));
  assert.ok(isCorrect("number", { value: "0.875" }, { value: "7/8" }));
  assert.ok(!isCorrect("number", { value: "1/3" }, { value: "0.33" }));
  assert.ok(isCorrect("number", { value: "1/3", tolerance: "0.01" }, { value: "0,33" }));
  assert.ok(!isCorrect("number", { value: "8" }, { value: "" }));
  assert.ok(isCorrect("single", { correct: ["c2"] }, { choices: ["c2"] }));
  assert.ok(!isCorrect("multiple", { correct: ["c1", "c3"] }, { choices: ["c1"] }));
  assert.ok(isCorrect("multiple", { correct: ["c1", "c3"] }, { choices: ["c3", "c1"] }));
  assert.ok(!isCorrect("single", { correct: ["c2"] }, { choices: [] }));
  assert.ok(!keyIsComplete("number", { value: "" }));
  assert.ok(keyIsComplete("single", { correct: ["c1"] }));
});
