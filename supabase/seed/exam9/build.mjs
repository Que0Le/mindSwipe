#!/usr/bin/env node
// School 1: two maths lists to prepare for the half-year class test
// ("Halbjahresarbeit") of grade 9, handed out by Frau Weber:
//   9A  "Vorbereitung Halbjahresarbeit"          every question marked A or AB
//   9B  "Vorbereitung Halbjahresarbeit – Basis"  every question marked B or AB
// The questions live in t*.mjs next to this file, one file per topic; the
// lists mix the topics, as a class test does. Every key is computed there.
//
//   node supabase/seed/exam9/build.mjs --check    validate and count, no SQL
//   node supabase/seed/exam9/build.mjs --json     the lists as JSON (for a KaTeX check)
//   node supabase/seed/exam9/build.mjs | ssh dev1-u26 'docker exec -i supabase-db psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres'
//
// ADDITIVE and IDEMPOTENT, on top of a loaded School 1 (school1.mjs): it
// removes earlier copies of these two lists (and their hand-outs and answers)
// and saves and hands them out again, through the app's own save_set() and
// create_task(), signed in as Frau Weber. Handed out four days ago, due in six
// weeks; some made-up students have started (Mia Becker in 9A is far ahead).
// Nothing else in the school changes.

import { readdirSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseNumber } from "../../../frontend/src/answers.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const WEBER = "51000000-0000-0000-0000-000000000001";
const TENANT = 2;
const PERIOD = "2026/27";
const LISTS = [
  { lv: "A", cls: "9A", title: "Vorbereitung Halbjahresarbeit",
    note: "Alles, was in der Halbjahresarbeit drankommen kann, bunt gemischt. Arbeite in deinem Tempo; die Lösungswege siehst du nach jedem Check." },
  { lv: "B", cls: "9B", title: "Vorbereitung Halbjahresarbeit – Basis",
    note: "Die wichtigsten Aufgabentypen für die Halbjahresarbeit, Schritt für Schritt. Die Lösungswege siehst du nach jedem Check." },
];
const MAX_QUESTIONS = 200; // save_set() refuses more

// --- load the topics ----------------------------------------------------------
const files = readdirSync(HERE).filter((f) => /^t\d+-.*\.mjs$/.test(f)).sort();
const topics = [];
for (const f of files) {
  const mod = await import(pathToFileURL(`${HERE}/${f}`).href);
  topics.push({ file: f, name: mod.topic, questions: mod.default.map((q, i) => ({ ...q, topic: mod.topic, src: `${f}#${i + 1}` })) });
}

// --- validate ------------------------------------------------------------------
const errors = [];
const near = (a, b, tol) => Math.abs(a - b) <= tol + 1e-9 * Math.max(1, Math.abs(b));
for (const t of topics) {
  if (!t.name) errors.push(`${t.file}: no topic name`);
  for (const q of t.questions) {
    const at = q.src;
    if (!["A", "B", "AB"].includes(q.lv)) errors.push(`${at}: level must be A, B or AB`);
    if (!q.text?.trim()) errors.push(`${at}: no text`);
    if (!q.parts.length) errors.push(`${at}: no parts`);
    if (q.parts.length > 8) errors.push(`${at}: more than 8 parts`);
    q.parts.forEach((p, i) => {
      const where = `${at}${"abcdefgh"[i]}`;
      if (!p.solution?.trim() && !(i > 0 && q.parts[0].solution)) errors.push(`${where}: no worked solution`);
      if (p.type === "number") {
        const k = parseNumber(p.key.value);
        if (k == null) errors.push(`${where}: key ${p.key.value} is not a number the app reads`);
        const tol = p.key.tolerance ? parseNumber(p.key.tolerance) : 0;
        for (const w of p.wrong ?? []) {
          const v = parseNumber(w);
          if (v == null) errors.push(`${where}: wrong answer ${w} unreadable`);
          else if (k != null && near(v, k, tol)) errors.push(`${where}: wrong answer ${w} would count as right`);
        }
      } else if (p.type === "text") {
        if (!p.key.accepted?.length) errors.push(`${where}: no accepted answers`);
        for (const w of p.wrong ?? []) if (p.key.accepted.some((a) => a.toLowerCase() === String(w).toLowerCase())) errors.push(`${where}: wrong answer ${w} is accepted`);
      } else if (p.type === "choice") {
        if (p.choices.length < 2) errors.push(`${where}: fewer than 2 choices`);
        if (new Set(p.choices).size !== p.choices.length) errors.push(`${where}: two choices are the same`);
        if (!p.correct.length || p.correct.some((c) => !(c >= 0 && c < p.choices.length))) errors.push(`${where}: bad correct ${p.correct}`);
        if (p.correct.length === p.choices.length) errors.push(`${where}: every choice is correct`);
      } else errors.push(`${where}: unknown type ${p.type}`);
    });
  }
}

