#!/usr/bin/env node
// School 1: the demo dataset. A school with classes 9A (10 students), 9B (13)
// and 9C (15), four teachers, their exercise lists, weekly homework and short
// in-class checks ("Lernkontrolle"), and the students' answers, as it looks in
// the third week of the school year: weeks 1 and 2 are over, week 3 is under
// way. Dates are counted from the day it is loaded.
//
// The same classes also have two past school years, archived as "New school
// year" leaves them: 7A–7C (2024/25) and 8A–8C (2025/26), each with a
// homework and a Lernkontrolle per subject and the answers given then. One
// student left after 8C; one in 9B is new this year.
//
//   npm run demo:school1
//
// prints SQL that DELETES ALL APP DATA AND ALL ACCOUNTS on the target database
// and builds School 1. Demo hosts only. Every password is demo1234.
//
// Lists and hand-outs go through the app's own save_set() and create_task(),
// signed in as their teacher; afterwards the dates are moved back and the
// answers written directly (the first answer to a part counts). Answers come
// from a seeded random generator, so every load gives the same school.
//
//   node supabase/seed/school1.mjs > out.sql      just the SQL

const PASSWORD = "demo1234";

// --- random, but the same every time ----------------------------------------
function mulberry32(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20261116);
const chance = (p) => rnd() < p;
const pick = (a) => a[Math.floor(rnd() * a.length)];
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

// --- time: local Berlin "YYYY-MM-DD HH:MM" strings ---------------------------
const nowL = new Date().toLocaleString("sv-SE", { timeZone: "Europe/Berlin" }).slice(0, 16);
const toMin = (l) => Date.parse(l.replace(" ", "T") + ":00Z") / 60000;
const fromMin = (m) => new Date(m * 60000).toISOString().slice(0, 16).replace("T", " ");
const today = nowL.slice(0, 10);
const weekday = (new Date(today + "T12:00:00Z").getUTCDay() + 6) % 7; // Monday 0
// Monday of week 1: two weeks before this week's Monday
const week1 = fromMin(toMin(today + " 00:00") - (weekday + 14) * 1440).slice(0, 10);
/** Day `d` (0 = Monday of week 1) at "HH:MM". */
const at = (d, hm) => fromMin(toMin(week1 + " 00:00") + d * 1440 + toMin("1970-01-01 " + hm));
const ts = (l) => `'${l} Europe/Berlin'::timestamptz`;
const isPast = (l) => l < nowL;
const between = (a, b) => fromMin(Math.round(toMin(a) + rnd() * Math.max(0, toMin(b) - toMin(a))));

// --- the school ----------------------------------------------------------------
// This school year and the two before it. A past year's dates are this year's,
// moved back whole weeks (so lessons keep their weekday).
const YEAR = "2026/27";
const PAST_YEARS = [
  { period: "2024/25", grade: 7, weeksBack: 104 },
  { period: "2025/26", grade: 8, weeksBack: 52 },
];
const ALL_YEARS = [...PAST_YEARS.map((y) => y.period), YEAR];
const TEACHERS = [
  { key: "weber", email: "weber@school1.demo", name: "Frau Weber", uid: "51000000-0000-0000-0000-000000000001" },
  { key: "clarke", email: "clarke@school1.demo", name: "Mr. Clarke", uid: "51000000-0000-0000-0000-000000000002" },
  { key: "schulz", email: "schulz@school1.demo", name: "Herr Schulz", uid: "51000000-0000-0000-0000-000000000003" },
  { key: "yilmaz", email: "yilmaz@school1.demo", name: "Frau Yilmaz", uid: "51000000-0000-0000-0000-000000000004" },
];
const T = Object.fromEntries(TEACHERS.map((t) => [t.key, t]));

// Every class has every subject once a week, on the subject's day.
// homework: due this many days after the lesson, in weeks 1, 2, 3 (mostly the
// next lesson, sometimes sooner or later, as teachers do)
const SUBJECTS = {
  Englisch: { teacher: "clarke", day: 0, homeworkDays: [7, 7, 3] },
  Mathe: { teacher: "weber", day: 1, homeworkDays: [7, 3, 2] },
  Chemie: { teacher: "weber", day: 2, homeworkDays: [7, 7, 7] },
  Deutsch: { teacher: "schulz", day: 3, homeworkDays: [7, 14, 7] },
  Physik: { teacher: "yilmaz", day: 4, homeworkDays: [7, 7, 10] },
};
const CLASSES = [
  { name: "9A", size: 10, lesson: "08:00", homeroom: "weber" },
  { name: "9B", size: 13, lesson: "09:50", homeroom: "schulz" },
  { name: "9C", size: 15, lesson: "11:35", homeroom: "yilmaz" },
];

// Made-up names. The first student of each class is a persona in the app's
// menu: a strong one in 9A, an average one in 9B, a weak one in 9C.
const FIRST = [
  "Mia", "Ben", "Emma", "Paul", "Hannah", "Leon", "Sofia", "Elias", "Lina", "Noah", "Jonas", "Lea", "Finn",
  "Amelie", "Luca", "Marie", "Ali", "Clara", "Mats", "Nele", "Tom", "Ida", "Yusuf", "Emre", "Lotta", "Felix",
  "Zoe", "Anton", "Mila", "Henry", "Leni", "Jan", "Aylin", "Moritz", "Frieda", "Karim", "Greta", "Oskar",
];
const LAST = [
  "Becker", "Wolf", "Kaya", "Schneider", "Fischer", "Meyer", "Wagner", "Hoffmann", "Koch", "Richter", "Klein",
  "Schröder", "Neumann", "Schwarz", "Zimmermann", "Braun", "Krüger", "Hofmann", "Hartmann", "Lange", "Werner",
  "Krause", "Lehmann", "Köhler", "Maier", "König", "Walter", "Peters", "Möller", "Jung", "Fuchs", "Vogel",
  "Roth", "Frank", "Berg", "Arslan", "Novak", "Petrović",
];
const PERSONA_STUDENTS = { "9A": "Mia Becker", "9B": "Jonas Wolf", "9C": "Emre Kaya" };

// --- content: helpers ----------------------------------------------------------
const num = (prompt, value, o = {}) => ({ type: "number", prompt, key: { value }, ...o });
const txt = (prompt, accepted, o = {}) => ({
  type: "text",
  prompt,
  key: { accepted, ...(o.matchCase ? { match_case: true } : {}) },
  ...o,
});
const ch = (prompt, choices, correct, o = {}) => ({ type: "choice", prompt, choices, correct, ...o });
const q = (text, ...parts) => ({ text, parts });

