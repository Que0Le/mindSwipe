// Run: npm test   (Node reads the .ts import directly)
import { test } from "node:test";
import assert from "node:assert/strict";
import Prism from "prismjs";
import { plainLines, tokenLines } from "../src/codeLines.ts";

await import("prismjs/components/prism-java.js");
const java = (code) => tokenLines(Prism.tokenize(code, Prism.languages.java));
const text = (line) => line.map((p) => p.text).join("");

test("plain code: one row per line, empty rows kept", () => {
  assert.deepEqual(plainLines("a\n\nb"), [[{ text: "a", cls: "" }], [], [{ text: "b", cls: "" }]]);
  assert.deepEqual(plainLines(""), [[]]);
});

test("highlighted code keeps every line and every character", () => {
  const code = 'public class A {\n    /* one\n       two */\n    String s = """\n        hi\n        """;\n\n}';
  const lines = java(code);
  assert.deepEqual(lines.map(text), code.split("\n"));
});

test("a token over several lines is split, each piece keeps its class", () => {
  const lines = java("int x; /* a\nb */ int y;");
  assert.equal(lines.length, 2);
  assert.deepEqual(lines[0].at(-1), { text: "/* a", cls: "tk-comment" });
  assert.deepEqual(lines[1][0], { text: "b */", cls: "tk-comment" });
  assert.equal(lines[1].find((p) => p.text === "int").cls, "tk-keyword");
});

test("nested tokens carry their parent's classes", () => {
  const lines = java("List<String> l;");
  const s = lines[0].find((p) => p.text === "String");
  assert.match(s.cls, /tk-class-name/);
});
