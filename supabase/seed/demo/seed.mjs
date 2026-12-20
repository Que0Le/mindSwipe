// Two demo lists that show what a card can hold (School 1, tenant 2):
//
//   "Demo: Was eine Karte kann" (Frau Weber, Mathe): every answer type,
//   maths, chemistry, code, pictures in the text and as choices, audio, reveal
//   cards. Public, so it is in Explore for everyone. Reveal cards can't be
//   handed out, so this list is for practice only.
//
//   "Listening and pictures" (Mr. Clarke, Englisch): five recordings and two
//   pictures, handed out to 9A as homework, due in a week.
//
// It talks to the API as the two teachers, through the app's own calls:
// add_media() and a storage upload for each file, save_set(), create_task().
// Run it again and it updates the lists in place and reuses uploaded files
// (a file whose upload failed is uploaded again to its own path).
// It changes nothing else.
//
// The app has no call to make a list public, so the script writes that one
// line of SQL to stdout (its log goes to stderr); pipe it into psql:
//
//   node supabase/seed/demo/seed.mjs | ssh dev1-u26 'docker exec -i supabase-db psql -U postgres -d postgres'
//
// On the VPS: SUPABASE_URL=https://api… SUPABASE_KEY=sb_publishable_…
// PASSWORDS_FILE=… node supabase/seed/demo/seed.mjs | ssh vps… psql … (see ../passwords.mjs)
//
// The media are made offline by tools/ (Windows voices, see tools/README.md).
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { passwordFor } from "../passwords.mjs";

const require = createRequire(new URL("../../../frontend/package.json", import.meta.url));
const { createClient } = require("@supabase/supabase-js");

const URL_ = process.env.SUPABASE_URL ?? "http://192.168.178.38:8000";
const KEY = process.env.SUPABASE_KEY ?? "sb_publishable_rHnesNn-dlSSsTBgWd_ABe__3TvZMSL";
const TENANT = 2;
const CLASS_9A = 7;
const MEDIA = new URL("media/", import.meta.url);
const DURATIONS = JSON.parse(readFileSync(new URL("durations.json", MEDIA), "utf8"));
const S = String.raw;

// --- signing in and uploading ----------------------------------------------------
async function signIn(email, password) {
  const sb = createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`${email}: ${error.message}`);
  return sb;
}

/** Uploads media/<file> once per teacher (found again by its source text) and
 *  returns a token for the text: ![alt](media:<id>). */
async function mediaToken(sb, file, alt) {
  const source = `mindSwipe demo: ${file}`;
  const { data: had, error: e0 } = await sb.from("media").select("public_id, path").eq("source", source).limit(1);
  if (e0) throw e0;
  const bytes = readFileSync(new URL(file, MEDIA));
  const ext = file.split(".").pop();
  const audio = ext === "mp3";
  const type = audio ? "audio/mpeg" : "image/png";
  let id = had?.[0]?.public_id;
  if (id) {
    // uploaded before; if that upload failed, the row has no file: upload it now
    const there = await sb.storage.from("media").createSignedUrl(had[0].path, 60);
    if (there.error) {
      const up = await sb.storage.from("media").upload(had[0].path, bytes, { contentType: type });
      if (up.error) throw new Error(`${file} upload: ${up.error.message}`);
      log(`  uploaded ${file} again -> ${id}`);
    }
  } else {
    const size = audio ? {} : { p_width: bytes.readUInt32BE(16), p_height: bytes.readUInt32BE(20) };
    const { data, error } = await sb.rpc("add_media", {
      p_tenant: TENANT, p_kind: audio ? "audio" : "image", p_mime: type,
      p_bytes: bytes.length, p_duration_ms: audio ? DURATIONS[file] : null, p_ext: ext, p_source: source, ...size,
    });
    if (error) throw new Error(`${file}: ${error.message}`);
    const up = await sb.storage.from("media").upload(data.path, bytes, { contentType: type });
    if (up.error) throw new Error(`${file} upload: ${up.error.message}`);
    id = data.id;
    log(`  uploaded ${file} -> ${id}`);
  }
  return `![${alt}](media:${id})`;
}

