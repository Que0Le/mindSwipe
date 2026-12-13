// Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { THEMES, PROJECTOR, tokens, checks, contrast, mix, normHex, parsePalette, baseFromPalette, themeById, isLight, hoverOf, textOn } from "../src/theme.ts";

test("every preset keeps the contrast rules (WCAG 2.2)", () => {
  for (const t of THEMES) {
    const failing = checks(tokens(t)).filter((c) => !c.ok);
    assert.deepEqual(failing, [], `${t.name}: ${failing.map((c) => `${c.label} ${c.ratio.toFixed(2)}`).join(", ")}`);
  }
});

test("the default theme keeps the colours the app always had", () => {
  const k = tokens(themeById("midnight"));
  assert.equal(k.bg, "#0b0b0c");
  assert.equal(k["surface-2"], "#202023");
  assert.equal(k.border, "#2c2c30");
  assert.equal(k.muted, "#a1a1aa");
  assert.equal(k["accent-soft"], "#2a2550");
  assert.equal(k["bad-text"], "#ffd0d0");
  assert.equal(k.right, "#27a463");
});

test("colour maths: hex forms, mixing, contrast", () => {
  assert.equal(normHex("ABC"), "#aabbcc");
  assert.equal(normHex("#123456"), "#123456");
  assert.equal(normHex("#12345"), null);
  assert.equal(mix("#000000", "#ffffff", 0.5), "#808080");
  assert.equal(Math.round(contrast("#000000", "#ffffff")), 21);
  assert.equal(contrast("#777777", "#777777"), 1);
});

test("a palette from a Coolors link or a list of hex codes", () => {
  assert.deepEqual(parsePalette("https://coolors.co/264653-2a9d8f-e9c46a-f4a261-e76f51"), [
    "#264653",
    "#2a9d8f",
    "#e9c46a",
    "#f4a261",
    "#e76f51",
  ]);
  assert.deepEqual(parsePalette("#FFF, #264653\n#264653"), ["#ffffff", "#264653"]);
  assert.deepEqual(parsePalette("no colours here, just words like facade"), []);
});

test("a theme from a palette: darkest or lightest behind, readable text, a colourful accent", () => {
  const hexes = parsePalette("264653-2a9d8f-e9c46a-f4a261-e76f51");
  const from = themeById("midnight").base;
  const dark = baseFromPalette(hexes, false, from);
  assert.equal(dark.bg, "#264653");
  assert.ok(contrast(dark.text, dark.bg) >= 7);
  assert.ok(contrast(dark.accent, dark.surface) >= 3);
  assert.equal(dark.good, from.good); // meaning colours stay
  // muted text is worked out to stay readable on the palette's cards
  const muted = checks(tokens({ id: "x", name: "x", base: dark })).find((c) => c.label === "Muted text on cards");
  assert.ok(muted.ok, `muted ${muted.ratio}`);

  const light = baseFromPalette(hexes, true, themeById("daylight").base);
  assert.ok(isLight(light.bg));
  assert.ok(contrast(light.text, light.bg) >= 7);
});

test("a button's hover shade never reads worse than the button itself", () => {
  // a spread of colours across hue and lightness
  for (let r = 0; r < 256; r += 51)
    for (let g = 0; g < 256; g += 51)
      for (let b = 0; b < 256; b += 51) {
        const bg = `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
        const fg = textOn(bg);
        assert.ok(contrast(fg, hoverOf(bg, fg)) >= contrast(fg, bg) - 1e-9, bg);
      }
});

test("styles.css declares every theme colour, with the default theme's value", () => {
  // the values the page shows before themeStore runs, and the list of names CSS may use
  const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
  const root = css.slice(css.indexOf(":root"), css.indexOf("}"));
  for (const [name, value] of Object.entries(tokens(themeById("midnight")))) {
    const m = new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`).exec(root);
    assert.ok(m, `--${name} missing from :root`);
    assert.equal(m[1], value, `--${name}`);
  }
});

