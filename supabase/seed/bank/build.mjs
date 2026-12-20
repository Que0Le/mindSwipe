#!/usr/bin/env node
// mindSwipe question bank — assembler/build script, kept SEPARATE from the raw
// question data (which lives in <subject>/<grade>/*.json next to this file).
//
// It walks the whole tree, validates every question (licence, difficulty,
// attribution, answer keys), groups by (subject, grade, topic), and emits
// importable SQL that publishes ONE public set per group through the app's own
// save_set(). ADDITIVE and IDEMPOTENT: it re-creates only its own author
// accounts and their sets, and touches nothing else.
//
//   node supabase/seed/bank/build.mjs --check     # validate + stats, no SQL
//   node supabase/seed/bank/build.mjs > bank.sql  # emit importable SQL
//   node supabase/seed/bank/build.mjs | ssh dev1-u26 'docker exec -i supabase-db psql -U postgres -d postgres'
//
// See README.md for the raw schema and the licensing rules.

import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, relative, sep } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));

// Subjects the bank knows: folder slug -> display name + author identity. One
// public author per subject, so a subject's sets cluster under one poster.
const SUBJECTS = {
  mathe: {
    name: "Mathematik",
    poster: "serlo-mathe",
    uid: "5E210000-0000-0000-0000-000000000001".toLowerCase(),
    email: "serlo-mathe@public.demo",
  },
};

// Licences that permit commercial reuse. Everything else is rejected.
const LICENSES = {
  "original": { credit: false, share_alike: false },
  "CC0": { credit: false, share_alike: false },
  "Public-Domain": { credit: false, share_alike: false },
  "CC-BY-4.0": { credit: true, share_alike: false },
  "CC-BY-3.0": { credit: true, share_alike: false },
  "CC-BY-SA-4.0": { credit: true, share_alike: true },
  "CC-BY-SA-3.0": { credit: true, share_alike: true },
};
const LICENSE_LINK = {
  "CC-BY-4.0": "https://creativecommons.org/licenses/by/4.0/",
  "CC-BY-3.0": "https://creativecommons.org/licenses/by/3.0/",
  "CC-BY-SA-4.0": "https://creativecommons.org/licenses/by-sa/4.0/",
  "CC-BY-SA-3.0": "https://creativecommons.org/licenses/by-sa/3.0/",
  "CC0": "https://creativecommons.org/publicdomain/zero/1.0/",
};
const DIFFS = { leicht: 1, mittel: 2, schwer: 3 };
const TENANT = 1;

// --- load + stack every raw file (bank/<subject>/<grade>/*.json) -------------
function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (/\.json$/.test(name)) out.push(p);
  }
  return out;
}

const files = walk(HERE).sort();
if (files.length === 0) {
  process.stderr.write("No *.json question files under " + HERE + "\n");
  process.exit(1);
}

const all = [];
const perFile = {};
for (const f of files) {
  const rel = relative(HERE, f);
  const segs = rel.split(sep);
  if (segs.length < 3) {
    process.stderr.write(`${rel}: expected <subject>/<grade>/<file>.json\n`);
    process.exit(1);
  }
  const [subject, grade] = segs;
  if (!SUBJECTS[subject]) {
    process.stderr.write(`${rel}: unknown subject "${subject}" (add it to SUBJECTS)\n`);
    process.exit(1);
  }
  let arr;
  try {
    arr = JSON.parse(readFileSync(f, "utf8"));
  } catch (e) {
    throw new Error(`${rel}: invalid JSON — ${e.message}`);
  }
  if (!Array.isArray(arr)) throw new Error(`${rel}: top level must be an array`);
  perFile[rel] = arr.length;
  arr.forEach((q, i) => all.push({ ...q, _subject: subject, _grade: grade, _src: `${rel}#${i + 1}` }));
}

