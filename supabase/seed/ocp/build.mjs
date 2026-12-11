#!/usr/bin/env node
// OCP Java question bank — assembler/build script (kept SEPARATE from the raw
// question data). It stacks every raw file in this folder, groups the questions
// by chapter, and emits importable SQL that publishes ONE public set per
// chapter (11 sets), posted by "ocp-sensei", through the app's own save_set().
//
// Raw data lives in questions-*.json next to this file (200 questions each).
// Drop in more questions-*.json any time and re-run — they are stacked
// automatically. The build is ADDITIVE and IDEMPOTENT: it re-creates only the
// ocp-sensei account and its sets, and touches nothing else.
//
//   node supabase/seed/ocp/build.mjs --check              # validate + stats, no SQL
//   node supabase/seed/ocp/build.mjs > ocp.sql            # emit importable SQL
//   node supabase/seed/ocp/build.mjs | ssh dev1-u26 'docker exec -i supabase-db psql -U postgres -d postgres'
//
// Raw question schema (one object), deliberately compact:
//   { "ch": 6,              // chapter 1-11 (drives the category + which set)
//     "t": "s",             // "s" single-answer, "m" multiple-answer
//     "q": "stem text; code as in the app (docs/CARDS.md):
//            `inline` or a fenced block on lines of its own,
//            \"```java lines\\nint x = 1;\\n```\" (\\n in JSON)",
//     "o": ["option A", "option B", ...],   // 2-6 options
//     "a": [0],             // index/indices into o that are correct
//     "e": "explanation shown after answering" }
// The category ("Ch.6 Working with Streams and Lambda Expressions") is derived
// from `ch` and appended to the solution, so it shows in the details on reveal.

import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
// the app's own splitter, so the seed and the app agree on what is code
import { withoutCode } from "../../../frontend/src/richSplit.ts";

const HERE = dirname(fileURLToPath(import.meta.url));

// Chapter 1-11 from the book's "Contents at a Glance".
const CHAPTERS = {
  1: { title: "Handling Date, Time, Text, Numeric and Boolean Values", slug: "basics" },
  2: { title: "Controlling Program Flow", slug: "flow" },
  3: { title: "Utilizing Java Object-Oriented Approach", slug: "oop" },
  4: { title: "Handling Exceptions", slug: "exceptions" },
  5: { title: "Working with Arrays and Collections", slug: "collections" },
  6: { title: "Working with Streams and Lambda Expressions", slug: "streams" },
  7: { title: "Packaging and Deploying Java Code and the Java Platform Module System", slug: "modules" },
  8: { title: "Managing Concurrent Code Execution", slug: "concurrency" },
  9: { title: "Using Java I/O API", slug: "io" },
  10: { title: "Accessing Databases Using JDBC", slug: "jdbc" },
  11: { title: "Implementing Localization", slug: "localization" },
};

// --- load + stack every raw file --------------------------------------------
const files = readdirSync(HERE)
  .filter((f) => /^questions-.*\.json$/.test(f))
  .sort();
if (files.length === 0) {
  process.stderr.write("No questions-*.json files found in " + HERE + "\n");
  process.exit(1);
}

const all = [];
const perFile = {};
for (const f of files) {
  let arr;
  try {
    arr = JSON.parse(readFileSync(join(HERE, f), "utf8"));
  } catch (e) {
    throw new Error(`${f}: invalid JSON — ${e.message}`);
  }
  if (!Array.isArray(arr)) throw new Error(`${f}: top level must be an array`);
  perFile[f] = arr.length;
  arr.forEach((qq, i) => all.push({ ...qq, _src: `${f}#${i + 1}` }));
}

// --- validate ----------------------------------------------------------------
const errors = [];
const seen = new Map(); // normalized stem -> first source, to flag duplicates
const norm = (s) => String(s).replace(/\s+/g, " ").trim().toLowerCase();
for (const q of all) {
  const where = q._src;
  if (!CHAPTERS[q.ch]) errors.push(`${where}: bad chapter ${JSON.stringify(q.ch)}`);
  if (q.t !== "s" && q.t !== "m") errors.push(`${where}: t must be "s" or "m"`);
  if (typeof q.q !== "string" || !q.q.trim()) errors.push(`${where}: empty stem`);
  if (!Array.isArray(q.o) || q.o.length < 2) errors.push(`${where}: need >= 2 options`);
  if (!Array.isArray(q.a) || q.a.length < 1) errors.push(`${where}: need >= 1 answer`);
  if (Array.isArray(q.o) && Array.isArray(q.a)) {
    for (const idx of q.a)
      if (!Number.isInteger(idx) || idx < 0 || idx >= q.o.length)
        errors.push(`${where}: answer index ${idx} out of range`);
    if (new Set(q.a).size !== q.a.length) errors.push(`${where}: duplicate answer index`);
    if (q.t === "s" && q.a.length !== 1) errors.push(`${where}: single-answer needs exactly 1 answer`);
    // "m" (select all that apply) may legitimately have exactly one correct answer.
    if (q.a.length === q.o.length) errors.push(`${where}: all options marked correct`);
  }
  if (typeof q.e !== "string" || !q.e.trim()) errors.push(`${where}: empty explanation`);
  // every text: a code fence must be closed, and $j$ would end the SQL quote
  const texts = [["stem", q.q], ["explanation", q.e], ...(Array.isArray(q.o) ? q.o.map((o, i) => [`option ${i + 1}`, o]) : [])];
  for (const [what, t] of texts) {
    if (typeof t !== "string") continue;
    if (/(^|\n)[ \t]{0,3}```/.test(withoutCode(t)))
      errors.push(`${where}: ${what} has a \`\`\` code block that is never closed (end it with a line of only \`\`\`)`);
    if (t.includes("$j$")) errors.push(`${where}: ${what} contains $j$, which the SQL quoting cannot hold`);
  }
  if (q.q) {
    const key = norm(q.q);
    if (seen.has(key)) errors.push(`${where}: duplicate stem of ${seen.get(key)}`);
    else seen.set(key, where);
  }
}
if (errors.length) {
  process.stderr.write(`VALIDATION FAILED (${errors.length}):\n` + errors.slice(0, 60).join("\n") + "\n");
  if (errors.length > 60) process.stderr.write(`... and ${errors.length - 60} more\n`);
  process.exit(1);
}

