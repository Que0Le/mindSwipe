#!/usr/bin/env node
// Public set "tech-bro-#1": ~50 tricky questions for people with a tech
// background, heavy on traps — the tempting-but-wrong answer is the point.
// Posted by a public creator whose display name is "tech-bro".
//
//   node supabase/seed/tech-bro-1.mjs > tech-bro-1.sql
//
// prints SQL that is ADDITIVE and IDEMPOTENT: it does NOT touch School 1 or any
// other data. It makes sure the public tenant (1) exists, (re)creates the one
// "tech-bro" account, deletes any earlier tech-bro content, and saves the set
// fresh through the app's own save_set(), signed in as tech-bro. Run it again
// any time to replace the set with this file's version. Load School 1 first if
// you want both (school1.mjs truncates everything; this does not).
//
//   node supabase/seed/tech-bro-1.mjs | ssh dev1-u26 'docker exec -i <db> psql -U postgres -d postgres'
//
// The set lives in the public tenant, its owner is the tech-bro account, and
// it is public: everyone signed in finds it in Explore (migration 0031). Keys carry a forward-compatible `traps` list: [{choice|value,
// note}] — the grader ignores it today, the trap game will read it later.

const TENANT = 1; // Public Network (frontend/src/auth.ts: anonymous visitors live here)
const POSTER = "tech-bro";
const UID = "7EC4B700-0000-0000-0000-000000000001".toLowerCase();
const EMAIL = "tech-bro@public.demo";
const PASSWORD = "demo1234";
const TITLE = "tech-bro-#1";
const TAGS = ["tech", "trivia", "gotchas", "traps"];

// --- content helpers ---------------------------------------------------------
// num/txt/ch build a part; `trap` marks the tempting wrong answer with a note.
// q(text, ...parts) is one question (here always one part).
const num = (prompt, value, o = {}) => ({ type: "number", prompt, value, ...o });
const txt = (prompt, accepted, o = {}) => ({ type: "text", prompt, accepted, ...o });
const ch = (prompt, choices, correct, o = {}) => ({ type: "choice", prompt, choices, correct, ...o });
const q = (text, part) => ({ text, part });
// true/false as a choice question (correct: true or false)
const tf = (text, correct, o = {}) =>
  q(text, ch("", ["true", "false"], [correct ? 0 : 1], o));