// For each subject: three topics (weeks 1–3), each with a homework and a short
// in-class check, plus one list the teacher has not handed out yet.
// `wrong`: answers students typically give, used for the made-up answers.
const CONTENT = {
  Mathe: {
    topics: [
      {
        topic: "Satz des Pythagoras",
        homework: [
          q("Ein rechtwinkliges Dreieck hat die Katheten $a = 6\\,\\mathrm{cm}$ und $b = 8\\,\\mathrm{cm}$.",
            num("Länge der Hypotenuse $c$ in cm?", "10", { wrong: ["14", "100", "48"] })),
          q("Eine 5 m lange Leiter steht 1,4 m von der Wand entfernt.",
            num("In welcher Höhe lehnt sie an der Wand (in m)?", "4,8", {
              points: 2, wrong: ["5,2", "3,6", "23,04"],
              solution: "$\\sqrt{5^2 - 1{,}4^2} = \\sqrt{23{,}04} = 4{,}8$",
            })),
          q("Ist das Dreieck mit den Seiten 7 cm, 24 cm und 25 cm rechtwinklig?",
            txt("Antworte mit ja oder nein.", ["ja"], { wrong: ["nein", "ja weil"], solution: "$7^2 + 24^2 = 49 + 576 = 625 = 25^2$" })),
          q("Ein Fernseher hat eine Bildschirmdiagonale von 50 Zoll und ist 40 Zoll breit.",
            num("Wie hoch ist der Bildschirm (in Zoll)?", "30", { wrong: ["10", "90", "64"] })),
        ],
        check: [
          q("Welche Gleichung gilt im rechtwinkligen Dreieck mit der Hypotenuse $c$?",
            ch("", ["$a^2 + b^2 = c^2$", "$a + b = c$", "$a^2 - b^2 = c^2$", "$c^2 + a^2 = b^2$"], [0])),
          q("Die Katheten sind 5 cm und 12 cm lang.", num("Hypotenuse in cm?", "13", { wrong: ["17", "169", "7"] })),
          q("Die Hypotenuse ist 10 cm, eine Kathete 6 cm lang.", num("Andere Kathete in cm?", "8", { wrong: ["4", "11,66", "64"] })),
        ],
      },
      {
        topic: "Quadratische Funktionen",
        homework: [
          q("Gegeben ist $f(x) = (x - 2)^2 + 3$.",
            txt("Scheitelpunkt, geschrieben als (x|y)?", ["(2|3)", "(2 | 3)", "S(2|3)"], { wrong: ["(-2|3)", "(2|-3)", "(3|2)"] }),
            num("Funktionswert $f(4)$?", "7", { wrong: ["5", "11", "1"] })),
          q("Gegeben ist $g(x) = -x^2 + 4$.",
            ch("Wie ist die Parabel geöffnet?", ["nach oben", "nach unten"], [1]),
            num("Sie schneidet die x-Achse zweimal. Gib die positive Nullstelle an.", "2", { wrong: ["4", "-2", "16"] })),
          q("Welche Funktionen sind quadratisch?",
            ch("", ["$f(x) = 3x^2 - 1$", "$f(x) = 2x + 5$", "$f(x) = x(x + 1)$", "$f(x) = \\frac{1}{x}$"], [0, 2], { points: 2 })),
        ],
        check: [
          q("Gegeben ist $f(x) = x^2 - 6x + 9$.",
            ch("Welche Scheitelpunktform ist richtig?", ["$(x - 3)^2$", "$(x + 3)^2$", "$(x - 9)^2$", "$(x - 3)^2 + 9$"], [0])),
          q("Die Normalparabel wird um 2 nach oben verschoben.",
            txt("Funktionsterm? Schreibe ihn wie x^2+1.", ["x^2+2", "x^2 + 2", "x²+2", "x² + 2"], { wrong: ["x^2-2", "(x+2)^2", "x^2*2"] })),
          q("Gegeben ist $f(x) = 2x^2$.", num("$f(3)$ = ?", "18", { wrong: ["36", "12", "9"] })),
        ],
      },
      {
        topic: "Quadratische Gleichungen",
        homework: [
          q("Löse $x^2 = 49$.",
            num("Positive Lösung?", "7", { wrong: ["24,5", "49"] }),
            num("Negative Lösung?", "-7", { wrong: ["7", "-24,5"] })),
          q("Löse $x^2 - 5x + 6 = 0$.",
            num("Kleinere Lösung?", "2", { wrong: ["-2", "3", "6"] }),
            num("Größere Lösung?", "3", { wrong: ["-3", "2", "5"] })),
          q("Wie viele Lösungen hat $x^2 + 4 = 0$?", num("Anzahl der Lösungen", "0", { wrong: ["2", "1"] })),
        ],
        check: [
          q("Für $x^2 + px + q = 0$ ist $D = \\left(\\frac{p}{2}\\right)^2 - q$.",
            ch("Ist $D < 0$, dann gibt es …", ["keine Lösung", "eine Lösung", "zwei Lösungen"], [0])),
          q("Löse $(x - 1)(x + 4) = 0$.",
            num("Positive Lösung?", "1", { wrong: ["-1", "4"] }),
            num("Negative Lösung?", "-4", { wrong: ["4", "-1"] })),
        ],
      },
    ],
    extra: {
      title: "Kopfrechnen – Extra",
      questions: [q("Berechne $15 \\cdot 12$.", num("", "180", { wrong: ["170", "190"] })), q("Berechne $2^{10}$.", num("", "1024", { wrong: ["20", "1000"] }))],
    },
    draft: {
      title: "Wurzeln – Wiederholung",
      note: "Für die Stunde nach den Ferien, noch nicht fertig.",
      questions: [
        q("Berechne $\\sqrt{144}$.", num("", "12")),
        q("Berechne $\\sqrt{2} \\cdot \\sqrt{8}$.", num("", "4")),
        q("Welche Zahlen sind irrational?", ch("", ["$\\sqrt{2}$", "$\\sqrt{9}$", "$\\pi$", "$0{,}5$"], [0, 2])),
      ],
    },
  },
  Chemie: {
    topics: [
      {
        topic: "Atombau",
        homework: [
          q("Ein Atom besteht aus Kern und Hülle.", ch("Welche Teilchen sind im Kern?", ["Protonen", "Neutronen", "Elektronen"], [0, 1], { points: 2 })),
          q("Kohlenstoff hat die Ordnungszahl 6.", num("Wie viele Elektronen hat ein Kohlenstoffatom?", "6", { wrong: ["12", "4", "2"] })),
          q("Natrium hat die Ordnungszahl 11 und die Massenzahl 23: $\\ce{^{23}_{11}Na}$.", num("Wie viele Neutronen hat der Kern?", "12", { wrong: ["11", "23", "34"] })),
          q("Wie heißt das negativ geladene Teilchen der Atomhülle?", txt("", ["Elektron", "Elektronen"], { wrong: ["Proton", "Neutron", "Elecktron"] })),
        ],
        check: [
          q("Welche Ladung hat ein Proton?", ch("", ["positiv", "negativ", "keine"], [0])),
          q("Sauerstoff hat 8 Protonen.", num("Ordnungszahl?", "8", { wrong: ["16", "6"] })),
          q("Wie viele Elektronen passen höchstens auf die erste Schale?", num("", "2", { wrong: ["8", "18"] })),
        ],
      },
      {
        topic: "Periodensystem",
        homework: [
          q("Wie heißt das Element mit dem Symbol $\\ce{Fe}$?", txt("", ["Eisen"], { wrong: ["Fluor", "Ferrum", "Eisn"] })),
          q("Welche Elemente sind Edelgase?", ch("", ["Helium", "Neon", "Natrium", "Argon"], [0, 1, 3], { points: 2 })),
          q("Chlor steht in der 7. Hauptgruppe.", num("Wie viele Valenzelektronen hat ein Chloratom?", "7", { wrong: ["17", "1", "8"] })),
          q("Wie heißen die Elemente der 1. Hauptgruppe (ohne Wasserstoff)?", txt("", ["Alkalimetalle"], { wrong: ["Erdalkalimetalle", "Halogene", "Alkalimetale"] })),
        ],
        check: [
          q("Wie lautet das Symbol für Kalium? Achte auf Groß- und Kleinschreibung.", txt("", ["K"], { matchCase: true, wrong: ["k", "Ka", "P"] })),
          q("Die Perioden im Periodensystem sind …", ch("", ["die Zeilen", "die Spalten"], [0])),
          q("Magnesium steht in der 3. Periode.", num("Wie viele Elektronenschalen sind besetzt?", "3", { wrong: ["2", "12"] })),
        ],
      },
      {
        topic: "Ionenbindung",
        homework: [
          q("Ein Natriumatom gibt ein Elektron ab.", txt("Welche Ladung hat das Natrium-Ion? Schreibe z. B. 2-", ["+", "1+", "+1"], { wrong: ["-", "1-", "2+"] })),
          q("Kochsalz ist Natriumchlorid.", txt("Verhältnisformel? Achte auf Groß- und Kleinschreibung.", ["NaCl"], { matchCase: true, wrong: ["NaCl2", "nacl", "Na2Cl"] })),
          q("Welche Eigenschaften haben Salze?",
            ch("", ["hohe Schmelztemperatur", "leiten als Schmelze den Strom", "sind weich und biegsam", "bilden Kristalle"], [0, 1, 3], { points: 2 })),
        ],
        check: [
          q("Ein Chlorid-Ion hat …", ch("", ["ein Elektron mehr als das Chloratom", "ein Elektron weniger als das Chloratom", "ein Proton mehr als das Chloratom"], [0])),
          q("Ein Magnesiumatom gibt zwei Elektronen ab.", txt("Ladung des Ions?", ["2+", "+2"], { wrong: ["2-", "+", "1+"] })),
        ],
      },
    ],
    extra: {
      title: "Elementsymbole – Extra",
      questions: [
        q("Symbol für Gold? Achte auf Groß- und Kleinschreibung.", txt("", ["Au"], { matchCase: true, wrong: ["Go", "AU", "Ag"] })),
        q("Symbol für Silber? Achte auf Groß- und Kleinschreibung.", txt("", ["Ag"], { matchCase: true, wrong: ["Si", "S", "Au"] })),
      ],
    },
    draft: {
      title: "Laborsicherheit",
      note: "Vor dem ersten Versuch durchgehen.",
      questions: [
        q("Was gehört beim Experimentieren dazu?", ch("", ["Schutzbrille", "lange Haare offen tragen", "Kittel", "im Labor essen"], [0, 2])),
        q("Wohin kommen Säurereste?", ch("", ["in den Sammelbehälter", "in den Ausguss"], [0])),
      ],
    },
  },
  Englisch: {
    topics: [
      {
        topic: "Present perfect and simple past",
        homework: [
          q("Put the verb into the correct tense.",
            txt("I ___ (see) that film last week.", ["saw"], { wrong: ["have seen", "seen", "seed"] }),
            txt("She ___ (live) in Berlin since 2020.", ["has lived"], { wrong: ["lived", "has live", "is living"] })),
          q("Which sentences are correct?",
            ch("", ["I have been to London.", "I have been to London last year.", "Did you ever eat sushi?", "Have you ever eaten sushi?"], [0, 3], { points: 2 })),
          q("What is the past participle of “write”?", txt("", ["written"], { wrong: ["wrote", "writen", "writed"] })),
        ],
        check: [
          q("Which signal word goes with the simple past?", ch("", ["yesterday", "since", "already", "ever"], [0])),
          q("What is the past participle of “go”?", txt("", ["gone"], { wrong: ["went", "goed", "been"] })),
          q("They ___ (not finish) their homework yet.", txt("", ["haven't finished", "have not finished"], { wrong: ["didn't finish", "hasn't finished", "haven't finish"] })),
        ],
      },
      {
        topic: "Vocabulary: the environment",
        homework: [
          q("Translate into English.",
            txt("Umweltverschmutzung", ["pollution", "environmental pollution"], { wrong: ["polution", "environment pollution"] }),
            txt("erneuerbare Energie", ["renewable energy"], { wrong: ["renewable energies", "renewble energy"] })),
          q("What is the opposite of “to waste” energy?", ch("", ["to save", "to throw", "to spend"], [0])),
          q("Translate: Klimawandel", txt("", ["climate change"], { wrong: ["climate changing", "climat change"] })),
        ],
        check: [
          q("Translate: recyceln", txt("", ["recycle", "to recycle"], { wrong: ["recicle", "recycling"] })),
          q("Which of these produce energy?", ch("", ["solar panel", "wind turbine", "rubbish bin", "power plant"], [0, 1, 3], { points: 2 })),
        ],
      },
      {
        topic: "If-clauses",
        homework: [
          q("Type 1: If it ___ (rain) tomorrow, we will stay at home.", txt("", ["rains"], { wrong: ["will rain", "rained", "rain"] })),
          q("Type 2: If I ___ (have) more time, I would learn Spanish.", txt("", ["had"], { wrong: ["have", "would have", "has"] })),
          q("Which sentence is a type 2 if-clause?",
            ch("", ["If I were you, I would apologise.", "If you heat ice, it melts.", "If she calls, I will answer."], [0])),
          q("If we ___ (not hurry), we will miss the bus.", txt("", ["don't hurry", "do not hurry"], { wrong: ["won't hurry", "didn't hurry"] })),
        ],
        check: [
          q("If he studied, he ___ (pass) the test.", txt("", ["would pass"], { wrong: ["will pass", "passed", "would passed"] })),
          q("Type 1 if-clauses use …", ch("", ["simple present + will", "simple past + would", "past perfect + would have"], [0])),
        ],
      },
    ],
    extra: {
      title: "Words of the week – Extra",
      questions: [
        q("Translate: Nachhaltigkeit", txt("", ["sustainability"], { wrong: ["sustainibility", "durability"] })),
        q("Translate: Müll", txt("", ["rubbish", "waste", "garbage", "trash"], { wrong: ["mull", "dirt"] })),
      ],
    },
    draft: {
      title: "Irregular verbs",
      note: "Warm-up for any lesson.",
      questions: [
        q("Past tense of “buy”?", txt("", ["bought"])),
        q("Past participle of “take”?", txt("", ["taken"])),
        q("Past tense of “think”?", txt("", ["thought"])),
      ],
    },
  },
  Deutsch: {
    topics: [
      {
        topic: "Kommasetzung",
        homework: [
          q("„Ich glaube dass er morgen kommt.“", ch("Wo fehlt das Komma?", ["nach „glaube“", "nach „dass“", "nach „morgen“", "Es fehlt keins."], [0])),
          q("Welche Sätze sind richtig geschrieben?",
            ch("", ["Weil es regnet, bleiben wir drinnen.", "Weil es regnet bleiben wir drinnen.", "Der Hund, der bellt, beißt nicht.", "Ich weiß, nicht was du meinst."], [0, 2], { points: 2 })),
          q("„Mein Bruder der in Hamburg wohnt kommt am Samstag.“", num("Wie viele Kommas fehlen?", "2", { wrong: ["1", "0", "3"] })),
        ],
        check: [
          q("Vor welcher Konjunktion steht immer ein Komma?", ch("", ["dass", "und", "oder"], [0])),
          q("„Wir gingen nach Hause denn es war spät.“", txt("Nach welchem Wort fehlt das Komma?", ["Hause"], { wrong: ["denn", "gingen", "spät"] })),
        ],
      },
      {
        topic: "Wortarten",
        homework: [
          q("„Das Auto fährt schnell.“", ch("Welche Wortart ist „schnell“?", ["Adjektiv", "Verb", "Nomen", "Artikel"], [0])),
          q("„Der alte Mann liest ein Buch.“", txt("Nenne ein Nomen aus dem Satz.", ["Mann", "Buch"], { wrong: ["alte", "liest", "Der"] })),
          q("Welche Wörter sind Präpositionen?", ch("", ["auf", "unter", "schön", "wegen"], [0, 1, 3], { points: 2 })),
          q("Welche Wortart ist „und“?", txt("", ["Konjunktion"], { wrong: ["Präposition", "Konjuktion", "Adverb"] })),
        ],
        check: [
          q("„sie“ ist ein …", ch("", ["Pronomen", "Artikel", "Adjektiv"], [0])),
          q("„Ich esse, trinke und schlafe.“", num("Wie viele Verben stehen im Satz?", "3", { wrong: ["2", "1"] })),
        ],
      },
      {
        topic: "Indirekte Rede",
        homework: [
          q("Er sagt: „Ich bin müde.“", txt("Er sagt, er ___ müde.", ["sei"], { wrong: ["ist", "wäre", "sein"] })),
          q("Sie sagt: „Ich habe keine Zeit.“", txt("Sie sagt, sie ___ keine Zeit.", ["habe"], { wrong: ["hat", "hätte"] })),
          q("Wozu benutzt man den Konjunktiv I?", ch("", ["für die indirekte Rede", "für Wünsche und Träume", "für Befehle"], [0])),
        ],
        check: [
          q("Wie lautet der Konjunktiv I von „können“ in der 3. Person Singular?", txt("", ["könne"], { wrong: ["kann", "könnte", "konne"] })),
          q("Welche Formen sind Konjunktiv I?", ch("", ["er gehe", "er ginge", "er habe", "er hätte"], [0, 2], { points: 2 })),
        ],
      },
    ],
    extra: {
      title: "Rechtschreibung – Extra",
      questions: [
        q("Welche Schreibung ist richtig?", ch("", ["der Standpunkt", "der Stand Punkt", "der standpunkt"], [0])),
        q("„Ich glaube, ___ es regnet.“", txt("das oder dass?", ["dass"], { wrong: ["das", "daß"] })),
      ],
    },
    draft: {
      title: "Erörterung – Aufbau",
      note: "Für die Einheit nach der Indirekten Rede.",
      questions: [
        q("Was steht in der Einleitung einer Erörterung?", ch("", ["das Thema und der Anlass", "das stärkste Argument", "das Fazit"], [0])),
        q("Womit endet eine Erörterung?", txt("", ["Schluss", "Fazit"])),
      ],
    },
  },
  Physik: {
    topics: [
      {
        topic: "Geschwindigkeit",
        homework: [
          q("Ein Radfahrer fährt 30 km in 2 Stunden.", num("Durchschnittsgeschwindigkeit in km/h?", "15", { wrong: ["60", "32", "0,0667"] })),
          q("Ein Zug fährt mit 120 km/h.", num("Wie weit kommt er in 45 Minuten (in km)?", "90", { points: 2, wrong: ["5400", "160", "2,67"] })),
          q("Rechne 36 km/h in m/s um.", num("", "10", { wrong: ["129,6", "3,6", "36"], solution: "$36 : 3{,}6 = 10$" })),
          q("Welche Einheit hat die Geschwindigkeit im SI-System?", ch("", ["$\\mathrm{m/s}$", "$\\mathrm{km/h}$", "$\\mathrm{m/s^2}$"], [0])),
        ],
        check: [
          q("Es gilt $v = \\frac{s}{t}$.", num("$s = 100\\,\\mathrm{m}$, $t = 20\\,\\mathrm{s}$. Wie groß ist $v$ in $\\mathrm{m/s}$?", "5", { wrong: ["2000", "0,2", "80"] })),
          q("Wer ist schneller?", ch("", ["ein Auto mit 72 km/h", "ein Gepard mit 25 m/s"], [1])),
          q("Eine Läuferin läuft 400 m in 50 s.", num("$v$ in $\\mathrm{m/s}$?", "8", { wrong: ["0,125", "20000", "450"] })),
        ],
      },
      {
        topic: "Dichte",
        homework: [
          q("Es gilt $\\rho = \\frac{m}{V}$. Ein Aluminiumwürfel hat $m = 270\\,\\mathrm{g}$ und $V = 100\\,\\mathrm{cm^3}$.",
            num("Dichte in $\\mathrm{g/cm^3}$?", "2,7", { wrong: ["27000", "0,37", "370"] })),
          q("Eisen hat die Dichte $\\rho = 7{,}9\\,\\mathrm{g/cm^3}$.", num("Masse von $10\\,\\mathrm{cm^3}$ Eisen in g?", "79", { wrong: ["0,79", "17,9", "1,27"] })),
          q("Was schwimmt in Wasser ($\\rho = 1\\,\\mathrm{g/cm^3}$)?",
            ch("", ["Holz ($0{,}6\\,\\mathrm{g/cm^3}$)", "Eis ($0{,}92\\,\\mathrm{g/cm^3}$)", "Eisen ($7{,}9\\,\\mathrm{g/cm^3}$)", "Gold ($19{,}3\\,\\mathrm{g/cm^3}$)"], [0, 1], { points: 2 })),
        ],
        check: [
          q("Welche Einheit hat die Dichte?", ch("", ["$\\mathrm{g/cm^3}$", "$\\mathrm{g \\cdot cm^3}$", "$\\mathrm{cm^3/g}$"], [0])),
          q("Ein Stein hat $m = 50\\,\\mathrm{g}$ und $V = 25\\,\\mathrm{cm^3}$.", num("$\\rho$ in $\\mathrm{g/cm^3}$?", "2", { wrong: ["1250", "0,5", "75"] })),
        ],
      },
      {
        topic: "Ohmsches Gesetz",
        homework: [
          q("Es gilt $U = R \\cdot I$. An einem Widerstand von $R = 20\\,\\Omega$ fließen $I = 0{,}5\\,\\mathrm{A}$.", num("Spannung in V?", "10", { wrong: ["40", "20,5", "0,025"] })),
          q("Durch eine Lampe an $U = 230\\,\\mathrm{V}$ fließen $I = 0{,}1\\,\\mathrm{A}$.", num("Widerstand in $\\Omega$?", "2300", { wrong: ["23", "230,1", "0,00043"] })),
          q("Wie heißt die Einheit des Widerstands?", txt("", ["Ohm"], { wrong: ["Ampere", "Volt", "Om"] })),
          q("Die Spannung wird verdoppelt, der Widerstand bleibt gleich.",
            ch("Dann …", ["verdoppelt sich die Stromstärke", "halbiert sich die Stromstärke", "bleibt die Stromstärke gleich"], [0])),
        ],
        check: [
          q("$R = 100\\,\\Omega$, $U = 12\\,\\mathrm{V}$.", num("Stromstärke in A?", "0,12", { wrong: ["1200", "8,33", "12"] })),
          q("Wie lautet das Formelzeichen der Stromstärke? Achte auf Groß- und Kleinschreibung.", txt("", ["I"], { matchCase: true, wrong: ["A", "i", "U"] })),
        ],
      },
    ],
    extra: {
      title: "Einheiten – Extra",
      questions: [q("Wie viele Meter sind 1 km?", num("", "1000", { wrong: ["100", "10000"] })), q("Wie viele Sekunden hat eine Stunde?", num("", "3600", { wrong: ["60", "360"] }))],
    },
    draft: {
      title: "Energie – Einstieg",
      note: "Nach dem Ohmschen Gesetz.",
      questions: [
        q("In welcher Einheit misst man Energie?", ch("", ["Joule", "Watt", "Newton"], [0])),
        q("Ein Wasserkocher hat 2000 W und läuft 3 Minuten.", num("Energie in kJ?", "360")),
      ],
    },
  },
};

