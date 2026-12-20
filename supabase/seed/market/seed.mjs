// Marketplace demo (School 1): a few lists on sale, a few bought, one bought
// list handed out, and one report for the staff to decide.
//
//   Frau Weber sells "Vorbereitung Halbjahresarbeit" (4,90 €) and
//   "Satz des Pythagoras – Hausaufgabe" (1,50 €), Mr. Clarke "Listening and
//   pictures" (2,90 €), Frau Yilmaz "Ohmsches Gesetz – Hausaufgabe" (free).
//   Herr Schulz buys Weber's exam preparation and hands it out to 9B;
//   Frau Yilmaz buys it too, and Clarke's listening list. Clarke reports
//   Yilmaz's free list (made up: "looks copied from a textbook"), so the
//   Support account has a case to decide.
//
// It talks to the API as the teachers, through the app's own calls
// (publish_listing, buy_listing, create_task, report_listing). Run it again
// and it skips what is there. Needs support.sql first (the staff account)
// only for deciding, not for this script.
//
//   node supabase/seed/market/seed.mjs
//
// Elsewhere: SUPABASE_URL=… SUPABASE_KEY=… and PASSWORDS_FILE=… (see ../passwords.mjs).
import { createRequire } from "node:module";
import { passwordFor } from "../passwords.mjs";

const require = createRequire(new URL("../../../frontend/package.json", import.meta.url));
const { createClient } = require("@supabase/supabase-js");

const URL_ = process.env.SUPABASE_URL ?? "http://192.168.178.38:8000";
const KEY = process.env.SUPABASE_KEY ?? "sb_publishable_rHnesNn-dlSSsTBgWd_ABe__3TvZMSL";
const TENANT = 2;
const CLASS_9B = 8;
const DECLARATION = 1;
const log = (...a) => console.error(...a);

async function signIn(name) {
  const email = `${name}@school1.demo`;
  const sb = createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await sb.auth.signInWithPassword({ email, password: passwordFor(email) });
  if (error) throw new Error(`${email}: ${error.message}`);
  return sb;
}
async function call(sb, fn, args) {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data;
}
async function ownSet(sb, title) {
  const { data, error } = await sb.from("question_set").select("id").eq("title", title).is("cloned_from", null).is("licence_id", null).limit(1);
  if (error) throw error;
  if (!data?.length) throw new Error(`no list “${title}”`);
  return data[0].id;
}

/** Puts a list on sale once; returns the listing id. */
async function sell(sb, setTitle, meta) {
  const mine = await call(sb, "market_search", { p_query: "", p_filter: { mine: true }, p_limit: 100 });
  const had = (mine ?? []).find((l) => l.title === meta.title);
  if (had) {
    log(`  “${meta.title}”: on sale already (listing ${had.id})`);
    return had.id;
  }
  const set = await ownSet(sb, setTitle);
  const id = await call(sb, "publish_listing", { p_set: set, p_meta: meta, p_declaration: DECLARATION });
  log(`  “${meta.title}”: listing ${id}, ${meta.price_cents ? (meta.price_cents / 100).toFixed(2) + " €" : "free"}`);
  return id;
}

/** Buys once; returns the copy's list id. */
async function buy(sb, who, listing) {
  const page = await call(sb, "market_listing", { p_listing: listing });
  if (page.my_licence) {
    const { data } = await sb.from("question_set").select("id").eq("licence_id", page.my_licence.id).order("id").limit(1);
    log(`  ${who} has “${page.title}” already`);
    return data?.[0]?.id;
  }
  const r = await call(sb, "buy_listing", { p_listing: listing, p_tenant: TENANT });
  log(`  ${who} bought “${page.title}”: list ${r.set_id}, balance ${(r.balance_cents / 100).toFixed(2)} €`);
  return r.set_id;
}

const [weber, clarke, schulz, yilmaz] = await Promise.all(["weber", "clarke", "schulz", "yilmaz"].map(signIn));
for (const sb of [weber, clarke, schulz, yilmaz]) await call(sb, "my_wallet"); // demo credit