// --- the lists: topics mixed, round robin -----------------------------------------
function listFor(lv) {
  const queues = topics.map((t) => t.questions.filter((q) => q.lv.includes(lv)));
  const out = [];
  for (let i = 0; queues.some((qq) => i < qq.length); i++) for (const qq of queues) if (i < qq.length) out.push(qq[i]);
  return out;
}
for (const L of LISTS) {
  L.questions = listFor(L.lv);
  if (L.questions.length > MAX_QUESTIONS) errors.push(`${L.cls}: ${L.questions.length} questions, more than ${MAX_QUESTIONS}`);
  const seen = new Map();
  for (const q of L.questions) {
    const k = (q.text + "|" + q.parts.map((p) => p.prompt).join("|")).replace(/\s+/g, " ");
    if (seen.has(k)) errors.push(`${q.src}: same question as ${seen.get(k)}`);
    seen.set(k, q.src);
  }
}

if (errors.length) {
  process.stderr.write(errors.join("\n") + `\n${errors.length} problem(s)\n`);
  process.exit(1);
}

const stats = () =>
  LISTS.map((L) => {
    const parts = L.questions.reduce((n, q) => n + q.parts.length, 0);
    const points = L.questions.reduce((n, q) => n + q.parts.reduce((m, p) => m + (p.points ?? 1), 0), 0);
    const kinds = {};
    for (const q of L.questions) for (const p of q.parts) kinds[p.type] = (kinds[p.type] ?? 0) + 1;
    const per = topics.map((t) => `${t.name}: ${L.questions.filter((q) => q.topic === t.name).length}`).join(", ");
    return `${L.cls} "${L.title}": ${L.questions.length} questions, ${parts} parts, ${points} points; ${JSON.stringify(kinds)}\n   ${per}`;
  }).join("\n");

if (process.argv.includes("--check")) {
  console.log(stats());
  process.exit(0);
}

/** A part as save_set() takes it. */
function partPayload(p) {
  const base = { prompt: p.prompt, answer_type: p.type, points: p.points ?? 1, solution: p.solution ?? "" };
  if (p.type === "choice")
    return { ...base, choices: p.choices.map((text, i) => ({ id: `c${i + 1}`, text })), key: { correct: p.correct.map((i) => `c${i + 1}`) } };
  return { ...base, choices: [], key: p.key };
}
const payload = (L) => ({
  tenant_id: TENANT, title: L.title, subject: "Mathe", folder: "Halbjahresarbeit", description: L.note,
  tags: ["Halbjahresarbeit", "Wiederholung", "Klasse 9"],
  questions: L.questions.map((q) => ({ text: q.text, topic: q.topic, parts: q.parts.map(partPayload) })),
});

if (process.argv.includes("--json")) {
  console.log(JSON.stringify(LISTS.map(payload), null, 1));
  process.exit(0);
}

// --- made-up progress ----------------------------------------------------------------
function mulberry32(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20261213);
const chance = (p) => rnd() < p;
const pick = (a) => a[Math.floor(rnd() * a.length)];
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

/** A wrong number a student might type for key k. */
function wrongNumber(p) {
  if (p.wrong?.length && chance(0.75)) return pick(p.wrong);
  const k = parseNumber(p.key.value);
  const tol = p.key.tolerance ? parseNumber(p.key.tolerance) : 0;
  const tries = [-k, k * 2, k / 2, k + 1, k - 1, k * 10, Math.round(k) + 2].filter((v) => Number.isFinite(v) && !near(v, k, tol));
  return String(Math.round(pick(tries) * 100) / 100).replace(".", ",");
}
function answer(p, ability) {
  const right = chance(clamp(ability - ((p.points ?? 1) - 1) * 0.1 + (rnd() - 0.5) * 0.2, 0.05, 0.97));
  if (p.type === "choice") {
    if (right) return { choices: p.correct.map((i) => `c${i + 1}`) };
    const n = p.choices.length;
    let got;
    do {
      got = [...Array(n).keys()].filter(() => chance(0.35));
      if (!got.length) got = [Math.floor(rnd() * n)];
    } while (got.length === p.correct.length && got.every((i) => p.correct.includes(i)));
    return { choices: got.map((i) => `c${i + 1}`) };
  }
  if (p.type === "number") return { value: right ? p.key.value.replace(".", ",") : wrongNumber(p) };
  return { value: right ? p.key.accepted[0] : p.wrong?.length ? pick(p.wrong) : "?" };
}

// Seat 1 is the class's persona (Mia Becker in 9A, Jonas Wolf in 9B), as in
// school1.mjs; seats are the students in user-id order.
const SEATS = 15;
const DAY = 86400000;
const now = Date.now();
const startsAt = new Date(now - 4 * DAY);
startsAt.setUTCHours(13, 0, 0, 0); // 14:00 in Berlin (winter)
const dueAt = new Date(now + 42 * DAY);
dueAt.setUTCHours(6, 30, 0, 0); // 07:30 in Berlin
const iso = (d) => d.toISOString();