// Past years: one topic per subject, in grade 7 (2024/25) and grade 8 (2025/26).
const PAST_CONTENT = {
  7: {
    Mathe: {
      topic: "Prozentrechnung",
      homework: [
        q("Berechne 20 % von 150 €.", num("Ergebnis in €?", "30", { wrong: ["130", "3", "7,5"] })),
        q("Ein Fahrrad kostet 80 € und wird um 25 % reduziert.", num("Neuer Preis in €?", "60", { wrong: ["55", "20", "100"] })),
        q("In einer Klasse mit 25 Kindern fahren 15 mit dem Bus.", num("Wie viel Prozent sind das?", "60", { wrong: ["15", "40", "37,5"] })),
      ],
      check: [
        q("Wie nennt man die Größe, von der die Prozente berechnet werden?", ch("", ["Grundwert", "Prozentwert", "Prozentsatz"], [0])),
        q("3 von 12 Aufgaben sind falsch.", num("Wie viel Prozent sind falsch?", "25", { wrong: ["3", "36", "4"] })),
      ],
    },
    Chemie: {
      topic: "Stoffe und ihre Eigenschaften",
      homework: [
        q("Bei welcher Temperatur siedet Wasser (auf Meereshöhe)?", num("Temperatur in °C?", "100", { wrong: ["0", "90", "212"] })),
        q("Welche Stoffe sind Metalle?", ch("", ["Eisen", "Kupfer", "Schwefel", "Holz"], [0, 1], { points: 2 })),
        q("Wie heißt der Übergang von fest zu flüssig?", txt("", ["Schmelzen"], { wrong: ["Verdampfen", "Erstarren", "Schmelzten"] })),
      ],
      check: [
        q("Wie viele Aggregatzustände unterscheidet man in der Schule?", num("", "3", { wrong: ["2", "4"] })),
        q("Leitet Kupfer den elektrischen Strom?", ch("", ["ja", "nein"], [0])),
      ],
    },
    Deutsch: {
      topic: "Wortarten",
      homework: [
        q("Welche Wörter sind Nomen?", ch("", ["Hund", "laufen", "Freundschaft", "schnell"], [0, 2], { points: 2 })),
        q("„Er läuft schnell.“", txt("Welche Wortart ist „schnell“?", ["Adjektiv"], { wrong: ["Adverb", "Verb", "Adjecktiv"] })),
        q("Wie lautet der Plural von „Baum“?", txt("", ["Bäume"], { wrong: ["Baume", "Bäumen", "Baums"] })),
      ],
      check: [
        q("„Wir spielen im Garten.“", txt("Welche Wortart ist „spielen“?", ["Verb"], { wrong: ["Nomen", "Adjektiv"] })),
        q("Welches Wort ist ein Artikel?", ch("", ["die", "und", "auf"], [0])),
      ],
    },
    Englisch: {
      topic: "Simple past",
      homework: [
        q("Simple past of „go“?", txt("", ["went"], { wrong: ["goed", "gone", "wented"] })),
        q("Simple past of „buy“?", txt("", ["bought"], { wrong: ["buyed", "brought", "bougth"] })),
        q("Yesterday I ___ (play) football.", txt("", ["played"], { wrong: ["play", "plaied", "have played"] })),
      ],
      check: [
        q("Simple past of „see“?", txt("", ["saw"], { wrong: ["seen", "have seen", "seed"] })),
        q("Which sentence is correct?", ch("", ["She didn't come.", "She didn't came.", "She don't came."], [0])),
      ],
    },
    Physik: {
      topic: "Licht",
      homework: [
        q("Wie schnell ist Licht ungefähr (in km/s)?", num("", "300000", { wrong: ["300", "3000", "340"] })),
        q("Ein Lichtstrahl trifft unter 30° auf einen Spiegel.", num("Reflexionswinkel in Grad?", "30", { wrong: ["60", "150", "90"] })),
        q("Was entsteht hinter einem Gegenstand, der Licht nicht durchlässt?", txt("", ["Schatten", "ein Schatten"], { wrong: ["Spiegelbild", "Schaten"] })),
      ],
      check: [
        q("Licht breitet sich in Luft …", ch("", ["geradlinig aus", "in Kurven aus", "nur nach oben aus"], [0])),
        q("Welche Körper sind Lichtquellen?", ch("", ["die Sonne", "der Mond", "eine Kerze"], [0, 2])),
      ],
    },
  },
  8: {
    Mathe: {
      topic: "Lineare Funktionen",
      homework: [
        q("Gegeben ist $f(x) = 2x + 1$.", num("$f(3)$ = ?", "7", { wrong: ["6", "9", "5"] })),
        q("Gegeben ist $g(x) = -3x + 2$.", num("Steigung $m$?", "-3", { wrong: ["3", "2", "-2"] })),
        q("Eine Gerade geht durch $(0|1)$ und $(2|5)$.", num("Steigung $m$?", "2", { wrong: ["4", "0,5", "3"] })),
      ],
      check: [
        q("Gegeben ist $f(x) = 4x - 5$.", num("y-Achsenabschnitt?", "-5", { wrong: ["5", "4", "-4"] })),
        q("Welche Funktionen sind linear?", ch("", ["$f(x) = 3x$", "$f(x) = x^2$", "$f(x) = -x + 7$"], [0, 2])),
      ],
    },
    Chemie: {
      topic: "Chemische Reaktionen",
      homework: [
        q("Woran erkennt man eine chemische Reaktion?", ch("", ["neue Stoffe entstehen", "Energie wird umgesetzt", "der Stoff wird nur zerkleinert"], [0, 1], { points: 2 })),
        q("Wie heißen die Stoffe, die bei einer Reaktion entstehen?", txt("", ["Produkte"], { wrong: ["Edukte", "Produckte"] })),
        q("10 g Eisen reagieren vollständig mit 5,7 g Schwefel: $\\ce{Fe + S -> FeS}$.", num("Masse des Eisensulfids in g?", "15,7", { wrong: ["4,3", "10", "57"] })),
      ],
      check: [
        q("Bei einer Reaktion bleibt die Gesamtmasse …", ch("", ["gleich", "größer", "kleiner"], [0])),
        q("Wie heißen die Ausgangsstoffe einer Reaktion?", txt("", ["Edukte"], { wrong: ["Produkte", "Edukt"] })),
      ],
    },
    Deutsch: {
      topic: "Kommasetzung",
      homework: [
        q("Ich hoffe, ___ du morgen kommst.", txt("das oder dass?", ["dass"], { wrong: ["das"] })),
        q("Welcher Satz ist richtig?", ch("", ["Ich weiß, dass er kommt.", "Ich weiß dass, er kommt.", "Ich weiß dass er kommt."], [0])),
        q("Das Buch, ___ auf dem Tisch liegt, gehört mir.", txt("das oder dass?", ["das"], { wrong: ["dass"] })),
      ],
      check: [
        q("Vor welchen Wörtern steht meist ein Komma?", ch("", ["weil", "dass", "und"], [0, 1])),
        q("Er sagt, ___ es regnet.", txt("das oder dass?", ["dass"], { wrong: ["das"] })),
      ],
    },
    Englisch: {
      topic: "Present perfect",
      homework: [
        q("I have already ___ (finish) my homework.", txt("", ["finished"], { wrong: ["finish", "finishd", "finishing"] })),
        q("I have lived here ___ 2019.", ch("", ["since", "for", "ago"], [0])),
        q("Past participle of „write“?", txt("", ["written"], { wrong: ["wrote", "writed", "writen"] })),
      ],
      check: [
        q("She has been in London ___ three weeks.", ch("", ["for", "since", "ago"], [0])),
        q("Past participle of „go“?", txt("", ["gone"], { wrong: ["went", "goed"] })),
      ],
    },
    Physik: {
      topic: "Geschwindigkeit",
      homework: [
        q("Es gilt $v = \\frac{s}{t}$. Ein Läufer schafft $s = 100\\,\\mathrm{m}$ in $t = 20\\,\\mathrm{s}$.", num("Geschwindigkeit in $\\mathrm{m/s}$?", "5", { wrong: ["2000", "0,2", "80"] })),
        q("Ein Auto fährt 72 km/h.", num("Wie viele m/s sind das?", "20", { wrong: ["72", "259,2", "7,2"] })),
        q("Ein Zug fährt 2 Stunden lang mit 90 km/h.", num("Strecke in km?", "180", { wrong: ["45", "92", "90"] })),
      ],
      check: [
        q("Welche Einheit hat die Geschwindigkeit?", ch("", ["$\\mathrm{m/s}$", "$\\mathrm{m \\cdot s}$", "$\\mathrm{s/m}$"], [0])),
        q("Ein Radfahrer fährt 30 km in 2 h.", num("Geschwindigkeit in km/h?", "15", { wrong: ["60", "32", "28"] })),
      ],
    },
  },
};

