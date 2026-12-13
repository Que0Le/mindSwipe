// Draws the demo pictures as SVG and saves them as PNG (Edge, headless) into ../media.
// Usage: node pics.mjs   (needs: npm i playwright-core, and Microsoft Edge)
import { chromium } from "playwright-core";
import { writeFileSync } from "node:fs";

const INK = "#1f2933", GRID = "#d5dbe1", AXIS = "#52606d", BLUE = "#2563eb", RED = "#dc2626";

/** A coordinate grid from x0..x1, y0..y1 with function f drawn on it. */
function graph(f, { x0 = -4, x1 = 5, y0 = -5, y1 = 5, size = 360, label = "", color = BLUE, ticks = true } = {}) {
  const u = size / Math.max(x1 - x0, y1 - y0);
  const W = (x1 - x0) * u, H = (y1 - y0) * u;
  const X = (x) => (x - x0) * u, Y = (y) => (y1 - y) * u;
  let s = "";
  for (let x = x0; x <= x1; x++) s += `<line x1="${X(x)}" y1="0" x2="${X(x)}" y2="${H}" stroke="${GRID}"/>`;
  for (let y = y0; y <= y1; y++) s += `<line x1="0" y1="${Y(y)}" x2="${W}" y2="${Y(y)}" stroke="${GRID}"/>`;
  s += `<line x1="0" y1="${Y(0)}" x2="${W}" y2="${Y(0)}" stroke="${AXIS}" stroke-width="2"/>`;
  s += `<line x1="${X(0)}" y1="0" x2="${X(0)}" y2="${H}" stroke="${AXIS}" stroke-width="2"/>`;
  s += `<text x="${W - 12}" y="${Y(0) - 8}" font-size="16" fill="${AXIS}">x</text><text x="${X(0) + 8}" y="16" font-size="16" fill="${AXIS}">y</text>`;
  if (ticks) {
    for (let x = x0 + 1; x < x1; x++) if (x) s += `<text x="${X(x)}" y="${Y(0) + 17}" font-size="12" fill="${AXIS}" text-anchor="middle">${x}</text>`;
    for (let y = y0 + 1; y < y1; y++) if (y) s += `<text x="${X(0) - 6}" y="${Y(y) + 4}" font-size="12" fill="${AXIS}" text-anchor="end">${y}</text>`;
  }
  let d = "";
  for (let i = 0; i <= 400; i++) {
    const x = x0 + ((x1 - x0) * i) / 400, y = f(x);
    d += `${d ? "L" : "M"}${X(x).toFixed(1)},${Math.max(-50, Math.min(H + 50, Y(y))).toFixed(1)}`;
  }
  s += `<path d="${d}" fill="none" stroke="${color}" stroke-width="3"/>`;
  if (label) s += `<text x="12" y="${H - 12}" font-size="26" font-weight="700" fill="${INK}">${label}</text>`;
  return { w: W, h: H, svg: s };
}

const clock = (() => {
  const c = 180, r = 160;
  let s = `<circle cx="${c}" cy="${c}" r="${r}" fill="#fff" stroke="${INK}" stroke-width="8"/>`;
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * 2 * Math.PI, big = i % 5 === 0, r1 = big ? r - 22 : r - 12;
    s += `<line x1="${c + Math.sin(a) * r1}" y1="${c - Math.cos(a) * r1}" x2="${c + Math.sin(a) * (r - 6)}" y2="${c - Math.cos(a) * (r - 6)}" stroke="${INK}" stroke-width="${big ? 5 : 2}"/>`;
    if (big) {
      const n = i / 5 || 12;
      s += `<text x="${c + Math.sin(a) * (r - 46)}" y="${c - Math.cos(a) * (r - 46) + 10}" font-size="28" text-anchor="middle" fill="${INK}">${n}</text>`;
    }
  }
  const hand = (deg, len, w, col) => {
    const a = (deg * Math.PI) / 180;
    return `<line x1="${c}" y1="${c}" x2="${c + Math.sin(a) * len}" y2="${c - Math.cos(a) * len}" stroke="${col}" stroke-width="${w}" stroke-linecap="round"/>`;
  };
  s += hand(4 * 30 + 40 * 0.5, 85, 12, INK) + hand(40 * 6, 130, 7, INK) + `<circle cx="${c}" cy="${c}" r="10" fill="${RED}"/>`;
  return { w: 360, h: 360, svg: s };
})();