test("the frame follows the cards unless a theme gives it its own colour", () => {
  for (const th of THEMES) {
    const t = tokens(th);
    assert.equal(t.frame, t.surface, th.name);
    assert.equal(t["frame-2"], t["surface-2"], th.name);
    assert.equal(t["frame-line"], t.border, th.name);
    assert.equal(t["frame-text"], t.text, th.name);
    assert.equal(t["frame-muted"], t.muted, th.name);
  }
  // a dark header over a light page: the frame's text turns light and every rule holds
  const base = { ...themeById("daylight").base, frame: "#1d1b3a" };
  const t = tokens({ id: "x", name: "x", base });
  assert.equal(t.frame, "#1d1b3a");
  assert.ok(isLight(t["frame-text"]), "light text on the dark frame");
  assert.equal(t.surface, "#ffffff", "the page's cards stay as they were");
  const failing = checks(t).filter((c) => !c.ok);
  assert.deepEqual(failing, [], failing.map((c) => `${c.label} ${c.ratio.toFixed(2)}`).join(", "));
});

test("every colour written into the CSS is a variable, a black shadow or marked fixed", () => {
  const dir = (d) => readdirSync(new URL(`../src/${d}`, import.meta.url)).filter((f) => f.endsWith(".css")).map((f) => d + f);
  const files = [...dir(""), ...dir("css/")];
  assert.ok(files.length >= 12, "found the stylesheets");
  const loose = [];
  for (const f of files) {
    readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8")
      .split("\n")
      .forEach((line, i) => {
        if (!/#[0-9a-f]{3,8}\b|rgba?\(/i.test(line)) return;
        if (/^\s*--[a-z0-9-]+:/.test(line)) return; // declares a colour
        if (/\/\* fixed:/.test(line)) return; // says why it stays fixed
        // shadows, the dimming behind dialogs and fade masks are black in every theme
        const rest = line.replace(/rgba?\(\s*0[ ,]+0[ ,]+0[^)]*\)|#000\b/g, "");
        if (!/#[0-9a-f]{3,8}\b|rgba?\(/i.test(rest)) return;
        loose.push(`${f}:${i + 1}: ${line.trim()}`);
      });
  }
  assert.deepEqual(loose, [], "give it a theme variable, or a /* fixed: why */ comment");
});

test("code blocks: every colour in them reads at 4.5:1 on their dark backgrounds", () => {
  const css = readFileSync(new URL("../src/rich.css", import.meta.url), "utf8");
  const block = css.slice(css.indexOf("\n.cb {"), css.indexOf("}", css.indexOf("\n.cb {")));
  const v = Object.fromEntries([...block.matchAll(/--([a-z-]+):\s*(#[0-9a-f]{6});/gi)].map((m) => [m[1], m[2]]));
  const backs = ["cb-bg", "cb-compact", "cb-mark"];
  const fronts = ["cb-text", "text", "muted", ...Object.keys(v).filter((k) => k.startsWith("tk-"))];
  assert.ok(fronts.length >= 10, "the token colours are declared in .cb");
  for (const fg of fronts) for (const bg of backs) assert.ok(contrast(v[fg], v[bg]) >= 4.5, `${fg} on ${bg}: ${contrast(v[fg], v[bg]).toFixed(2)}`);
  // line numbers: on plain lines only; a marked line's number uses --text
  for (const bg of ["cb-bg", "cb-compact"]) assert.ok(contrast(v["cb-gutter"], v[bg]) >= 4.5, `cb-gutter on ${bg}`);
  assert.ok(contrast(v.text, v["cb-mark-n"]) >= 4.5, "text on a marked line's number");
});

test("projector mode: the CSS block is the Projector theme, and it passes every rule", () => {
  const css = readFileSync(new URL("../src/css/class-page.css", import.meta.url), "utf8");
  const at = css.indexOf("body.cls-presenting {");
  const block = css.slice(at, css.indexOf("}", at));
  const inCss = Object.fromEntries([...block.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]));
  const t = tokens(PROJECTOR);
  assert.deepEqual(inCss, t, "class-page.css body.cls-presenting = tokens(PROJECTOR)");
  const failed = checks(t).filter((c) => !c.ok);
  assert.deepEqual(failed.map((c) => `${c.label}: ${c.ratio.toFixed(2)} < ${c.min}`), []);
});