// --- people ------------------------------------------------------------------------
const students = []; // {uid, name, email, cls, ability, diligence}
{
  const used = new Set(Object.values(PERSONA_STUDENTS));
  let n = 0;
  for (const c of CLASSES) {
    for (let i = 0; i < c.size; i++) {
      n++;
      let name = i === 0 ? PERSONA_STUDENTS[c.name] : null;
      while (!name || (i > 0 && used.has(name))) name = `${FIRST[(n * 7 + i * 3) % FIRST.length]} ${LAST[(n * 11 + i * 5) % LAST.length]}`;
      used.add(name);
      // a class user name as the app makes them: letters, then 4 digits (here 9, the
      // class 1-3, the seat 01-15: mia9101 is the first in 9A)
      const base = name.split(" ")[0].toLowerCase().normalize("NFKD").replace(/[^a-z]/g, "").slice(0, 10);
      const login = `${base}9${CLASSES.indexOf(c) + 1}${String(i + 1).padStart(2, "0")}`;
      let ability = clamp(0.45 + rnd() * 0.5, 0.35, 0.95);
      let diligence = clamp(0.6 + rnd() * 0.4, 0.5, 1);
      if (i === 0) [ability, diligence] = c.name === "9A" ? [0.93, 0.98] : c.name === "9B" ? [0.7, 0.85] : [0.42, 0.62];
      // in every class a student who rarely does homework, and one who struggles
      if (i === c.size - 1) diligence = 0.25;
      if (i === c.size - 2) ability = 0.3;
      students.push({
        uid: `52000000-0000-0000-0000-${String(n).padStart(12, "0")}`,
        name,
        email: `${login}@students.mindswipe`,
        cls: c.name,
        ability,
        diligence,
        // the school years they were in this class; the last one in 9B is new
        years: c.name === "9B" && i === c.size - 1 ? [YEAR] : ALL_YEARS,
      });
    }
  }
  // left the school after 8C: only in the archived classes
  n++;
  students.push({
    uid: `52000000-0000-0000-0000-${String(n).padStart(12, "0")}`,
    name: "Lukas Brandt",
    email: "lukas9316@students.mindswipe",
    cls: "9C",
    ability: 0.6,
    diligence: 0.7,
    years: PAST_YEARS.map((y) => y.period),
  });
  const emails = students.map((s) => s.email);
  for (const [i, e] of emails.entries()) if (emails.indexOf(e) !== i) throw new Error("two students share " + e);
}