// a cat under a table, with a ball on the table
const room = {
  w: 520, h: 340,
  svg: `<rect width="520" height="340" fill="#fdf6e3"/><rect y="290" width="520" height="50" fill="#e9d8b4"/>
  <rect x="110" y="150" width="300" height="22" rx="4" fill="#8b5a2b"/>
  <rect x="130" y="172" width="18" height="120" fill="#7a4e25"/><rect x="372" y="172" width="18" height="120" fill="#7a4e25"/>
  <circle cx="330" cy="128" r="22" fill="${RED}"/><path d="M310 128 Q330 112 350 128" stroke="#fff" stroke-width="4" fill="none"/>
  <g transform="translate(240 245)">
    <ellipse cx="0" cy="22" rx="44" ry="26" fill="#f59e0b"/>
    <circle cx="-38" cy="-4" r="24" fill="#f59e0b"/>
    <path d="M-56 -18 L-52 -42 L-38 -26 Z M-34 -26 L-22 -44 L-18 -20 Z" fill="#f59e0b"/>
    <circle cx="-46" cy="-6" r="3.5" fill="${INK}"/><circle cx="-30" cy="-6" r="3.5" fill="${INK}"/>
    <path d="M42 18 Q74 0 66 -26" stroke="#f59e0b" stroke-width="9" fill="none" stroke-linecap="round"/>
  </g>`,
};

// right triangle with legs 6 and 8
const triangle = {
  w: 420, h: 320,
  svg: `<rect width="420" height="320" fill="#fff"/>
  <polygon points="60,260 360,260 60,40" fill="#dbeafe" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
  <rect x="60" y="234" width="26" height="26" fill="none" stroke="${INK}" stroke-width="3"/>
  <text x="210" y="295" font-size="28" text-anchor="middle" fill="${INK}">8 cm</text>
  <text x="22" y="160" font-size="28" text-anchor="middle" fill="${INK}">6 cm</text>
  <text x="232" y="135" font-size="32" font-style="italic" font-weight="700" fill="${RED}">x</text>`,
};

const P = (a, d, e) => (x) => a * (x - d) ** 2 + e;
const small = { x0: -4, x1: 4, y0: -4, y1: 4, size: 240, ticks: false };
const pics = {
  "parabola": graph(P(1, 2, -3), { x0: -3, x1: 7, y0: -5, y1: 5, size: 400 }),
  "graph-a": graph(P(-1, 1, 2), { ...small, label: "A" }),
  "graph-b": graph(P(1, 1, 2), { ...small, label: "B" }),
  "graph-c": graph(P(-1, -1, 2), { ...small, label: "C" }),
  "graph-d": graph(P(-1, 1, -2), { ...small, label: "D" }),
  clock, room, triangle,
};

const browser = await chromium.launch({ channel: "msedge", headless: true });
const page = await browser.newPage({ deviceScaleFactor: 2 });
for (const [name, p] of Object.entries(pics)) {
  const pad = name.startsWith("graph") || name === "parabola" ? 8 : 0;
  await page.setContent(`<body style="margin:0;background:#fff;font-family:Segoe UI,Arial,sans-serif">
    <svg id="s" xmlns="http://www.w3.org/2000/svg" width="${p.w + 2 * pad}" height="${p.h + 2 * pad}" style="display:block;background:#fff">
    <g transform="translate(${pad} ${pad})">${p.svg}</g></svg></body>`);
  writeFileSync(new URL(`../media/${name}.png`, import.meta.url), await page.locator("#s").screenshot({ type: "png" }));
  console.log(name, `${(p.w + 2 * pad) * 2}x${(p.h + 2 * pad) * 2}`);
}
await browser.close();