// --- stats -------------------------------------------------------------------
const byCh = {};
for (const q of all) (byCh[q.ch] ??= []).push(q);
const stats =
  `OCP bank: ${all.length} questions from ${files.length} file(s): ` +
  Object.entries(perFile).map(([f, n]) => `${f}=${n}`).join(", ") + "\n" +
  Object.keys(CHAPTERS).map((c) => `  Ch${c} ${CHAPTERS[c].slug}: ${(byCh[c] || []).length}`).join("\n") + "\n";

if (process.argv.includes("--check")) {
  process.stdout.write(stats);
  process.exit(0);
}

// --- SQL emission ------------------------------------------------------------
const POSTER = "ocp-sensei";
const UID = "0CB5E1EE-0000-0000-0000-000000000001".toLowerCase();
const EMAIL = "ocp-sensei@public.demo";
const PASSWORD = "demo1234";
const TENANT = 1;

const lit = (s) => (s == null ? "null" : `'${String(s).replace(/'/g, "''")}'`);
const json = (v) => `$j$${JSON.stringify(v)}$j$::jsonb`;
const out = [];
const sql = (s) => out.push(s);
const asUser = (uid) =>
  sql(`select set_config('request.jwt.claims', '{"sub":"${uid}","role":"authenticated"}', true) \\g /dev/null`);

function toPart(q) {
  const cat = `Ch.${q.ch} ${CHAPTERS[q.ch].title}`;
  return {
    // the hint, unless the stem already says it ("(Select all that apply.)")
    prompt: q.t === "m" && !/select all|choose all|all that apply/i.test(q.q) ? "Select all that apply." : "",
    answer_type: "choice",
    points: q.t === "m" ? 2 : 1,
    solution: `${q.e}\n\nCategory: ${cat}`,
    choices: q.o.map((text, i) => ({ id: `c${i + 1}`, text })),
    key: { correct: q.a.map((i) => `c${i + 1}`) },
  };
}

sql(`-- OCP Java question bank by ${POSTER}, generated by supabase/seed/ocp/build.mjs.
-- One public set per chapter. Additive and idempotent.
\\set ON_ERROR_STOP on
begin;
set local client_min_messages = warning;
\\o /dev/null

insert into public.tenant (id, kind, name, slug) overriding system value
    values (${TENANT}, 'public', 'Public Network', 'public')
    on conflict (id) do nothing;
insert into public.tenant_config (tenant_id, plan, flags) values
    (${TENANT}, 'free', '{"ads": true, "advanced": false, "authoring": true, "provider_analytics": true, "monitoring_dashboard": false}')
    on conflict (tenant_id) do nothing;

-- Re-create the ocp-sensei author (cascade removes its old sets/questions).
delete from auth.users where id = ${lit(UID)};
insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at,
    raw_app_meta_data, raw_user_meta_data, is_anonymous,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token
) values (
    '00000000-0000-0000-0000-000000000000', ${lit(UID)}, 'authenticated', 'authenticated', ${lit(EMAIL)},
    extensions.crypt('${PASSWORD}', extensions.gen_salt('bf', 6)), now(), now(), now(),
    jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email')),
    '{}'::jsonb, false, '', '', '', '', '', '', '', ''
);
insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
values (${lit(UID)}, ${lit(UID)}, jsonb_build_object('sub', ${lit(UID)}, 'email', ${lit(EMAIL)}, 'email_verified', true), 'email', now(), now());
insert into public.membership (user_id, tenant_id, role, display_name)
    values (${lit(UID)}, ${TENANT}, 'author', ${lit(POSTER)});
`);

asUser(UID);
for (const ch of Object.keys(CHAPTERS).map(Number).sort((a, b) => a - b)) {
  const qs = byCh[ch] || [];
  if (qs.length === 0) continue;
  const c = CHAPTERS[ch];
  const payload = {
    tenant_id: TENANT,
    title: `ocp-ch${String(ch).padStart(2, "0")}-${c.slug}`,
    subject: "OCP Java",
    folder: c.title,
    description: `OCP-level questions on ${c.title} (Chapter ${ch}). ${qs.length} questions, single and multiple choice.`,
    tags: ["OCP", "Java", c.slug],
    questions: qs.map((q) => ({ text: q.q, topic: `Ch.${ch} ${c.title}`, parts: [toPart(q)] })),
  };
  sql(`-- Chapter ${ch}: ${c.title} (${qs.length} questions)`);
  sql(`select public.save_set(${json(payload)}) as set_id \\gset`);
  sql(`update public.question_set set visibility = 'public', published_at = now() where id = :set_id;`);
}

sql(`
\\o
select 'OCP bank: ' || count(*) || ' sets, ' ||
       (select count(*) from public.question q join public.membership m on m.user_id=q.owner_id where m.display_name=${lit(POSTER)}) ||
       ' questions as ${POSTER}' as loaded
from public.question_set s join public.membership m on m.user_id=s.owner_id where m.display_name=${lit(POSTER)};
commit;`);

process.stdout.write(out.join("\n") + "\n");
process.stderr.write(stats);