// --- made-up answers ---------------------------------------------------------------------
/** How one student answers one part: right or wrong, written their way. */
function answer(part, s) {
  const p = clamp(s.ability - ((part.points ?? 1) - 1) * 0.08 + (rnd() - 0.5) * 0.2, 0.05, 0.98);
  const right = chance(p);
  if (part.type === "choice") {
    if (right) return { choices: part.correct.map((i) => `c${i + 1}`) };
    const n = part.choices.length;
    let got;
    do {
      got = [...Array(n).keys()].filter(() => chance(0.4));
      if (got.length === 0) got = [Math.floor(rnd() * n)];
    } while (got.length === part.correct.length && got.every((i) => part.correct.includes(i)));
    return { choices: got.map((i) => `c${i + 1}`) };
  }
  if (part.type === "number") {
    if (right) {
      const v = part.key.value;
      return { value: v.includes(",") && chance(0.3) ? v.replace(",", ".") : v };
    }
    return { value: part.wrong?.length ? pick(part.wrong) : String(Number(part.key.value.replace(",", ".")) + 1).replace(".", ",") };
  }
  // text
  if (right) {
    const a = part.key.accepted[0];
    return { value: !part.key.match_case && chance(0.3) ? (chance(0.5) ? a.toLowerCase() : a[0].toUpperCase() + a.slice(1)) : a };
  }
  return { value: part.wrong?.length ? pick(part.wrong) : part.key.accepted[0].slice(0, -1) };
}

