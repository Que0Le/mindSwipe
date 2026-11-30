// Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { groupAnswers } from "../src/answerStats.ts";

test("equal numbers are one answer, right first, wrong by count", () => {
  const g = groupAnswers("number", [], [
    { userId: "a", response: { value: "8" }, correct: true },
    { userId: "b", response: { value: "80" }, correct: false },
    { userId: "c", response: { value: "0,8" }, correct: false },
    { userId: "d", response: { value: "4/5" }, correct: false },
    { userId: "e", response: { value: "0.8" }, correct: false },
    { userId: "f", response: { value: "abc" }, correct: false },
  ]);
  assert.deepEqual(
    g.map((x) => [x.text, x.count, x.correct]),
    [["8", 1, true], ["0,8", 3, false], ["80", 1, false], ["abc", 1, false]]
  );
  assert.equal(g[1].share, 50);
  assert.deepEqual(g[1].userIds, ["c", "d", "e"]);
});

test("choices: the same set of choices in any order is one answer", () => {
  const choices = [{ id: "c1", text: "x" }, { id: "c2", text: "y" }, { id: "c3", text: "z" }];
  const g = groupAnswers("multiple", choices, [
    { userId: "a", response: { choices: ["c2", "c1"] }, correct: false },
    { userId: "b", response: { choices: ["c1", "c2"] }, correct: false },
    { userId: "c", response: { choices: ["c3"] }, correct: true },
  ]);
  assert.deepEqual(g.map((x) => [x.text, x.count]), [["z", 1], ["x + y", 2]]);
  assert.deepEqual(groupAnswers("single", choices, []), []);
});
