import { S, Q, num, ch, txt, spellings } from "./lib.mjs";

export const topic = "Terme und binomische Formeln";

export default [
  Q("AB", S`Multipliziere aus: $(x + 5)^2$.`,
    ch("", [S`$x^2 + 10x + 25$`, S`$x^2 + 25$`, S`$x^2 + 5x + 25$`, S`$2x + 10$`], 0, {
      solution: S`1. binomische Formel: $(a + b)^2 = a^2 + 2ab + b^2$, hier $x^2 + 2 \cdot 5x + 25$.` })),
  Q("AB", S`Multipliziere aus: $(3a - 2)^2$.`,
    ch("", [S`$9a^2 - 12a + 4$`, S`$9a^2 - 4$`, S`$3a^2 - 12a + 4$`, S`$9a^2 - 6a + 4$`], 0, {
      solution: S`2. binomische Formel: $(3a)^2 - 2 \cdot 3a \cdot 2 + 2^2 = 9a^2 - 12a + 4$` })),
  Q("A", S`Multipliziere aus und schreibe das Ergebnis ohne Klammern: $(2x + 3)(2x - 3)$.`,
    txt("Schreibe zum Beispiel 4x^2-1.", spellings("4x^2-9"), { wrong: ["4x^2+9", "4x^2-6"], solution: S`3. binomische Formel: $(2x)^2 - 3^2 = 4x^2 - 9$` })),
  Q("A", S`Faktorisiere mit einer binomischen Formel: $x^2 - 14x + 49$.`,
    txt("Schreibe zum Beispiel (x+1)^2.", spellings("(x-7)^2", "(7-x)^2", "(x-7)(x-7)"), {
      wrong: ["(x+7)^2", "(x-49)^2"], solution: S`$49 = 7^2$ und $14x = 2 \cdot 7 \cdot x$: $x^2 - 14x + 49 = (x - 7)^2$` })),
  Q("A", S`Faktorisiere: $25y^2 - 16$.`,
    txt("Schreibe zum Beispiel (y+1)(y-1).", spellings("(5y+4)(5y-4)", "(5y-4)(5y+4)"), {
      wrong: ["(5y-4)^2", "(25y-16)"], solution: S`3. binomische Formel rückwärts: $(5y)^2 - 4^2 = (5y + 4)(5y - 4)$` })),
  Q("A", S`Klammere so viel wie möglich aus: $6x^2 - 9x$.`,
    txt("Schreibe zum Beispiel 2x(x+1).", spellings("3x(2x-3)", "(2x-3)3x", "(2x-3)*3x"), {
      wrong: ["3(2x^2-3x)", "x(6x-9)"], solution: S`Der größte gemeinsame Faktor ist $3x$: $6x^2 - 9x = 3x(2x - 3)$` })),
  Q("A", S`Bringe mit quadratischer Ergänzung auf die Form $(x + d)^2 + e$: $\quad x^2 + 6x + 2$.`,
    num("$d$ = ?", 3, { wrong: [6, -3], solution: S`$x^2 + 6x + 2 = x^2 + 6x + 9 - 9 + 2 = (x + 3)^2 - 7$` }),
    num("$e$ = ?", -7, { wrong: [2, 7, -9] })),
  Q("A", S`Rechne geschickt im Kopf mit einer binomischen Formel.`,
    num(S`$49 \cdot 51$`, 49 * 51, { wrong: [2500, 2501], solution: S`$(50 - 1)(50 + 1) = 2500 - 1 = 2499$` }),
    num(S`$103^2$`, 103 ** 2, { wrong: [10009, 10600], solution: S`$(100 + 3)^2 = 10\,000 + 600 + 9 = 10\,609$` })),
  Q("A", S`Vereinfache: $(x + 2)^2 - (x - 2)^2$.`,
    txt("Schreibe das Ergebnis ohne Klammern.", spellings("8x"), {
      wrong: ["0", "8", "2x^2+8"], solution: S`$(x^2 + 4x + 4) - (x^2 - 4x + 4) = 8x$` })),
  Q("AB", S`Berechne den Wert des Terms $2x^2 - 3x + 1$ für $x = -3$.`,
    num("", 2 * 9 - 3 * -3 + 1, { wrong: [-26, 10, 46], solution: S`$2 \cdot (-3)^2 - 3 \cdot (-3) + 1 = 18 + 9 + 1 = 28$` })),
  Q("A", S`Jan schreibt: $(a - b)^2 = a^2 - b^2$. Was stimmt?`,
    ch("", ["Jan hat recht.", S`Falsch, richtig ist $a^2 - 2ab + b^2$`, S`Falsch, richtig ist $a^2 + b^2$`, S`Falsch, richtig ist $a^2 - ab + b^2$`], 1, {
      solution: S`Gegenbeispiel $a = 3$, $b = 1$: $(3 - 1)^2 = 4$, aber $3^2 - 1^2 = 8$.` })),
  Q("A", S`Für welchen Wert von $x$ ist der Bruchterm $\dfrac{x + 1}{x - 4}$ nicht definiert?`,
    num("$x$ = ?", 4, { wrong: [-1, -4, 0], solution: S`Der Nenner darf nicht 0 sein: $x - 4 = 0$ bei $x = 4$.` })),
  Q("A", S`Kürze den Bruchterm $\dfrac{x^2 - 9}{x + 3}$ (für $x \neq -3$).`,
    ch("", [S`$x - 3$`, S`$x + 3$`, S`$x^2 - 3$`, S`$\dfrac{x - 9}{3}$`], 0, {
      solution: S`$\dfrac{(x + 3)(x - 3)}{x + 3} = x - 3$` })),
  Q("AB", S`Löse die Gleichung $3(x - 2) - 2(x + 1) = 4$.`,
    num("$x$ = ?", 12, { wrong: [4, 8, 0], solution: S`$3x - 6 - 2x - 2 = 4$, also $x - 8 = 4$ und $x = 12$.` })),
  Q("A", S`Ein Rechteck ist 3 cm länger als breit. Seine Fläche ist $40\,\mathrm{cm^2}$. Die Breite heißt $x$.`,
    ch("Welche Gleichung passt?", [S`$x(x + 3) = 40$`, S`$2x + 2(x + 3) = 40$`, S`$x + 3x = 40$`, S`$x^2 + 3 = 40$`], 0, {
      solution: S`Fläche = Breite · Länge $= x \cdot (x + 3)$. Die zweite Gleichung beschreibt den Umfang.` }),
    num("Wie breit ist das Rechteck (in cm)?", 5, { wrong: [8, 4], solution: S`$x^2 + 3x - 40 = 0$, also $(x + 8)(x - 5) = 0$. Nur $x = 5$ ist positiv.` })),
  Q("A", S`Faktorisiere: $x^2 + 5x + 6$.`,
    txt("Schreibe zum Beispiel (x+1)(x+4).", spellings("(x+2)(x+3)", "(x+3)(x+2)"), {
      wrong: ["(x+1)(x+6)", "(x+5)(x+1)"], solution: S`Gesucht sind zwei Zahlen mit Produkt 6 und Summe 5: 2 und 3.` })),
  Q("A", S`Ergänze so, dass eine binomische Formel entsteht: $x^2 + \square + 36 = (x + 6)^2$.`,
    txt("Was gehört in das Kästchen?", spellings("12x", "+12x"), { wrong: ["6x", "36x"], solution: S`$2 \cdot x \cdot 6 = 12x$` })),
  Q("A", S`Welche Terme sind für alle $x$ gleich $(x - 1)(x + 1) + 1$? (Alle richtigen ankreuzen.)`,
    ch("", [S`$x^2$`, S`$x \cdot x$`, S`$x^2 + 2$`, S`$(x - 1)^2 + 2x$`], [0, 1], {
      points: 2, solution: S`$(x - 1)(x + 1) + 1 = x^2 - 1 + 1 = x^2$. Dagegen ist $(x - 1)^2 + 2x = x^2 - 2x + 1 + 2x = x^2 + 1$.` })),

  // 9B
  Q("B", S`Multipliziere aus: $3(x + 4)$.`,
    ch("", [S`$3x + 12$`, S`$3x + 4$`, S`$x + 12$`, S`$7x$`], 0, { solution: S`Jeder Summand wird mit 3 multipliziert: $3 \cdot x + 3 \cdot 4$.` })),
  Q("B", S`Fasse zusammen: $4a + 3b - a + 2b$.`,
    ch("", [S`$3a + 5b$`, S`$5a + 5b$`, S`$8ab$`, S`$3a + b$`], 0, { solution: S`$4a - a = 3a$ und $3b + 2b = 5b$` })),
  Q("B", S`Multipliziere aus: $(x + 3)^2$.`,
    ch("", [S`$x^2 + 6x + 9$`, S`$x^2 + 9$`, S`$x^2 + 3x + 9$`, S`$2x + 6$`], 0, { solution: S`1. binomische Formel: $x^2 + 2 \cdot 3 \cdot x + 3^2$` })),
  Q("B", S`Multipliziere aus: $(x - 4)(x + 4)$.`,
    ch("", [S`$x^2 - 16$`, S`$x^2 + 16$`, S`$x^2 - 8x - 16$`, S`$x^2 - 8$`], 0, { solution: S`3. binomische Formel: $x^2 - 4^2$` })),
  Q("B", S`Berechne den Wert des Terms $x^2 + 2x$ für $x = 4$.`,
    num("", 24, { wrong: [16, 12], solution: S`$4^2 + 2 \cdot 4 = 16 + 8 = 24$` })),
  Q("B", S`Löse die Gleichung $5x - 7 = 2x + 8$.`,
    num("$x$ = ?", 5, { wrong: [3, 0.33, 15], solution: S`$3x = 15$, also $x = 5$.` })),
  Q("B", S`Klammere aus: $5x + 15$.`,
    ch("", [S`$5(x + 3)$`, S`$5(x + 15)$`, S`$x(5 + 15)$`, S`$15(x + 5)$`], 0, { solution: S`Beide Summanden enthalten den Faktor 5.` })),
];