// --- SQL -------------------------------------------------------------------------------
const out = [];
const sql = (s) => out.push(s);
const lit = (s) => (s == null ? "null" : `'${String(s).replace(/'/g, "''")}'`);
// "$" goes in as $ (jsonb decodes it), so maths like $j$ cannot end the quote.
const json = (v) => `$j$${JSON.stringify(v).replaceAll("$", "\\u0024")}$j$::jsonb`;
const asUser = (uid) => sql(`select set_config('request.jwt.claims', '{"sub":"${uid}","role":"authenticated"}', true) \\g /dev/null`);

sql(`-- School 1 demo, generated by supabase/seed/school1.mjs for week 1 = ${week1} (loaded ${nowL}).
\\set ON_ERROR_STOP on
begin;
set local timezone = 'Europe/Berlin';
set local client_min_messages = warning;
\\o /dev/null

-- Everything goes: all app data, all accounts, the old demo snapshot.
do $$ begin
    execute (select 'truncate table ' || string_agg(format('public.%I', tablename), ', ') || ' restart identity cascade'
             from pg_tables where schemaname = 'public');
end $$;
delete from auth.users;
drop schema if exists demo cascade;

-- Tenant 1 is where anonymous visitors belong (frontend/src/auth.ts); it stays empty.
insert into public.tenant (id, kind, name, slug) overriding system value
values (1, 'public', 'Public Network', 'public'), (2, 'paid', 'School 1', 'school1');
select setval(pg_get_serial_sequence('public.tenant', 'id'), 2) \\g /dev/null
insert into public.tenant_config (tenant_id, plan, flags) values
    (1, 'free', '{"ads": true, "advanced": false, "authoring": false, "provider_analytics": true, "monitoring_dashboard": false}'),
    (2, 'paid', '{"ads": false, "advanced": false, "authoring": false, "classroom": true, "provider_analytics": false, "monitoring_dashboard": false}');

-- An account that signs in with email and password.
create function pg_temp.account(uid uuid, mail text, name text, r public.app_role, class_login boolean)
returns void language plpgsql as $$
begin
    insert into auth.users (
        instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at,
        raw_app_meta_data, raw_user_meta_data, is_anonymous,
        confirmation_token, recovery_token, email_change_token_new, email_change,
        email_change_token_current, phone_change, phone_change_token, reauthentication_token
    ) values (
        '00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', mail,
        extensions.crypt('${PASSWORD}', extensions.gen_salt('bf', 6)), now(), now(), now(),
        jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email'))
            || case when class_login then '{"class_login": true}'::jsonb else '{}'::jsonb end,
        '{}'::jsonb, false, '', '', '', '', '', '', '', ''
    );
    insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
    values (uid::text, uid, jsonb_build_object('sub', uid::text, 'email', mail, 'email_verified', true), 'email', now(), now());
    insert into public.membership (user_id, tenant_id, role, display_name) values (uid, 2, r, name);
end;
$$;

-- What was made, by name: set:…, task:…, group:…
create temp table made (k text primary key, v bigint);
create function pg_temp.keep(k text, v bigint) returns void language sql as $$ insert into made values (k, v) $$;
create function pg_temp.id(key text) returns bigint language sql as $$ select v from made where k = key $$;
`);