log("Selling:");
const exam = await sell(weber, "Vorbereitung Halbjahresarbeit", {
  title: "Halbjahresarbeit Klasse 9: Vorbereitung",
  description:
    "Alles für die Halbjahresarbeit in Klasse 9 an einem Ort: Wurzeln, Potenzen, Terme, quadratische Funktionen und Gleichungen, Pythagoras, Ähnlichkeit, Kreis und Körper, Wahrscheinlichkeit, dazu eine gemischte Wiederholung. Mit Lösungswegen zu jeder Aufgabe. Etwa 3 Wochen à 2 Einheiten.",
  subject: "Mathe",
  grade: "9",
  topics: ["Wurzeln", "Potenzen", "Terme", "Quadratische Funktionen", "Quadratische Gleichungen", "Pythagoras", "Ähnlichkeit", "Kreis und Körper", "Wahrscheinlichkeit"],
  textbook: { series: "Lambacher Schweizer 9", edition: "Niedersachsen", chapters: "I–VI" },
  price_cents: 490,
  preview: [1, 2, 3],
});
await sell(weber, "Satz des Pythagoras – Hausaufgabe", {
  title: "Satz des Pythagoras: Hausaufgabe",
  description: "Eine Hausaufgabe zum Satz des Pythagoras: Seitenlängen, Umkehrung, Anwendungen im Alltag.",
  subject: "Mathe",
  grade: "9",
  topics: ["Pythagoras"],
  textbook: {},
  price_cents: 150,
  preview: [1],
});
const listening = await sell(clarke, "Listening and pictures", {
  title: "Listening and pictures (Year 9)",
  description:
    "Five short recordings (station announcement, phone message, weather, an interview, a story) and two pictures, with questions on each. Recorded with neutral voices; works on phones.",
  subject: "Englisch",
  grade: "9",
  topics: ["Listening", "Describing pictures", "Telling the time"],
  textbook: { series: "Green Line 5", chapters: "1–2" },
  price_cents: 290,
  preview: [1, 2],
});
const ohm = await sell(yilmaz, "Ohmsches Gesetz – Hausaufgabe", {
  title: "Ohmsches Gesetz: Übung",
  description: "Kurze Übung zu U = R · I, mit Einheiten. Zum Ausprobieren kostenlos.",
  subject: "Physik",
  grade: "9",
  topics: ["Ohmsches Gesetz", "Einheiten"],
  textbook: {},
  price_cents: 0,
  preview: [1],
});

log("Buying:");
const schulzCopy = await buy(schulz, "Herr Schulz", exam);
await buy(yilmaz, "Frau Yilmaz", exam);
await buy(yilmaz, "Frau Yilmaz", listening);
await buy(clarke, "Mr. Clarke", ohm);

log("Handing out:");
{
  const { data: had } = await schulz.from("task").select("id").eq("set_id", schulzCopy).eq("group_id", CLASS_9B);
  if (had?.length) log(`  Schulz handed out list ${schulzCopy} already (task ${had[0].id})`);
  else {
    const due = new Date(Date.now() + 14 * 864e5);
    due.setUTCHours(6, 30, 0, 0);
    const tid = await call(schulz, "create_task", {
      p_set: schulzCopy, p_group: CLASS_9B, p_kind: "homework", p_title: "Halbjahresarbeit: Vorbereitung",
      p_starts_at: new Date().toISOString(), p_due_at: due.toISOString(),
    });
    log(`  Schulz → 9B: task ${tid}, due ${due.toISOString().slice(0, 10)}`);
    log(`  credit: ${await call(schulz, "task_credit", { p_task: tid })}`);
  }
}

log("Reporting:");
{
  const page = await call(clarke, "market_listing", { p_listing: ohm });
  const { data: id, error } = await clarke.rpc("report_listing", {
      p_listing: ohm, p_grounds: "copyright",
      p_details: "Aufgaben 2 und 3 sehen aus wie aus dem Schulbuch „Impulse Physik 9“, S. 112, abgeschrieben. (Demo-Meldung)",
      p_contact: "",
  });
  log(error ? `  ${error.message}` : `  Clarke reported “${page.title}”: case ${id}`);
}
log("Done.");