// A choice trap is the index (0-based) of the wrong choice that tempts.
const SET = [
  // ---- JavaScript foot-guns ----
  q("In JavaScript, what does `typeof null` return?",
    txt("", ["object"], { trap: { value: "null", note: "A famous bug kept since 1995: null's type tag is 0, the same as objects." },
      solution: "`typeof null === \"object\"`. Only `null === null` tells you it is null." })),
  tf("In JavaScript, `0.1 + 0.2 === 0.3`.", false,
    { trap: { choice: 0, note: "Looks obvious, but binary floating point can't store 0.1 exactly." },
      solution: "0.1 + 0.2 is 0.30000000000000004, so the comparison is false." }),
  q("What is the result of `0.1 + 0.2` in JavaScript?",
    ch("", ["0.3", "0.30000000000000004", "0.300000000000001", "0.0003"], [1],
      { trap: { choice: 0, note: "The display rounds, but the stored double does not equal 0.3." },
        solution: "IEEE-754 double rounding error surfaces exactly here." })),
  q("What is `typeof NaN` in JavaScript?",
    txt("", ["number"], { trap: { value: "NaN", note: "NaN stands for Not-a-Number, yet its type is number." },
      solution: "NaN is a numeric value of type number; and `NaN === NaN` is false." })),
  tf("In JavaScript, `NaN === NaN` evaluates to true.", false,
    { trap: { choice: 0, note: "A value usually equals itself — NaN is the exception." },
      solution: "NaN is the only value not equal to itself. Use Number.isNaN()." }),
  q("In JavaScript, what does the expression `[] + []` produce?",
    txt("", ["", '""', "empty string"], { trap: { value: "0", note: "Arrays coerce to strings here, not numbers." },
      solution: "Both arrays become \"\", so the result is the empty string." })),
  q("In JavaScript, what does `[] + {}` produce (as a string)?",
    txt("", ["[object Object]"], { trap: { value: "0", note: "`+` with an object stringifies it; it does not add." },
      solution: "\"\" + \"[object Object]\" = \"[object Object]\"." })),
  q("In JavaScript, `[1, 2, 10].sort()` returns an array. What is its last element?",
    num("", "2", { trap: { value: "10", note: "Default sort compares strings: \"10\" < \"2\"." },
      solution: "Default sort is lexicographic → [1, 10, 2], so the last element is 2." })),
  q("What does `Math.max()` return when called with no arguments?",
    txt("", ["-Infinity", "-infinity"], { trap: { value: "0", note: "The identity for max is -Infinity, not 0." },
      solution: "With no args, Math.max() returns -Infinity (and Math.min() returns Infinity)." })),
  q("In JavaScript, what does `parseInt(0.0000005)` return?",
    num("", "5", { trap: { value: "0", note: "The number is stringified to \"5e-7\" first, then parsed." },
      solution: "0.0000005 .toString() is \"5e-7\"; parseInt reads up to the 'e' → 5." })),
  q("In JavaScript, how many values are falsy among: `0`, `\"\"`, `\"0\"`, `[]`, `null`, `NaN`?",
    num("", "4", { trap: { value: "5", note: "The string \"0\" and the empty array [] are both truthy." },
      solution: "Falsy: 0, \"\", null, NaN. Truthy: \"0\" and []. So 4." })),

  // ---- Python gotchas ----
  tf("In Python, `bool(\"False\")` is True.", true,
    { trap: { choice: 1, note: "It is a non-empty string, so it's truthy — the text doesn't matter." },
      solution: "Any non-empty string is truthy, including \"False\" and \"0\"." }),
  tf("In Python, `0 == False` evaluates to True.", true,
    { trap: { choice: 1, note: "bool is a subclass of int: False is 0, True is 1." },
      solution: "False == 0 and True == 1, so `0 == False` is True." }),
  q("In CPython, what does `len(range(0, 10, 3))` return?",
    num("", "4", { trap: { value: "3", note: "0, 3, 6, 9 — the stop value 10 is excluded but 9 is included." },
      solution: "range(0,10,3) yields 0,3,6,9 → length 4." })),

  // ---- Powers of two & sizes ----
  q("How many bytes are in one kibibyte (1 KiB)?",
    num("", "1024", { trap: { value: "1000", note: "1000 is a kilobyte (kB); a kibibyte (KiB) is $2^{10}$." },
      solution: "1 KiB = $2^{10} = 1024$ bytes. 1 kB = 1000 bytes." })),
  q("What is the largest value an unsigned 8-bit integer can hold?",
    num("", "255", { trap: { value: "256", note: "256 is the count of values (0–255), not the max." },
      solution: "8 bits represent 0 to $2^8 - 1 = 255$." })),
  q("What is the maximum value of a signed 32-bit integer (two's complement)?",
    num("", "2147483647", { trap: { value: "4294967295", note: "That's the unsigned max; one bit is the sign." },
      solution: "$2^{31} - 1 = 2\\,147\\,483\\,647$" })),
  q("How many bits are in an IPv4 address?",
    num("", "32", { trap: { value: "4", note: "It's 4 octets — but each octet is 8 bits." },
      solution: "$4 \\cdot 8 = 32$ bits." })),
  q("How many bits are in an IPv6 address?",
    num("", "128", { trap: { value: "64", note: "64 bits is a typical subnet prefix, not the whole address." },
      solution: "IPv6 addresses are 128 bits." })),
  q("How many bits are in a nibble?",
    num("", "4", { trap: { value: "8", note: "8 bits is a byte; a nibble is half of that." },
      solution: "A nibble is 4 bits — one hexadecimal digit." })),
  q("How many bytes does an IEEE-754 double-precision float occupy?",
    num("", "8", { trap: { value: "4", note: "4 bytes is single precision (float); double is 8." },
      solution: "A double is 64 bits = 8 bytes." })),

  // ---- Number bases ----
  q("What is the hexadecimal value `0xFF` in decimal?",
    num("", "255", { trap: { value: "16", note: "FF is two hex digits, each worth up to 15." },
      solution: "`0xFF` = $15 \\cdot 16 + 15 = 255$." })),
  q("What is the decimal ASCII code of the character `0` (the digit zero)?",
    num("", "48", { trap: { value: "0", note: "The glyph '0' is a character, not the number 0." },
      solution: "ASCII '0' is 48; '9' is 57." })),

  // ---- C / low level ----
  q("In C, how many bytes does the string literal `\"hello\"` occupy in memory?",
    num("", "6", { trap: { value: "5", note: "Don't forget the terminating '\\0' byte." },
      solution: "5 characters plus the null terminator = 6 bytes." })),
  q("What is the result of any integer XOR'd with itself, e.g. `x ^ x`?",
    num("", "0", { trap: { value: "1", note: "Every bit cancels with itself, giving all zeros." },
      solution: "`x ^ x` is 0 for any `x`." })),
  q("What is `1 << 4` (left shift)?",
    num("", "16", { trap: { value: "8", note: "Shifting left by $n$ multiplies by $2^n$, not by $n$." },
      solution: "1 shifted left 4 places is $2^4 = 16$." })),

  // ---- Complexity ----
  q("What is the time complexity of binary search on a sorted array of $n$ items?",
    ch("", ["$O(1)$", "$O(\\log n)$", "$O(n)$", "$O(n \\log n)$"], [1],
      { trap: { choice: 2, note: "$O(n)$ is a linear scan; binary search halves the range each step." },
        solution: "Halving each step gives $O(\\log n)$." })),
  q("What is the WORST-case time complexity of quicksort?",
    ch("", ["$O(n \\log n)$", "$O(n)$", "$O(n^2)$", "$O(\\log n)$"], [2],
      { trap: { choice: 0, note: "$O(n \\log n)$ is the AVERAGE case; a bad pivot degrades to $O(n^2)$." },
        solution: "Already-sorted input with a naive pivot is the $O(n^2)$ worst case." })),
  q("What is the average time complexity of a lookup in a hash table?",
    ch("", ["$O(1)$", "$O(\\log n)$", "$O(n)$", "$O(n \\log n)$"], [0],
      { trap: { choice: 1, note: "$O(\\log n)$ is a balanced tree; a hash table is amortized $O(1)$." },
        solution: "Average-case hash lookup is $O(1)$; worst case (all collisions) is $O(n)$." })),

  // ---- Networking / HTTP ----
  q("Which HTTP status code is defined as \"I'm a teapot\"?",
    num("", "418", { trap: { value: "420", note: "418 comes from the 1998 Hyper Text Coffee Pot Control Protocol joke." },
      solution: "RFC 2324: 418 I'm a teapot." })),
  q("What is the default port for HTTPS?",
    num("", "443", { trap: { value: "80", note: "80 is plain HTTP; TLS uses 443." },
      solution: "HTTPS listens on 443 by default." })),
  q("What is the default port for SSH?",
    num("", "22", { trap: { value: "23", note: "23 is Telnet; SSH is 22." },
      solution: "SSH uses TCP port 22." })),
  q("What is the default port for PostgreSQL?",
    num("", "5432", { trap: { value: "3306", note: "3306 is MySQL; PostgreSQL is 5432." },
      solution: "PostgreSQL listens on 5432." })),
  q("What port does DNS primarily use?",
    num("", "53", { trap: { value: "80", note: "Name resolution runs on 53 (UDP/TCP), not the web port." },
      solution: "DNS uses port 53." })),
  q("The HTTP status 301 means:",
    ch("", ["Moved Permanently", "Found (temporary redirect)", "Not Modified", "Bad Request"], [0],
      { trap: { choice: 1, note: "302 is the temporary one; 301 is permanent and is cached by browsers." },
        solution: "301 Moved Permanently; 302/307 are temporary." })),
  q("Which of these HTTP methods are idempotent? (select all)",
    ch("", ["GET", "POST", "PUT", "DELETE"], [0, 2, 3],
      { trap: { choice: 1, note: "POST is the odd one out — repeating it can create duplicates." },
        solution: "GET, PUT and DELETE are idempotent; POST is not." })),

  // ---- SQL ----
  q("In SQL, what does the comparison `NULL = NULL` evaluate to?",
    ch("", ["TRUE", "FALSE", "NULL (unknown)"], [2],
      { trap: { choice: 0, note: "NULL is unknown, so you can't say two unknowns are equal. Use IS NULL." },
        solution: "Three-valued logic: NULL = NULL is NULL, not TRUE." })),
  tf("In SQL, `COUNT(column)` counts rows where that column is NULL.", false,
    { trap: { choice: 0, note: "COUNT(*) counts all rows; COUNT(col) skips NULLs in that column." },
      solution: "COUNT(column) ignores NULLs; only COUNT(*) counts every row." }),
  q("In a SQL SELECT, which clause is evaluated FIRST logically?",
    ch("", ["SELECT", "WHERE", "FROM", "ORDER BY"], [2],
      { trap: { choice: 0, note: "SELECT is written first but runs late — FROM/JOIN come first." },
        solution: "Logical order: FROM → WHERE → GROUP BY → HAVING → SELECT → ORDER BY." })),

  // ---- Systems / theory ----
  q("Under the CAP theorem, when a network partition occurs, you must choose between which two?",
    ch("", ["Consistency and Availability", "Consistency and Partition tolerance",
      "Availability and Partition tolerance", "Latency and Durability"], [0],
      { trap: { choice: 2, note: "During a partition, P is forced on you; the real trade-off is C vs A." },
        solution: "Partition tolerance is mandatory during a partition, so you trade C against A." })),
  q("How many conditions must hold simultaneously for a deadlock (Coffman conditions)?",
    num("", "4", { trap: { value: "3", note: "Mutual exclusion, hold-and-wait, no preemption, circular wait." },
      solution: "All four Coffman conditions are necessary for deadlock." })),
  q("The Year 2038 problem is caused by overflow of what?",
    ch("", ["A signed 32-bit Unix timestamp", "An unsigned 16-bit counter",
      "A 64-bit nanosecond clock", "A leap-second table"], [0],
      { trap: { choice: 2, note: "64-bit time is the fix, not the cause." },
        solution: "time_t as signed 32-bit seconds since 1970 overflows on 2038-01-19." })),
  q("Which logic gate is 'universal' — any circuit can be built from it alone?",
    ch("", ["AND", "OR", "NAND", "XOR"], [2],
      { trap: { choice: 0, note: "AND alone can't invert; NAND (and NOR) can build everything." },
        solution: "NAND and NOR are the two universal gates." })),
  q("After `chmod 755 file`, what may members of the file's group do?",
    ch("", ["read, write, execute", "read and execute", "read only", "nothing"], [1],
      { trap: { choice: 0, note: "7 is the OWNER's digit; group and others get 5 = r-x." },
        solution: "755 = rwx r-x r-x: group and others may read and execute, not write." })),

  // ---- Git / tooling ----
  q("In Git, which symbolic reference points to the currently checked-out commit?",
    txt("", ["HEAD"], { trap: { value: "master", note: "A branch name points to a commit; HEAD points to where you are." },
      solution: "HEAD is the symbolic ref for your current position." })),
  q("Which Git command discards ALL uncommitted changes in the working tree and index?",
    ch("", ["git reset --hard", "git reset --soft", "git revert HEAD", "git stash"], [0],
      { trap: { choice: 2, note: "git revert makes a NEW commit; it doesn't touch uncommitted work." },
        solution: "git reset --hard resets index and working tree; revert and stash preserve history/changes." })),
  q("What is the SHA-1 hash length in Git, in hexadecimal characters?",
    num("", "40", { trap: { value: "32", note: "32 hex chars is an MD5; SHA-1 is 160 bits = 40 hex chars." },
      solution: "SHA-1 is 160 bits = 40 hex characters." })),

  // ---- Encoding / misc traps ----
  tf("Every character in UTF-8 is exactly one byte.", false,
    { trap: { choice: 0, note: "UTF-8 is variable width: 1–4 bytes. ASCII happens to be 1 byte." },
      solution: "UTF-8 uses 1 to 4 bytes per code point." }),
  q("In RGB hex, which value is pure white?",
    txt("", ["FFFFFF", "#FFFFFF", "ffffff", "#ffffff"], { trap: { value: "000000", note: "000000 is black — all channels off." },
      solution: "White is all channels full: FFFFFF." })),
  q("What is the decimal value of the IPv4 subnet mask /26's last non-zero octet (e.g. 255.255.255.X)?",
    num("", "192", { trap: { value: "64", note: "A /26 borrows 2 host bits: 11000000 = 192, not the 64 hosts it leaves." },
      solution: "/26 → last octet 11000000 = 192 (and 64 addresses per block)." })),
];