sql("-- teachers and students");
for (const t of TEACHERS) sql(`select pg_temp.account(${lit(t.uid)}, ${lit(t.email)}, ${lit(t.name)}, 'teacher', false);`);
for (const s of students) sql(`select pg_temp.account(${lit(s.uid)}, ${lit(s.email)}, ${lit(s.name)}, 'student', true);`);

/** A part as save_set() takes it. */
function partPayload(p) {
  const base = { prompt: p.prompt, answer_type: p.type, points: p.points ?? 1, solution: p.solution ?? "" };
  if (p.type === "choice")
    return { ...base, choices: p.choices.map((text, i) => ({ id: `c${i + 1}`, text })), key: { correct: p.correct.map((i) => `c${i + 1}`) } };
  return { ...base, choices: [], key: p.key };
}
function saveSet(key, teacher, subject, title, topic, tags, note, questions, made) {
  asUser(T[teacher].uid);
  const payload = {
    // the subject is the list's subject; the folder its topic
    tenant_id: 2, title, subject, folder: topic, description: note ?? "", tags,
    questions: questions.map((qq) => ({ text: qq.text, topic, parts: qq.parts.map(partPayload) })),
  };
  sql(`select pg_temp.keep('set:${key}', public.save_set(${json(payload)}));`);
  sql(`update public.question_set set created_at = ${ts(made)}, updated_at = ${ts(made)} where id = pg_temp.id('set:${key}');`);
}

const counts = { sets: 0, tasks: 0, answers: 0 };

/** Hand a list to a class and write the answers given by now. kind: homework,
 *  check (in class) or extra (no due date). */
function handOut(setKey, tkey, teacher, cls, kind, starts, due, questions) {
  asUser(T[teacher].uid);
  const dbKind = { homework: "homework", check: "in_class", extra: "extra" }[kind];
  sql(`select pg_temp.keep('task:${tkey}', public.create_task(pg_temp.id('set:${setKey}'), pg_temp.id('group:${cls.name}'), '${dbKind}', null, ${ts(starts)}, ${due ? ts(due) : "null"}));`);
  sql(`update public.task set created_at = ${ts(fromMin(toMin(starts) - 5))} where id = pg_temp.id('task:${tkey}');`);
  counts.tasks++;
  if (!isPast(starts)) return; // later this week: upcoming, no answers yet

  const closed = due != null && isPast(due);
  const end = closed ? due : nowL;
  // homework: how much of the time to the deadline has gone by
  const share = kind === "homework" ? clamp((toMin(end) - toMin(starts)) / (toMin(due) - toMin(starts)), 0, 1) : 1;
  const rows = [];
  for (const s of cls.members) {
    // in class: present or not; homework: done by now or not (keener students
    // earlier); extra: only some bother
    const does =
      kind === "check" ? chance(0.93)
      : kind === "extra" ? chance(s.diligence * 0.45)
      : chance(s.diligence * (closed ? 1 : clamp(share * 1.4 * s.diligence, 0, 1)));
    if (!does) continue;
    const when = kind === "check" ? between(fromMin(toMin(starts) + 4), fromMin(toMin(due) - 2)) : between(starts, end);
    const partial = kind !== "check" && chance(0.12);
    questions.forEach((qq, qi) =>
      qq.parts.forEach((part, pi) => {
        if (partial && qi === questions.length - 1) return; // ran out of time on the last one
        rows.push({ u: s.uid, l: `${qi + 1}${"abcdefgh"[pi]}`, r: answer(part, s), at: fromMin(toMin(when) + qi * 2 + pi) });
      })
    );
  }
  if (rows.length) {
    counts.answers += rows.length;
    sql(`insert into public.task_answer (task_id, part_id, user_id, response, created_at)
select k.task_id, k.part_id, a.u, a.r, (a.at || ' Europe/Berlin')::timestamptz
from jsonb_to_recordset(${json(rows)}) as a(u uuid, l text, r jsonb, at text)
join public.task_key k on k.task_id = pg_temp.id('task:${tkey}') and k.label = a.l;`);
  }
}