/** Saves the list (in place, if this teacher has one of that title). */
async function saveList(sb, list) {
  const { data: had } = await sb.from("question_set").select("id").eq("title", list.title).limit(1);
  const payload = { ...list, tenant_id: TENANT, id: had?.[0]?.id ?? null };
  const { data: sid, error } = await sb.rpc("save_set", { p: payload });
  if (error) throw new Error(`${list.title}: ${error.message}`);
  return sid;
}

// --- parts, as save_set() takes them -----------------------------------------------
const num = (prompt, value, o = {}) => ({
  prompt, answer_type: "number", points: o.points ?? 1, solution: o.solution ?? "", choices: [],
  key: o.tol ? { value, tolerance: o.tol } : { value },
});
const txt = (prompt, accepted, o = {}) => ({
  prompt, answer_type: "text", points: o.points ?? 1, solution: o.solution ?? "", choices: [], key: { accepted },
});
const ch = (prompt, choices, correct, o = {}) => ({
  prompt, answer_type: "choice", points: o.points ?? 1, solution: o.solution ?? "",
  choices: choices.map((text, i) => ({ id: `c${i + 1}`, text })), key: { correct: correct.map((i) => `c${i + 1}`) },
});
const reveal = (solution) => ({ prompt: "", answer_type: "reveal", points: 0, solution, choices: [], key: {} });
const Q = (text, ...parts) => ({ text, parts });