// --- SQL emission ------------------------------------------------------------
const out = [];
const sql = (s) => out.push(s);
const lit = (s) => (s == null ? "null" : `'${String(s).replace(/'/g, "''")}'`);
// "$" goes in as $ (jsonb decodes it), so maths like $j$ cannot end the quote.
const json = (v) => `$j$${JSON.stringify(v).replaceAll("$", "\\u0024")}$j$::jsonb`;
const asUser = (uid) =>
  sql(`select set_config('request.jwt.claims', '{"sub":"${uid}","role":"authenticated"}', true) \\g /dev/null`);

// Build the key JSON for a part, carrying a forward-compatible `traps` list.
function keyOf(p) {
  if (p.type === "number") {
    const key = { value: p.value };
    if (p.trap) key.traps = [{ value: p.trap.value, note: p.trap.note }];
    return key;
  }
  if (p.type === "text") {
    const key = { accepted: p.accepted, ...(p.matchCase ? { match_case: true } : {}) };
    if (p.trap) key.traps = [{ value: p.trap.value, note: p.trap.note }];
    return key;
  }
  // choice
  const key = { correct: p.correct.map((i) => `c${i + 1}`) };
  if (p.trap) key.traps = [{ choice: `c${p.trap.choice + 1}`, note: p.trap.note }];
  return key;
}
function partPayload(p) {
  const base = { prompt: p.prompt, answer_type: p.type, points: p.points ?? 1, solution: p.solution ?? "" };
  if (p.type === "choice")
    return { ...base, choices: p.choices.map((text, i) => ({ id: `c${i + 1}`, text })), key: keyOf(p) };
  return { ...base, choices: [], key: keyOf(p) };
}