function progress(L) {
  const rows = [];
  for (let seat = 1; seat <= SEATS; seat++) {
    // how far each student got in four days, and how well they do
    const persona = seat === 1;
    const ability = persona ? (L.lv === "A" ? 0.9 : 0.68) : clamp((L.lv === "A" ? 0.55 : 0.4) + rnd() * 0.4, 0.3, 0.92);
    const share = persona ? (L.lv === "A" ? 0.42 : 0.22) : chance(0.25) ? 0 : rnd() * 0.25;
    const done = Math.round(L.questions.length * share);
    let t = startsAt.getTime() + (1 + rnd() * 20) * 3600000;
    for (let qi = 0; qi < done; qi++) {
      const q = L.questions[qi];
      q.parts.forEach((p, pi) => {
        if (qi === done - 1 && pi > 0 && chance(0.5)) return; // stopped in the middle of the last one
        t += (40 + rnd() * 200) * 1000;
        if (t > now - 600000) return;
        rows.push({ s: seat, l: `${qi + 1}${"abcdefgh"[pi]}`, r: answer(p, ability), at: new Date(t).toISOString() });
      });
      // a break now and then: another day, another sitting
      if (chance(0.08)) t += (6 + rnd() * 18) * 3600000;
    }
  }
  return rows;
}

// --- SQL -------------------------------------------------------------------------------
// "$" goes in as $ (jsonb decodes it), so maths like $j$ cannot end the quote.
const json = (v) => `$j$${JSON.stringify(v).replaceAll("$", "\\u0024")}$j$::jsonb`;
const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;
const out = [];
const sql = (s) => out.push(s);

sql(`-- School 1: grade-9 maths exam preparation, generated by supabase/seed/exam9/build.mjs
\\set ON_ERROR_STOP on
begin;
set local client_min_messages = warning;
\\o /dev/null
select set_config('request.jwt.claims', '{"sub":"${WEBER}","role":"authenticated"}', true);

-- earlier copies: hand-outs (with their answers), questions, lists
create temp table old_sets on commit drop as
    select id from public.question_set
    where tenant_id = ${TENANT} and owner_id = '${WEBER}' and title in (${LISTS.map((L) => lit(L.title)).join(", ")});
delete from public.task where set_id in (select id from old_sets);
delete from public.question where id in (select question_id from public.question_set_item where set_id in (select id from old_sets));
delete from public.question_set where id in (select id from old_sets);
`);

const counts = [];
for (const L of LISTS) {
  const group = `(select id from public.learning_group where tenant_id = ${TENANT} and name = '${L.cls}' and period = '${PERIOD}' and archived_at is null)`;
  const rows = progress(L);
  counts.push(`${L.cls}: ${rows.length} made-up answers`);
  sql(`-- ${L.cls}: ${L.title}
do $do$
declare
    sid bigint;
    tid bigint;
begin
    if ${group} is null then
        raise exception 'class ${L.cls} (${PERIOD}) not found: load School 1 first (npm run demo:school1)';
    end if;
    sid := public.save_set(${json(payload(L))});
    update public.question_set set created_at = '${iso(new Date(startsAt.getTime() - DAY))}', updated_at = '${iso(new Date(startsAt.getTime() - DAY))}' where id = sid;
    tid := public.create_task(sid, ${group}, 'extra', null, '${iso(startsAt)}', '${iso(dueAt)}');
    update public.task set created_at = '${iso(new Date(startsAt.getTime() - 300000))}' where id = tid;
    insert into public.task_answer (task_id, part_id, user_id, response, created_at)
    select k.task_id, k.part_id, st.user_id, a.r, a.at::timestamptz
    from jsonb_to_recordset(${json(rows)}) as a(s int, l text, r jsonb, at text)
    join (select gm.user_id, row_number() over (order by gm.user_id) as seat
          from public.group_member gm where gm.group_id = ${group} and gm.role = 'student') st on st.seat = a.s
    join public.task_key k on k.task_id = tid and k.label = a.l;
end
$do$;
`);
}

sql(`\\o
select string_agg(t.title || ' -> ' || g.name || ': ' || (select count(*) from public.task_key k where k.task_id = t.id) || ' parts, '
       || (select count(*) from public.task_answer a where a.task_id = t.id) || ' answers', E'\\n' order by g.name) as loaded
from public.task t join public.learning_group g on g.id = t.group_id
where t.title in (${LISTS.map((L) => lit(L.title)).join(", ")});
commit;`);

process.stdout.write(out.join("\n") + "\n");
process.stderr.write(stats() + "\n" + counts.join(", ") + "\n");
