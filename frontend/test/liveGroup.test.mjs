import { test } from "node:test";
import assert from "node:assert/strict";
import { boardRows, cleanCode, joinRoute, showCode, shownRows, studentRows, twoWrong, typedRows } from "../src/liveGroup.ts";

test("addresses: the form, the QR code's link, the teacher's page", () => {
  assert.deepEqual(joinRoute("/join"), { page: "join", code: null });
  assert.deepEqual(joinRoute("/join/acd234"), { page: "join", code: "ACD234" });
  assert.deepEqual(joinRoute("/join/host/5"), { page: "host", groupId: 5 });
  assert.deepEqual(joinRoute("/join/host/x"), { page: "join", code: null });
});

test("a code reads the same however it is typed", () => {
  assert.equal(showCode("ACD234"), "ACD 234");
  for (const s of ["acd 234", "ACD-234", " Acd234 "]) assert.equal(cleanCode(s), "ACD234");
});

const at = (min) => new Date(Date.UTC(2026, 0, 1, 8, min)).toISOString();
const parts = [{ id: 1, type: "number" }, { id: 2, type: "choice" }, { id: 3, type: "text" }, { id: 9, type: "reveal" }];
const student = (id, o = {}) => ({ id, name: `S${id}`, removed: false, joinedAt: at(0), active: true, ...o });
const answer = (studentId, partId, correct, min) => ({ studentId, partId, correct, response: {}, at: at(min) });
const view = (students, answers, o = {}) => ({ now: at(10), taskId: 1, taskStartedAt: at(1), ended: false, students, answers, ...o });

test("a line per student in joining order: answered, right, who needs a look", () => {
  const rows = studentRows(
    view(
      [student(1), student(2), student(3), student(4, { joinedAt: at(9) })],
      [
        answer(1, 1, true, 8), answer(1, 9, true, 9), // a revealed card is no answer
        answer(2, 1, true, 7), answer(2, 2, false, 8), answer(2, 3, false, 9),
        answer(3, 1, false, 8), answer(3, 2, false, 9),
      ]
    ),
    parts
  );
  assert.deepEqual(rows.map((r) => [r.name, r.answered, r.right, r.help]), [
    ["S1", 1, 1, null],
    ["S2", 3, 1, null], // done: nothing to help with any more
    ["S3", 2, 0, "two wrong in a row"],
    ["S4", 0, 0, null], // only just joined
  ]);
});

test("quiet too long: counted from the last answer, the start or joining", () => {
  const help = (v) => studentRows(v, parts)[0].help;
  assert.equal(help(view([student(1)], [])), "no answer for 9 min");
  assert.equal(help(view([student(1)], [answer(1, 1, true, 6)])), "no answer for 4 min");
  assert.equal(help(view([student(1)], [answer(1, 1, true, 7)])), null);
  assert.equal(help(view([student(1)], [], { ended: true })), null);
  assert.equal(help(view([student(1)], [], { together: true, released: true })), null, "checked: nothing left to do");
  assert.notEqual(help(view([student(1)], [], { together: true, released: false })), null);
  assert.equal(help(view([student(1, { removed: true })], [])), null);
});

test("two wrong in a row looks at the last two only", () => {
  const f = (s) => [...s].map((c) => ({ correct: c === "r" }));
  assert.equal(twoWrong(f("ww")), true);
  assert.equal(twoWrong(f("rww")), true);
  assert.equal(twoWrong(f("wwr")), false);
  assert.equal(twoWrong(f("w")), false);
});

const typed = (values, hidden = []) =>
  values.map((v, i) => ({ studentId: i + 1, partId: 1, response: { value: v }, correct: v === "7", hidden: hidden.includes(v), at: at(i) }));

test("typed answers: the most common first, equal ones together, the right one always there", () => {
  const rows = typedRows("number", "7", typed(["0,5", "3", "1/2", "7"]));
  assert.deepEqual(rows.map((r) => [r.text, r.count, r.correct]), [["0,5", 2, false], ["7", 1, true], ["3", 1, false]]);
  assert.deepEqual(typedRows("number", "7", typed(["3"])).map((r) => [r.text, r.count]), [["3", 1], ["7", 0]]);
});

test("top five with the right one, the rest behind others", () => {
  const rows = typedRows("number", "7", typed(["1", "1", "2", "2", "3", "3", "4", "4", "5", "5", "6", "6", "7"]));
  const { top, rest, others } = boardRows(rows, false);
  assert.deepEqual(top.map((r) => r.text), ["1", "2", "3", "4", "7"]);
  assert.deepEqual([rest.length, others], [2, 4]);
});

test("on the projector: no hidden answer, single ones only on request", () => {
  const rows = typedRows("text", "ja", typed(["rude", "rude", "odd", "no", "no"], ["rude"]));
  const { top, rest, others } = boardRows(rows, true);
  assert.deepEqual(top.map((r) => r.text), ["no", "ja"]);
  assert.deepEqual(rest.map((r) => r.text), ["odd"]);
  assert.equal(others, 3, "the hidden ones are counted");
  assert.equal(boardRows(rows, false).top.find((r) => r.text === "rude").hidden, true);
});

test("a student's device: the same top five, what the server left out is counted", () => {
  const wrong = ["1", "2", "3", "4", "5"].map((text, i) => ({ text, count: 9 - i }));
  const { top, rest, others } = shownRows("7", { answered: 40, right: 1, wrong });
  assert.deepEqual(top.map((r) => r.text), ["1", "2", "3", "4", "7"]);
  assert.deepEqual(rest.map((r) => r.text), ["5"]);
  assert.equal(others, 9, "5 of them readable, 4 only counted");
});