// --- validate ----------------------------------------------------------------
const errors = [];
const seen = new Map(); // normalised ctx+stem -> first source, to flag duplicates
const norm = (s) => String(s || "").replace(/\s+/g, " ").trim().toLowerCase();
// Accept decimals (dot or comma) and simple fractions a/b, as the DB's
// parse_number does (migration 0026 compares "7/8" and "0,875" as equal).
const isNum = (v) => {
  if (v == null) return false;
  const s = String(v).trim().replace(",", ".");
  if (s === "") return false;
  const frac = s.match(/^(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)$/);
  if (frac) return Number(frac[2]) !== 0 && !Number.isNaN(Number(frac[1])) && !Number.isNaN(Number(frac[2]));
  return !Number.isNaN(Number(s));
};

for (const q of all) {
  const where = q._src;
  if (typeof q.topic !== "string" || !q.topic.trim()) errors.push(`${where}: missing topic`);
  if (!DIFFS[q.diff]) errors.push(`${where}: diff must be leicht/mittel/schwer (got ${JSON.stringify(q.diff)})`);
  const lic = LICENSES[q.license];
  if (!lic) {
    errors.push(`${where}: license ${JSON.stringify(q.license)} not allowed for commercial reuse`);
  } else if (lic.credit) {
    if (!q.src || !String(q.src).trim()) errors.push(`${where}: ${q.license} needs a "src"`);
    if (!q.url || !/^https?:\/\//.test(String(q.url))) errors.push(`${where}: ${q.license} needs a source "url"`);
    if (!q.mod || !String(q.mod).trim()) errors.push(`${where}: adapted ${q.license} needs a "mod" change note`);
  }
  if (!Array.isArray(q.parts) || q.parts.length < 1) {
    errors.push(`${where}: need >= 1 part`);
    continue;
  }
  q.parts.forEach((p, pi) => {
    const w = `${where} part ${pi + 1}`;
    if (typeof p.q !== "string" || !p.q.trim()) errors.push(`${w}: empty stem`);
    if (typeof p.e !== "string" || !p.e.trim()) errors.push(`${w}: empty explanation`);
    if (p.t === "s" || p.t === "m") {
      if (!Array.isArray(p.o) || p.o.length < 2) errors.push(`${w}: need >= 2 options`);
      if (!Array.isArray(p.a) || p.a.length < 1) errors.push(`${w}: need >= 1 answer`);
      if (Array.isArray(p.o) && Array.isArray(p.a)) {
        for (const idx of p.a)
          if (!Number.isInteger(idx) || idx < 0 || idx >= p.o.length)
            errors.push(`${w}: answer index ${idx} out of range`);
        if (new Set(p.a).size !== p.a.length) errors.push(`${w}: duplicate answer index`);
        if (p.t === "s" && p.a.length !== 1) errors.push(`${w}: single choice needs exactly 1 answer`);
        if (p.a.length === p.o.length) errors.push(`${w}: all options marked correct`);
      }
    } else if (p.t === "fill") {
      if (!Array.isArray(p.accept) || p.accept.filter((x) => String(x).trim()).length < 1)
        errors.push(`${w}: fill needs a non-empty "accept"`);
    } else if (p.t === "num") {
      if (!isNum(p.val)) errors.push(`${w}: num needs a parseable "val"`);
      if (p.tol != null && !isNum(p.tol)) errors.push(`${w}: num "tol" must be a number`);
    } else {
      errors.push(`${w}: unknown part type ${JSON.stringify(p.t)}`);
    }
  });
  const key = norm(q.ctx) + "||" + q.parts.map((p) => norm(p.q)).join("|");
  if (seen.has(key)) errors.push(`${where}: duplicate of ${seen.get(key)}`);
  else seen.set(key, where);
}

if (errors.length) {
  process.stderr.write(`VALIDATION FAILED (${errors.length}):\n` + errors.slice(0, 80).join("\n") + "\n");
  if (errors.length > 80) process.stderr.write(`... and ${errors.length - 80} more\n`);
  process.exit(1);
}

// --- group by subject / grade / topic ----------------------------------------
const groups = new Map(); // "subject|grade|topic" -> questions
for (const q of all) {
  const k = `${q._subject}|${q._grade}|${q.topic}`;
  if (!groups.has(k)) groups.set(k, []);
  groups.get(k).push(q);
}

// --- stats -------------------------------------------------------------------
const partCount = (q) => q.parts.length;
const nParts = all.reduce((n, q) => n + partCount(q), 0);
const stats =
  `Bank: ${all.length} questions / ${nParts} parts from ${files.length} file(s), ` +
  `${groups.size} set(s).\n` +
  [...groups.entries()]
    .map(([k, qs]) => `  ${k.replace(/\|/g, " / ")}: ${qs.length} q / ${qs.reduce((n, q) => n + partCount(q), 0)} parts`)
    .join("\n") + "\n";

if (process.argv.includes("--check")) {
  process.stdout.write(stats);
  process.exit(0);
}

// --- SQL emission ------------------------------------------------------------
const lit = (s) => (s == null ? "null" : `'${String(s).replace(/'/g, "''")}'`);
// Emit JSON as pure ASCII (non-ASCII -> \uXXXX, which jsonb decodes back to real
// Unicode). This keeps umlauts and symbols intact through any pipe/console
// encoding — Windows PowerShell otherwise mangles multibyte UTF-8 to "?".
const asciiJson = (v) =>
  JSON.stringify(v).replace(/[\u0080-￿]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
// "$" goes in as $ too, so maths like $j$ cannot end the quote.
const json = (v) => `$j$${asciiJson(v).replaceAll("$", "\\u0024")}$j$::jsonb`;
const out = [];
const sql = (s) => out.push(s);
const asUser = (uid) =>
  sql(`select set_config('request.jwt.claims', '{"sub":"${uid}","role":"authenticated"}', true) \\g /dev/null`);

// Attribution + metadata footer appended to every part's solution.
function footer(q) {
  const lines = [];
  const lic = LICENSES[q.license];
  if (lic.credit) {
    const link = LICENSE_LINK[q.license] || "";
    lines.push(`Quelle: ${q.src} (${q.url}) · Lizenz: ${q.license}${link ? " " + link : ""}`);
    if (q.mod) lines.push(`Bearbeitet: ${q.mod}`);
  }
  lines.push(`Niveau: ${q.diff} · ${q.topic}${q.framework ? " · " + q.framework : ""}`);
  return lines.join("\n");
}

function toPart(q, p, label, onlyPart) {
  const foot = footer(q);
  const solution = `${p.e}\n\n${foot}`;
  if (p.t === "s" || p.t === "m") {
    const hint =
      p.t === "m" && !/alle|wähle|mehrere|zutreffend|all that apply/i.test(p.q)
        ? "Wähle alle zutreffenden aus."
        : "";
    return {
      prompt: onlyPart && !q.ctx ? hint : [p.q, hint].filter(Boolean).join(" "),
      answer_type: "choice",
      points: p.t === "m" ? 2 : 1,
      solution,
      choices: p.o.map((text, i) => ({ id: `c${i + 1}`, text })),
      key: { correct: p.a.map((i) => `c${i + 1}`) },
    };
  }
  if (p.t === "fill") {
    return {
      prompt: onlyPart && !q.ctx ? "" : p.q,
      answer_type: "text",
      points: 1,
      solution,
      choices: [],
      key: { accepted: p.accept, match_case: !!p.mc },
    };
  }
  // num
  const key = { value: String(p.val) };
  if (p.tol != null) key.tolerance = String(p.tol);
  return {
    prompt: onlyPart && !q.ctx ? "" : p.q,
    answer_type: "number",
    points: 1,
    solution,
    choices: [],
    key,
  };
}

function toQuestion(q) {
  const only = q.parts.length === 1;
  // With context: context is the question text, each part keeps its own stem.
  // Single part, no context: OCP style — stem is the question text.
  const text = q.ctx ? q.ctx : only ? q.parts[0].q : "";
  return {
    text,
    topic: q.topic,
    parts: q.parts.map((p, i) => toPart(q, p, String.fromCharCode(97 + i), only)),
  };
}

sql(`-- mindSwipe question bank, generated by supabase/seed/bank/build.mjs.
-- One public set per (subject, grade, topic). Additive and idempotent.
\\set ON_ERROR_STOP on
begin;
set local client_min_messages = warning;
\\o /dev/null

insert into public.tenant (id, kind, name, slug) overriding system value
    values (${TENANT}, 'public', 'Public Network', 'public')
    on conflict (id) do nothing;
insert into public.tenant_config (tenant_id, plan, flags) values
    (${TENANT}, 'free', '{"ads": true, "advanced": false, "authoring": true, "provider_analytics": true, "monitoring_dashboard": false}')
    on conflict (tenant_id) do nothing;`);

// One author per subject that actually has questions.
const usedSubjects = [...new Set(all.map((q) => q._subject))];
for (const subj of usedSubjects) {
  const s = SUBJECTS[subj];
  sql(`
-- Re-create the ${s.poster} author (cascade removes its old sets/questions).
delete from auth.users where id = ${lit(s.uid)};
insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at,
    raw_app_meta_data, raw_user_meta_data, is_anonymous,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token
) values (
    '00000000-0000-0000-0000-000000000000', ${lit(s.uid)}, 'authenticated', 'authenticated', ${lit(s.email)},
    extensions.crypt('demo1234', extensions.gen_salt('bf', 6)), now(), now(), now(),
    jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email')),
    '{}'::jsonb, false, '', '', '', '', '', '', '', ''
);
insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
values (${lit(s.uid)}, ${lit(s.uid)}, jsonb_build_object('sub', ${lit(s.uid)}, 'email', ${lit(s.email)}, 'email_verified', true), 'email', now(), now());
insert into public.membership (user_id, tenant_id, role, display_name)
    values (${lit(s.uid)}, ${TENANT}, 'author', ${lit(s.poster)});`);
}

for (const [k, qs] of groups) {
  const [subj, grade, topic] = k.split("|");
  const s = SUBJECTS[subj];
  asUser(s.uid);
  const diffs = [...new Set(qs.map((q) => q.diff))];
  const shareAlike = qs.some((q) => LICENSES[q.license].share_alike);
  const licenses = [...new Set(qs.map((q) => q.license))];
  const tags = [s.name, `Klasse ${grade}`, topic, ...diffs.map((d) => `diff:${d}`)];
  if (shareAlike) tags.push("CC-BY-SA");
  const slug = topic.toLowerCase().replace(/[^a-z0-9äöüß]+/gi, "-").replace(/^-|-$/g, "");
  const descLic = shareAlike
    ? ` Enthält CC-BY-SA-4.0-Material (ShareAlike), Quellen in den Lösungen.`
    : licenses.some((l) => LICENSES[l].credit)
      ? ` Quellen in den Lösungen.`
      : "";
  const payload = {
    tenant_id: TENANT,
    title: `${subj}-${grade}-${slug}`,
    subject: s.name,
    folder: topic,
    description: `${s.name}, Klasse ${grade}: ${topic}. ${qs.length} Fragen (${qs.reduce((n, q) => n + q.parts.length, 0)} Teile).${descLic}`,
    tags,
    questions: qs.map(toQuestion),
  };
  sql(`-- ${s.name} / Klasse ${grade} / ${topic} (${qs.length} questions)`);
  sql(`select public.save_set(${json(payload)}) as set_id \\gset`);
  sql(`update public.question_set set visibility = 'public', published_at = now() where id = :set_id;`);
}

sql(`
\\o
select 'Bank: ' || count(*) || ' public sets loaded' as loaded
from public.question_set s join public.membership m on m.user_id = s.owner_id
where m.display_name in (${usedSubjects.map((x) => lit(SUBJECTS[x].poster)).join(", ")});
commit;`);

process.stdout.write(out.join("\n") + "\n");
process.stderr.write(stats);
