// Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { countChoices, groupAnswers } from "../src/answerStats.ts";

test("equal numbers are one answer, in the order they first came in", () => {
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
    [["8", 1, true], ["80", 1, false], ["0,8", 3, false], ["abc", 1, false]]
  );
  assert.deepEqual(g[2].userIds, ["c", "d", "e"]);
});

test("choices: the same set of choices in any order is one answer", () => {
  const choices = [{ id: "c1", text: "x" }, { id: "c2", text: "y" }, { id: "c3", text: "z" }];
  const g = groupAnswers("choice", choices, [
    { userId: "c", response: { choices: ["c3"] }, correct: true },
    { userId: "a", response: { choices: ["c2", "c1"] }, correct: false },
    { userId: "b", response: { choices: ["c1", "c2"] }, correct: false },
  ]);
  assert.deepEqual(g.map((x) => [x.text, x.count]), [["z", 1], ["x + y", 2]]);
  assert.deepEqual(groupAnswers("choice", choices, []), []);
});

test("text: the same words are one answer, unless case decided right and wrong", () => {
  const g = groupAnswers("text", [], [
    { userId: "a", response: { value: "Pythagoras" }, correct: true },
    { userId: "b", response: { value: " pythagoras" }, correct: true },
    { userId: "c", response: { value: "Pytagoras" }, correct: false },
    { userId: "d", response: { value: "Pythagoras " }, correct: true },
  ]);
  assert.deepEqual(g.map((x) => [x.text, x.count, x.correct]), [["Pythagoras", 3, true], ["Pytagoras", 1, false]]);
  const cs = groupAnswers("text", [], [
    { userId: "a", response: { value: "Ja" }, correct: true },
    { userId: "b", response: { value: "ja" }, correct: false },
  ]);
  assert.deepEqual(cs.map((x) => [x.text, x.correct]), [["Ja", true], ["ja", false]]);
});

test("choices: counted per choice in the students' order, plus all correct", () => {
  const choices = [{ id: "c1" }, { id: "c2" }, { id: "c3" }];
  const r = countChoices(choices, [
    { userId: "a", response: { choices: ["c1", "c3"] }, correct: true },
    { userId: "b", response: { choices: ["c1"] }, correct: false },
    { userId: "c", response: { choices: ["c1", "c2"] }, correct: false },
    { userId: "d", response: { choices: ["c3", "c1"] }, correct: true },
  ]);
  assert.deepEqual(r.choices.map((c) => [c.id, c.count]), [["c1", 4], ["c2", 1], ["c3", 2]]);
  assert.equal(r.allCorrect, 2);
  assert.deepEqual(countChoices(choices, []).choices.map((c) => c.count), [0, 0, 0]);
});
