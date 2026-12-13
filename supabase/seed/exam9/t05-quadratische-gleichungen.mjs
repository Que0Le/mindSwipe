import { S, Q, num, ch, m } from "./lib.mjs";

export const topic = "Quadratische Gleichungen";

/** ax^2 + bx + c as LaTeX, e.g. "2x^2 - 8x - 10". */
function poly(a, b, c) {
  const term = (k, x, first) => {
    if (k === 0) return "";
    const sign = k < 0 ? (first ? "-" : " - ") : first ? "" : " + ";
    const abs = Math.abs(k);
    return sign + (abs === 1 && x ? "" : m(abs)) + x;
  };
  let s = term(a, "x^2", true);
  s += term(b, "x", !s);
  s += term(c, "", !s);
  return s;
}
/** The real solutions of ax^2 + bx + c = 0, smallest first. */
function roots(a, b, c) {
  const d = b * b - 4 * a * c;
  if (d < 0) return [];
  if (d === 0) return [-b / (2 * a)];
  return [(-b - Math.sqrt(d)) / (2 * a), (-b + Math.sqrt(d)) / (2 * a)].sort((x, y) => x - y);
}
const pq = (a, b, c) => {
  const p = b / a, q = c / a;
  return S`$x_{1,2} = -\dfrac{p}{2} \pm \sqrt{\left(\dfrac{p}{2}\right)^2 - q}$ mit $p = ${m(p)}$, $q = ${m(q)}$: $x_{1,2} = ${m(-p / 2)} \pm \sqrt{${m((p / 2) ** 2 - q)}}$`;
};

/** "Löse …" with both solutions asked; the coefficients give whole or nice numbers. */
function solve(lv, a, b, c, o = {}) {
  const [x1, x2] = roots(a, b, c);
  if (x2 === undefined) throw new Error(`${poly(a, b, c)} needs two solutions`);
  return Q(lv, S`Löse die Gleichung $${o.shown ?? poly(a, b, c)} = 0$.`,
    num("Kleinere Lösung?", x1, { wrong: [-x1, x2 + 1], solution: o.solution ?? pq(a, b, c) }),
    num("Größere Lösung?", x2, { wrong: [-x2, x1 - 1] }));
}