// --- the lists ---------------------------------------------------------------------
async function featureList(sb) {
  const m = (file, alt) => mediaToken(sb, file, alt);
  const graphs = await Promise.all(["a", "b", "c", "d"].map((g) => m(`graph-${g}.png`, `Graph ${g.toUpperCase()}`)));
  return {
    title: "Demo: Was eine Karte kann",
    subject: "Mathe",
    folder: "Demo",
    tags: ["Demo"],
    description: "Alle Antwortarten, Formeln, Chemie, Code, Bilder, Audio und Merkkarten in einer Liste.",
    questions: [
      Q("Zahl als Antwort, mit Toleranz. Berechne ohne Taschenrechner so genau du kannst:",
        num(S`$\sqrt{2}$ auf zwei Nachkommastellen`, "1,41", { tol: "0,005",
          solution: S`$1{,}41^2 = 1{,}9881$ und $1{,}42^2 = 2{,}0164$, also $\sqrt{2} \approx 1{,}41$. Akzeptiert wird alles von $1{,}405$ bis $1{,}415$.` })),
      Q(S`Brüche gehen auch: $\dfrac{3}{4} + \dfrac{1}{6} = \;?$`,
        num("Als Bruch oder Dezimalzahl", "11/12", { tol: "0,001",
          solution: S`Hauptnenner 12: $\dfrac{9}{12} + \dfrac{2}{12} = \dfrac{11}{12} \approx 0{,}917$.` })),
      Q("Eine Antwort ankreuzen:",
        ch("Welche Zahl ist irrational?", [S`$\sqrt{16}$`, S`$0{,}\overline{3}$`, S`$\sqrt{5}$`, S`$-\dfrac{7}{2}$`], [2],
          { solution: S`$\sqrt{16} = 4$, $0{,}\overline{3} = \frac{1}{3}$ und $-\frac{7}{2}$ sind Brüche. $\sqrt{5}$ ist kein Bruch.` })),
      Q("Mehrere Antworten ankreuzen (2 Punkte, nur ganz richtig zählt):",
        ch(S`Welche Gleichungen haben die Lösung $x = 2$?`, [S`$3x - 1 = 5$`, S`$x^2 = 4$`, S`$\dfrac{x}{2} = 4$`, S`$(x - 2)(x + 7) = 0$`], [0, 1, 3],
          { points: 2, solution: S`Einsetzen: $3 \cdot 2 - 1 = 5$ ✓, $2^2 = 4$ ✓, $\frac{2}{2} = 1 \ne 4$, $(2 - 2) \cdot 9 = 0$ ✓.` })),
      Q("Text als Antwort:",
        txt("Wie heißt die längste Seite in einem rechtwinkligen Dreieck?", ["Hypotenuse", "die Hypotenuse"],
          { solution: "Die Hypotenuse liegt dem rechten Winkel gegenüber; die beiden anderen Seiten heißen Katheten." })),
      Q(S`Eine Rechnung über mehrere Zeilen. In welcher Zeile steckt der Fehler?
$$
\begin{aligned}
4(x - 3) &= 2x + 6 && \text{(1)} \\
4x - 3 &= 2x + 6 && \text{(2)} \\
2x &= 9 && \text{(3)} \\
x &= 4{,}5 && \text{(4)}
\end{aligned}
$$`,
        ch("", ["Zeile (2)", "Zeile (3)", "Zeile (4)", "Kein Fehler"], [0],
          { solution: S`Beim Ausmultiplizieren fehlt ein Faktor: $4(x - 3) = 4x - 12$. Richtig ist $x = 9$.` })),
      Q(S`Ein Gleichungssystem:
$$
\begin{cases}
x + y = 7 \\
x - y = 1
\end{cases}
$$`,
        num("$x$ = ?", "4", { solution: S`Addieren: $2x = 8$, also $x = 4$.` }),
        num("$y$ = ?", "3", { solution: S`$y = 7 - 4 = 3$.` })),
      Q(S`Eine Wertetabelle:
$$
\begin{array}{c|c|c|c|c}
x & 0 & 1 & 2 & 3 \\ \hline
y & 1 & 3 & 5 & 7
\end{array}
$$`,
        ch("Welche Funktion passt?", [S`$f(x) = 2x + 1$`, S`$f(x) = x + 1$`, S`$f(x) = x^2 + 1$`, S`$f(x) = 3x - 2$`], [0],
          { solution: S`Pro Schritt in $x$ wächst $y$ um 2, und bei $x = 0$ ist $y = 1$.` })),
      Q(`Ein Bild im Text.\n\n${await m("triangle.png", "Rechtwinkliges Dreieck mit den Katheten 6 cm und 8 cm")}`,
        num(S`Wie lang ist $x$ (in cm)?`, "10", { solution: S`$x^2 = 6^2 + 8^2 = 100$, also $x = 10\,\text{cm}$.` })),
      Q(`Lies am Graphen ab.\n\n${await m("parabola.png", "Graph einer nach oben geöffneten Parabel")}`,
        num("x-Koordinate des Scheitelpunkts?", "2"),
        num("y-Koordinate des Scheitelpunkts?", "-3", { solution: S`$S(2 \mid -3)$, also $f(x) = (x - 2)^2 - 3$.` })),
      Q(S`Bilder als Antworten. Welcher Graph gehört zu $f(x) = -(x - 1)^2 + 2$?`,
        ch("", graphs, [0],
          { solution: S`Minus vorne: nach unten geöffnet. Scheitelpunkt $S(1 \mid 2)$: rechts von der y-Achse, über der x-Achse. Das ist A.` })),
      Q(`Audio im Text. Hör zu und tippe die Zahl.\n\n${await m("number.mp3", "Eine Zahl auf Englisch")}`,
        num("Welche Zahl hörst du?", "4062", { solution: "Transkript: „Type the number you hear. Four thousand and sixty-two.“" })),
      Q(S`Chemie: $\ce{2H2 + O2 -> 2H2O}$`,
        num("Wie viele Wasserstoff-Atome stehen links?", "4", { solution: S`$\ce{2H2}$: zwei Moleküle mit je 2 Atomen, also 4.` }),
        ch("Welche Gleichung ist ausgeglichen?", [S`$\ce{CH4 + 2O2 -> CO2 + 2H2O}$`, S`$\ce{CH4 + O2 -> CO2 + H2O}$`, S`$\ce{CH4 + 2O2 -> CO2 + H2O}$`], [0],
          { solution: S`Links und rechts je 1 C, 4 H und 4 O.` })),
      Q(S`Physik mit Einheiten: Ein Zug fährt $180\,\text{km}$ in $1{,}5\,\text{h}$. Es gilt $v = \dfrac{s}{t}$.`,
        num("Durchschnittsgeschwindigkeit in km/h?", "120", { solution: S`$v = \dfrac{180\,\text{km}}{1{,}5\,\text{h}} = 120\,\tfrac{\text{km}}{\text{h}}$.` })),
      Q("Code mit Zeilennummern und markierter Zeile. Was gibt das Programm aus?\n\n```java lines mark=4 title=Main.java\npublic class Main {\n    public static void main(String[] args) {\n        int x = 5;\n        x += x++ * 2;\n        System.out.println(x);\n    }\n}\n```",
        num("Ausgabe?", "15", { solution: "`x++` liefert 5 und erhöht danach; `x += …` rechnet aber mit dem alten `x`: `x = 5 + 5 * 2 = 15`." })),
      Q("Merkkarte: Die drei binomischen Formeln. Erst selbst überlegen, dann aufdecken.",
        reveal(S`$$
\begin{aligned}
(a + b)^2 &= a^2 + 2ab + b^2 \\
(a - b)^2 &= a^2 - 2ab + b^2 \\
(a + b)(a - b) &= a^2 - b^2
\end{aligned}
$$`)),
      Q("Merkkarte: Wie lautet die p-q-Formel?",
        reveal(S`Für $x^2 + px + q = 0$:
$$
x_{1,2} = -\frac{p}{2} \pm \sqrt{\left(\frac{p}{2}\right)^2 - q}
$$`)),
    ],
  };
}