const payload = {
  tenant_id: TENANT,
  title: TITLE,
  subject: "Tech",
  folder: "Tech trivia",
  description: "Fifty traps for people who think they know their stack. The obvious answer is usually the wrong one.",
  tags: TAGS,
  questions: SET.map((item) => ({ text: item.text, topic: "Tech trivia", parts: [partPayload(item.part)] })),
};

sql(`-- Public set "${TITLE}" by ${POSTER}, generated by supabase/seed/tech-bro-1.mjs.
-- Additive and idempotent: safe to run on a database that already has other data.
\\set ON_ERROR_STOP on
begin;
set local client_min_messages = warning;
\\o /dev/null

-- The public tenant must exist (school1.mjs creates it; make sure here too).
insert into public.tenant (id, kind, name, slug) overriding system value
    values (${TENANT}, 'public', 'Public Network', 'public')
    on conflict (id) do nothing;
insert into public.tenant_config (tenant_id, plan, flags) values
    (${TENANT}, 'free', '{"ads": true, "advanced": false, "authoring": true, "provider_analytics": true, "monitoring_dashboard": false}')
    on conflict (tenant_id) do nothing;

-- Fresh start for tech-bro: removing the account cascades to its sets and
-- questions (owner_id ... on delete cascade) and its membership.
delete from auth.users where id = ${lit(UID)};

-- The tech-bro creator account (signs in with email + password), an author in
-- the public tenant so can_author() lets save_set() write.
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

sql("-- save the set as tech-bro, through the app's own save_set(), and publish it (Explore)");
asUser(UID);
// two statements: an update in the same statement would not see the new set
sql(`select public.save_set(${json(payload)}) as set_id \\gset`);
sql(`update public.question_set set visibility = 'public', published_at = now() where id = :set_id;`);

sql(`
\\o
select 'tech-bro-#1: ' || (select count(*) from public.question q
                           join public.membership m on m.user_id = q.owner_id
                           where m.display_name = ${lit(POSTER)}) || ' questions loaded as ' || ${lit(POSTER)} as loaded;
commit;`);

process.stdout.write(out.join("\n") + "\n");
process.stderr.write(`tech-bro-#1: ${SET.length} questions, poster "${POSTER}", tenant ${TENANT}\n`);