const startOfYear = at(-7, "10:00");
/** A class in one school year: the homeroom teacher, every subject's teacher,
 *  the students of that year. `previous`: the group it continues. */
function makeGroup(name, period, homeroom, members, created, previous) {
  sql(`with g as (insert into public.learning_group (tenant_id, kind, name, period, previous_id, created_at)
    values (2, 'class', '${name}', '${period}', ${previous ? `pg_temp.id('group:${previous}')` : "null"}, ${ts(created)}) returning id)
select pg_temp.keep('group:${name}', id) from g;`);
  for (const t of TEACHERS) {
    const subjects = Object.entries(SUBJECTS).filter(([, v]) => v.teacher === t.key).map(([k]) => lit(k));
    sql(`insert into public.group_member (group_id, user_id, role, subjects) values (pg_temp.id('group:${name}'), ${lit(t.uid)}, '${homeroom === t.key ? "homeroom" : "teacher"}', array[${subjects.join(", ")}]);`);
  }
  sql(`insert into public.group_member (group_id, user_id, role) values\n` +
    members.map((s) => `    (pg_temp.id('group:${name}'), ${lit(s.uid)}, 'student')`).join(",\n") + ";");
}
const membersOf = (cls, period) => students.filter((s) => s.cls === cls && s.years.includes(period));

// Past years: the classes, one topic per subject (a homework and a
// Lernkontrolle), the answers, then archived the way "New school year" does it
// (students can still look at their closed lists).
for (const y of PAST_YEARS) {
  const back = (l) => fromMin(toMin(l) - y.weeksBack * 7 * 1440);
  sql(`\n-- ${y.period}: classes ${CLASSES.map((c) => y.grade + c.name.slice(1)).join(", ")}`);
  const prev = PAST_YEARS[PAST_YEARS.indexOf(y) - 1];
  const groups = CLASSES.map((c) => {
    const name = y.grade + c.name.slice(1);
    const g = { name, lesson: c.lesson, members: membersOf(c.name, y.period) };
    makeGroup(name, y.period, c.homeroom, g.members, back(startOfYear), prev ? prev.grade + c.name.slice(1) : null);
    return g;
  });
  for (const [subject, { teacher, day }] of Object.entries(SUBJECTS)) {
    const tp = PAST_CONTENT[y.grade][subject];
    // in week 10 of that year, homework due a week later
    const lessonDay = 9 * 7 + day;
    for (const kind of ["homework", "check"]) {
      const key = `${subject}:${y.period}:${kind}`;
      saveSet(key, teacher, subject, `${tp.topic} – ${kind === "homework" ? "Hausaufgabe" : "Lernkontrolle"}`, tp.topic,
        [y.period, kind === "homework" ? "Hausaufgabe" : "Lernkontrolle"], null, tp[kind], back(at(lessonDay - 3, "19:30")));
      counts.sets++;
      for (const g of groups) {
        const lessonStart = back(at(lessonDay, g.lesson));
        const starts = fromMin(toMin(lessonStart) + (kind === "check" ? 10 : 45));
        const due = kind === "check" ? fromMin(toMin(lessonStart) + 40) : back(at(lessonDay + 7, "07:30"));
        handOut(key, `${key}:${g.name}`, teacher, g, kind, starts, due, tp[kind]);
      }
    }
  }
  // archived on the first day of the next school year
  const next = PAST_YEARS[PAST_YEARS.indexOf(y) + 1];
  const archived = next ? fromMin(toMin(startOfYear) - next.weeksBack * 7 * 1440) : startOfYear;
  sql(`update public.learning_group set archived_at = ${ts(archived)} where id in (${groups.map((g) => `pg_temp.id('group:${g.name}')`).join(", ")});`);
}

sql(`\n-- ${YEAR}: classes ${CLASSES.map((c) => c.name).join(", ")}`);
for (const c of CLASSES) {
  c.members = membersOf(c.name, YEAR);
  const last = PAST_YEARS[PAST_YEARS.length - 1];
  makeGroup(c.name, YEAR, c.homeroom, c.members, startOfYear, last.grade + c.name.slice(1));
}

for (const [subject, { teacher, day, homeworkDays }] of Object.entries(SUBJECTS)) {
  const content = CONTENT[subject];
  sql(`\n-- ${subject} (${T[teacher].name})`);
  content.topics.forEach((tp, wi) => {
    const week = wi + 1;
    const lessonDay = wi * 7 + day;
    for (const kind of ["homework", "check"]) {
      const title = `${tp.topic} – ${kind === "homework" ? "Hausaufgabe" : "Lernkontrolle"}`;
      const key = `${subject}:${week}:${kind}`;
      saveSet(key, teacher, subject, title, tp.topic, [`Woche ${week}`, kind === "homework" ? "Hausaufgabe" : "Lernkontrolle"],
        kind === "homework" && week === 1 ? "Aus dem Buch angepasst." : null, tp[kind], at(lessonDay - 3, "19:30"));
      counts.sets++;
      for (const c of CLASSES) {
        // in class: during the lesson, 30 minutes; homework: after it, due before a later lesson
        const lessonStart = at(lessonDay, c.lesson);
        const starts = fromMin(toMin(lessonStart) + (kind === "check" ? 10 : 45));
        const due = kind === "check" ? fromMin(toMin(lessonStart) + 40) : at(lessonDay + homeworkDays[wi], "07:30");
        handOut(key, `${key}:${c.name}`, teacher, c, kind, starts, due, tp[kind]);
      }
    }
  });

  // an extra list without a due date, handed out after the week 2 lesson
  const x = content.extra;
  saveSet(`${subject}:extra`, teacher, subject, x.title, "Wiederholung", ["Woche 2", "Extra"], null, x.questions, at(7 + day - 1, "18:00"));
  counts.sets++;
  for (const c of CLASSES)
    handOut(`${subject}:extra`, `${subject}:extra:${c.name}`, teacher, c, "extra", fromMin(toMin(at(7 + day, c.lesson)) + 50), null, x.questions);

  // a list the teacher has not handed out
  const d = content.draft;
  saveSet(`${subject}:draft`, teacher, subject, d.title, "Vorbereitung", ["Entwurf"], d.note, d.questions, at(14 + day, "20:15"));
  counts.sets++;
}

sql(`
\\o
select 'School 1: ' || (select count(*) from public.membership where tenant_id = 2) || ' people, '
       || (select count(*) from public.question_set) || ' lists, '
       || (select count(*) from public.task) || ' handed out, '
       || (select count(*) from public.task_answer) || ' answers' as loaded;
commit;`);

process.stdout.write(out.join("\n") + "\n");
process.stderr.write(
  `School 1, week 1 = ${week1}, now ${nowL}: ${students.length} students, ${counts.sets} lists, ${counts.tasks} hand-outs, ${counts.answers} answers\n` +
  `Personas: ${TEACHERS.map((t) => t.email).join(", ")}, ` +
  students.filter((s) => Object.values(PERSONA_STUDENTS).includes(s.name)).map((s) => s.email).join(", ") + "\n"
);