async function englishList(sb) {
  const m = (file, alt) => mediaToken(sb, file, alt);
  return {
    title: "Listening and pictures",
    subject: "Englisch",
    folder: "Listening",
    tags: ["Listening", "Demo"],
    description: "Five short recordings and two pictures. Listen as often as you like.",
    questions: [
      Q(`At the station. Listen to the conversation.\n\n${await m("station.mp3", "At the station")}`,
        txt("Where does the woman want to go?", ["Brighton", "to Brighton"]),
        num("Which platform does the train leave from?", "7"),
        ch("When does the train leave?", ["10:15", "10:45", "10:54", "11:45"], [1]),
        num("How much is a single ticket (in £)?", "12,50"),
        ch("Where is the café?", ["opposite platform 6", "next to platform 7", "outside the station", "on the train"], [0], {
          solution: `Transcript:\n\n— Excuse me, could you tell me when the next train to Brighton leaves?\n\n— Certainly. The next one is at ten forty-five, from platform seven.\n\n— Platform seven, thank you. And how much is a single ticket?\n\n— A single is twelve pounds fifty. If you have a railcard, you get a third off.\n\n— I don't have one, unfortunately. Is there somewhere to get a coffee?\n\n— Yes, there's a café just opposite platform six. But don't take too long. You've only got about fifteen minutes.\n\n— Great. Thanks a lot!`,
        })),
      Q(`The weather forecast.\n\n${await m("weather.mp3", "Weather forecast for London")}`,
        ch("What will the weather be like in the morning?", ["sunny and warm", "cloudy with light rain", "snow", "clear and cold"], [1]),
        num("What is the highest temperature today (in °C)?", "14"),
        ch("What should people be careful about tomorrow morning?", ["ice on the roads", "strong wind", "fog", "heavy rain"], [0], {
          solution: "Transcript: “Good morning, and here is the weather for London today. It will start cloudy, with some light rain until about eleven o'clock. In the afternoon the sun will come out, and temperatures will reach fourteen degrees. Tonight it will be clear and cold, with temperatures falling to two degrees, so watch out for ice on the roads tomorrow morning.”",
        })),
      Q(`A message on Emma's phone.\n\n${await m("voicemail.mp3", "A voice message from Tom")}`,
        ch("When does the match start now?", ["at 2:00", "at 2:30", "at 3:30", "at 4:30"], [2]),
        txt("Where are they meeting? (two words)", ["sports centre", "the sports centre", "at the sports centre", "sports center", "the sports center", "at the sports center"]),
        txt("Which colour shirt should Emma bring?", ["blue", "the blue one", "her blue shirt", "a blue shirt", "blue shirt"], {
          solution: "Transcript: “Hi Emma, it's Tom. Listen, the football match on Saturday has been moved. It now starts at half past three, not at two. We're meeting at the sports centre on Park Road. Oh, and bring your blue shirt, not the red one. See you on Saturday!”",
        })),
      Q(`Which word do you hear?\n\n${await m("sheep.mp3", "One word, twice")}`,
        ch("", ["ship", "sheep", "shop", "cheap"], [1], { solution: "“sheep” /ʃiːp/: a long “ee” sound. “ship” /ʃɪp/ has a short “i”." })),
      Q(`Dictation: write the word you hear.\n\n${await m("dictation.mp3", "Dictation: one word")}`,
        txt("", ["accommodation"], { solution: "accommodation: double c and double m. “We need to find accommodation for the school trip.”" })),
      Q(`What time is it?\n\n${await m("clock.png", "A clock")}`,
        ch("", ["twenty past four", "twenty to five", "twenty past eight", "four to eight"], [1],
          { solution: "The short hand is between 4 and 5, the long hand on 8: 4:40, which is twenty to five." })),
      Q(`Look at the picture.\n\n${await m("room.png", "A room with a table, a ball and a cat")}`,
        ch("Where is the cat?", ["on the table", "under the table", "behind the table", "next to the door"], [1]),
        txt("Complete: The ball is ___ the table.", ["on"], { solution: "The cat is under the table; the ball is on the table." })),
    ],
  };
}