export default [
  solve("AB", 1, -7, 10),
  solve("AB", 1, 1, -12),
  solve("A", 1, -2, -24),
  solve("A", 2, -8, -10, { solution: S`Erst durch 2 teilen: $x^2 - 4x - 5 = 0$. Dann $(x - 5)(x + 1) = 0$.` }),
  solve("A", 1, 3, -10),
  solve("A", 0.5, -2, -6, { solution: S`Mit 2 multiplizieren: $x^2 - 4x - 12 = 0$, also $(x - 6)(x + 2) = 0$.` }),
  solve("A", 2, 3, -2, { solution: S`$x^2 + 1{,}5x - 1 = 0$: $x = -0{,}75 \pm \sqrt{0{,}5625 + 1} = -0{,}75 \pm 1{,}25$` }),
  Q("A", S`Löse die Gleichung $x^2 - 4x + 1 = 0$. Runde auf zwei Nachkommastellen.`,
    num("Kleinere Lösung?", 2 - Math.sqrt(3), { dp: 2, wrong: [-0.27, 1], solution: S`$x = 2 \pm \sqrt{4 - 1} = 2 \pm \sqrt{3}$, also $x_1 \approx 0{,}27$ und $x_2 \approx 3{,}73$.` }),
    num("Größere Lösung?", 2 + Math.sqrt(3), { dp: 2, wrong: [5, 3.7] })),
  Q("AB", S`Löse die Gleichung $x^2 - 5x = 0$.`,
    num("Kleinere Lösung?", 0, { wrong: [-5], solution: S`Ausklammern: $x(x - 5) = 0$, also $x = 0$ oder $x = 5$. Nicht durch $x$ teilen, sonst geht $x = 0$ verloren.` }),
    num("Größere Lösung?", 5, { wrong: [-5, 25] })),
  Q("A", S`Löse die Gleichung $(x - 4)^2 = 9$.`,
    num("Kleinere Lösung?", 1, { wrong: [-3, -1], solution: S`$x - 4 = \pm 3$, also $x = 1$ oder $x = 7$.` }),
    num("Größere Lösung?", 7, { wrong: [13, 3] })),
  Q("A", S`Löse die Gleichung $(2x - 1)^2 = 25$.`,
    num("Kleinere Lösung?", -2, { wrong: [-3, 2], solution: S`$2x - 1 = \pm 5$, also $2x = 6$ oder $2x = -4$: $x = 3$ oder $x = -2$.` }),
    num("Größere Lösung?", 3, { wrong: [13, 2.5] })),
  Q("AB", S`Löse die Gleichung $3x^2 - 27 = 0$.`,
    num("Positive Lösung?", 3, { wrong: [9, 4.5], solution: S`$3x^2 = 27 \Rightarrow x^2 = 9 \Rightarrow x = \pm 3$` })),
  Q("A", S`Löse die Gleichung $3x^2 - 12x + 12 = 0$.`,
    ch("Wie viele Lösungen hat sie?", ["genau eine", "keine", "zwei"], 0, { solution: S`Durch 3: $x^2 - 4x + 4 = (x - 2)^2 = 0$.` }),
    num("Lösung?", 2, { wrong: [-2, 4] })),
  Q("A", S`Wie viele Lösungen haben die Gleichungen?`,
    ch(S`$x^2 + 2x + 5 = 0$`, ["keine", "eine", "zwei"], 0, { solution: S`$D = 1 - 5 = -4 < 0$` }),
    ch(S`$x^2 - 10x + 25 = 0$`, ["keine", "eine", "zwei"], 1, { solution: S`$(x - 5)^2 = 0$, $D = 0$` }),
    ch(S`$x^2 - 3x - 1 = 0$`, ["keine", "eine", "zwei"], 2, { solution: S`$D = 2{,}25 + 1 > 0$` })),
  Q("A", S`Das Produkt zweier aufeinanderfolgender natürlicher Zahlen ist 156.`,
    num("Wie heißt die kleinere Zahl?", 12, { wrong: [13, 78], solution: S`$n(n + 1) = 156 \Rightarrow n^2 + n - 156 = 0 \Rightarrow (n - 12)(n + 13) = 0$. Natürlich ist nur $n = 12$.` })),
  Q("AB", S`Ein Rechteck ist 4 m länger als breit und hat $60\,\mathrm{m^2}$ Fläche.`,
    num("Breite in m?", 6, { wrong: [10, 15], solution: S`$x(x + 4) = 60 \Rightarrow x^2 + 4x - 60 = 0 \Rightarrow (x + 10)(x - 6) = 0$, also $x = 6$.` }),
    num("Länge in m?", 10, { wrong: [6, 14] })),
  Q("A", S`Verlängert man die Seiten eines Quadrats um je 3 cm, so wird seine Fläche viermal so groß.`,
    num("Wie lang war eine Seite am Anfang (in cm)?", 3, { points: 2, wrong: [1, 6, 1.5], solution: S`$(a + 3)^2 = 4a^2 \Rightarrow a + 3 = 2a$ (Seiten sind positiv) $\Rightarrow a = 3$` })),
  Q("A", S`Ein Bild ist 20 cm breit und 30 cm hoch. Es bekommt rundherum einen Rahmen mit überall gleicher Breite $x$. Mit Rahmen ist es $1200\,\mathrm{cm^2}$ groß.`,
    num("Wie breit ist der Rahmen (in cm)?", 5, {
      points: 2, wrong: [10, 2.5], solution: S`$(20 + 2x)(30 + 2x) = 1200 \Rightarrow 4x^2 + 100x - 600 = 0 \Rightarrow x^2 + 25x - 150 = 0 \Rightarrow (x + 30)(x - 5) = 0$` })),
  Q("A", S`Faustformel für den Anhalteweg eines Autos: $s = \dfrac{v^2}{100} + 0{,}3v$ ($v$ in km/h, $s$ in m).`,
    num("Wie lang ist der Anhalteweg bei 50 km/h (in m)?", 2500 / 100 + 15, { wrong: [25, 15], solution: S`$\dfrac{2500}{100} + 15 = 25 + 15 = 40$` }),
    num("Bei welcher Geschwindigkeit ist der Anhalteweg 70 m (in km/h)?", 70, {
      points: 2, wrong: [50, 100], solution: S`$\dfrac{v^2}{100} + 0{,}3v = 70 \Rightarrow v^2 + 30v - 7000 = 0 \Rightarrow v = -15 + \sqrt{225 + 7000} = -15 + 85 = 70$` })),
  Q("A", S`Ein Stein wird von einem Turm geworfen: $h(t) = -5t^2 + 10t + 15$ (Höhe in m nach $t$ Sekunden).`,
    num("Nach wie vielen Sekunden schlägt er auf dem Boden auf?", 3, { wrong: [1, 15, -1], solution: S`$-5t^2 + 10t + 15 = 0 \Rightarrow t^2 - 2t - 3 = 0 \Rightarrow (t - 3)(t + 1) = 0$. Die Zeit ist positiv: $t = 3$.` })),
  Q("A", S`Für welche positive Zahl $k$ hat $x^2 + kx + 9 = 0$ genau eine Lösung?`,
    num("$k$ = ?", 6, { wrong: [3, 9, 18], solution: S`Genau eine Lösung, wenn $\left(\dfrac{k}{2}\right)^2 = 9$, also $\dfrac{k}{2} = 3$ und $k = 6$. Dann ist $x^2 + 6x + 9 = (x + 3)^2$.` })),
  Q("A", S`Die Gleichung $x^2 + px + q = 0$ hat die Lösungen $3$ und $-5$.`,
    num("$p$ = ?", 2, { wrong: [-2, 8], solution: S`$(x - 3)(x + 5) = x^2 + 2x - 15$ (Satz von Vieta: $p = -(x_1 + x_2)$, $q = x_1 \cdot x_2$)` }),
    num("$q$ = ?", -15, { wrong: [15, -2] })),
  Q("A", S`Löse die Gleichung $x + \dfrac{6}{x} = 5$ (mit $x \neq 0$).`,
    num("Kleinere Lösung?", 2, { wrong: [1, -2], solution: S`Mit $x$ multiplizieren: $x^2 + 6 = 5x \Rightarrow x^2 - 5x + 6 = 0 \Rightarrow (x - 2)(x - 3) = 0$` }),
    num("Größere Lösung?", 3, { wrong: [6, -3] })),
  Q("A", S`Wie viele Lösungen hat $x^4 - 13x^2 + 36 = 0$?`,
    ch("", ["vier", "zwei", "eine", "keine"], 0, {
      points: 2, solution: S`Mit $z = x^2$: $z^2 - 13z + 36 = 0 \Rightarrow z = 4$ oder $z = 9$. Also $x = \pm 2$ und $x = \pm 3$.` })),
  Q("A", S`Ben löst $x^2 = 4x$ so: „Ich teile durch $x$ und erhalte $x = 4$.“ Was stimmt?`,
    ch("", ["Ben hat alles richtig gemacht.", S`Ben verliert die Lösung $x = 0$.`, S`Richtig ist nur $x = 2$.`, S`Die Gleichung hat keine Lösung.`], 1, {
      solution: S`Durch $x$ teilen darf man nur, wenn $x \neq 0$. Richtig: $x^2 - 4x = 0 \Rightarrow x(x - 4) = 0$, also $x = 0$ oder $x = 4$.` })),
  Q("A", S`Welche Gleichung hat die Lösungen $1$ und $-6$?`,
    ch("", [S`$(x - 1)(x + 6) = 0$`, S`$(x + 1)(x - 6) = 0$`, S`$x^2 + 6 = 0$`, S`$(x - 1)(x - 6) = 0$`], 0, { solution: S`$x - 1 = 0$ bei $x = 1$, $x + 6 = 0$ bei $x = -6$.` })),
  Q("A", S`Ein rechtwinkliges Dreieck hat eine Kathete, die 2 cm länger ist als die andere. Die Hypotenuse ist 10 cm lang.`,
    num("Länge der kürzeren Kathete in cm?", 6, {
      points: 2, wrong: [8, 4], solution: S`$x^2 + (x + 2)^2 = 100 \Rightarrow 2x^2 + 4x - 96 = 0 \Rightarrow x^2 + 2x - 48 = 0 \Rightarrow (x + 8)(x - 6) = 0$` })),
  Q("A", S`Ein Rasen ($12\,\mathrm{m}$ mal $8\,\mathrm{m}$) bekommt an zwei aneinandergrenzenden Seiten einen gleich breiten Weg. Rasen und Weg zusammen sind dann $140\,\mathrm{m^2}$ groß.`,
    num("Wie breit ist der Weg (in m)?", 2, {
      points: 2, wrong: [4, 22], solution: S`$(12 + x)(8 + x) = 140 \Rightarrow x^2 + 20x + 96 = 140 \Rightarrow x^2 + 20x - 44 = 0 \Rightarrow (x + 22)(x - 2) = 0$` })),

  // 9B
  solve("B", 1, -5, 6),
  solve("B", 1, 2, -8),
  Q("B", S`Löse die Gleichung $x^2 = 49$.`,
    num("Positive Lösung?", 7, { wrong: [24.5, 49], solution: S`$7^2 = 49$` }),
    num("Negative Lösung?", -7, { wrong: [7, -24.5], solution: S`Auch $(-7)^2 = 49$.` })),
  Q("B", S`Löse die Gleichung $(x - 2)(x + 5) = 0$.`,
    num("Positive Lösung?", 2, { wrong: [-2, 5], solution: S`Ein Produkt ist 0, wenn ein Faktor 0 ist: $x - 2 = 0$ oder $x + 5 = 0$.` }),
    num("Negative Lösung?", -5, { wrong: [5, -2] })),
  Q("B", S`Für $x^2 + px + q = 0$ gilt die p-q-Formel. Was ist $p$ und $q$ bei $x^2 - 6x + 8 = 0$?`,
    num("$p$ = ?", -6, { wrong: [6, 1], solution: S`$p$ steht vor $x$, $q$ ist die Zahl ohne $x$.` }),
    num("$q$ = ?", 8, { wrong: [-8, -6] })),
  Q("B", S`Löse $x^2 - 6x + 8 = 0$ mit der p-q-Formel.`,
    num("Kleinere Lösung?", 2, { wrong: [-2, 4], solution: S`$x = 3 \pm \sqrt{9 - 8} = 3 \pm 1$` }),
    num("Größere Lösung?", 4, { wrong: [-4, 3] })),
  Q("B", S`Wie viele Lösungen hat $x^2 + 9 = 0$?`,
    ch("", ["keine", "eine", "zwei"], 0, { solution: S`$x^2 = -9$: Ein Quadrat ist nie negativ.` })),
  Q("B", S`Ein Quadrat hat $81\,\mathrm{cm^2}$ Fläche.`,
    num("Seitenlänge in cm?", 9, { wrong: [40.5, 20.25], solution: S`$a^2 = 81 \Rightarrow a = 9$ (Längen sind positiv)` })),
];