const log = (...a) => console.error(...a);

// --- run ---------------------------------------------------------------------------
const weber = await signIn("weber@school1.demo", passwordFor("weber@school1.demo"));
log("Frau Weber:");
const demoId = await saveList(weber, await featureList(weber));
console.log(`update public.question_set set visibility = 'public', published_at = coalesce(published_at, now()) where id = ${Number(demoId)};`);
log(`  "Demo: Was eine Karte kann" = set ${demoId}, made public by the SQL on stdout`);

const clarke = await signIn("clarke@school1.demo", passwordFor("clarke@school1.demo"));
log("Mr. Clarke:");
const engId = await saveList(clarke, await englishList(clarke));
const { data: tasks } = await clarke.from("task").select("id").eq("set_id", engId).eq("group_id", CLASS_9A);
if (tasks?.length) {
  log(`  "Listening and pictures" = set ${engId}; already handed out to 9A (task ${tasks[0].id}), left as it is`);
} else {
  const due = new Date(Date.now() + 7 * 864e5);
  due.setUTCHours(6, 30, 0, 0);
  const { data: tid, error } = await clarke.rpc("create_task", {
    p_set: engId, p_group: CLASS_9A, p_kind: "homework", p_title: "Listening and pictures",
    p_starts_at: new Date().toISOString(), p_due_at: due.toISOString(),
  });
  if (error) throw new Error(`handing out: ${error.message}`);
  log(`  "Listening and pictures" = set ${engId}, handed out to 9A as task ${tid}, due ${due.toISOString().slice(0, 10)}`);
}
