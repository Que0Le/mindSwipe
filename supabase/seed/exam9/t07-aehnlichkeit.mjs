import { S, Q, num, ch } from "./lib.mjs";

export const topic = "Ähnlichkeit und Strahlensätze";

// the figure of the intercept theorems, in words (the lists have no pictures)
const FIG = S`Zwei Geraden schneiden sich im Punkt $S$. Zwei parallele Geraden schneiden die erste Gerade in $A$ und $B$ und die zweite in $C$ und $D$; $A$ und $C$ liegen näher an $S$.`;

export default [
  Q("AB", S`Auf einer Karte im Maßstab $1 : 25\,000$ sind zwei Orte $4\,\mathrm{cm}$ voneinander entfernt.`,
    num("Wie weit sind sie in Wirklichkeit entfernt (in km)?", (4 * 25000) / 100000, { wrong: [10, 100, 0.1], solution: S`$4\,\mathrm{cm} \cdot 25\,000 = 100\,000\,\mathrm{cm} = 1\,000\,\mathrm{m} = 1\,\mathrm{km}$` })),
  Q("A", S`${FIG} Es ist $\overline{SA} = 4\,\mathrm{cm}$, $\overline{SB} = 6\,\mathrm{cm}$ und $\overline{AC} = 3\,\mathrm{cm}$.`,
    num(S`Länge $\overline{BD}$ in cm?`, (3 * 6) / 4, { points: 2, wrong: [2, 5, 8], solution: S`2. Strahlensatz: $\dfrac{\overline{BD}}{\overline{AC}} = \dfrac{\overline{SB}}{\overline{SA}} \Rightarrow \overline{BD} = 3 \cdot \dfrac{6}{4} = 4{,}5$` })),
  Q("A", S`${FIG} Es ist $\overline{SA} = 5\,\mathrm{cm}$, $\overline{AB} = 3\,\mathrm{cm}$ und $\overline{SC} = 4\,\mathrm{cm}$.`,
    num(S`Länge $\overline{CD}$ in cm?`, (4 * 3) / 5, { points: 2, wrong: [3.75, 6.67, 2], solution: S`1. Strahlensatz: $\dfrac{\overline{CD}}{\overline{SC}} = \dfrac{\overline{AB}}{\overline{SA}} \Rightarrow \overline{CD} = 4 \cdot \dfrac{3}{5} = 2{,}4$` }),
    num(S`Länge $\overline{SD}$ in cm?`, 4 + 2.4, { wrong: [7, 8], solution: S`$\overline{SD} = 4 + 2{,}4 = 6{,}4$` })),
  Q("AB", S`Ein $1{,}5\,\mathrm{m}$ langer Stab wirft einen $2\,\mathrm{m}$ langen Schatten. Ein Baum wirft zur selben Zeit einen $14\,\mathrm{m}$ langen Schatten.`,
    num("Wie hoch ist der Baum (in m)?", (1.5 * 14) / 2, { wrong: [18.67, 13.5, 21], solution: S`$\dfrac{h}{14} = \dfrac{1{,}5}{2} \Rightarrow h = 14 \cdot 0{,}75 = 10{,}5$` })),
  Q("A", S`Ein Dreieck wird mit dem Faktor $k = 2{,}5$ vergrößert.`,
    num("Wie viel mal so lang wird jede Seite?", 2.5, { wrong: [6.25, 5], solution: S`Längen werden mit $k$ multipliziert.` }),
    num("Wie viel mal so groß wird die Fläche?", 2.5 ** 2, { wrong: [2.5, 5, 12.5], solution: S`Flächen werden mit $k^2 = 6{,}25$ multipliziert.` })),
  Q("A", S`Ein Spielzeugwürfel wird so vergrößert, dass jede Kante dreimal so lang ist.`,
    num("Wie viel mal so groß wird das Volumen?", 27, { wrong: [3, 9, 6], solution: S`Volumen werden mit $k^3 = 3^3 = 27$ multipliziert.` })),
  Q("A", S`Um die Breite eines Flusses zu messen, steckt Tim am Ufer zwei Stäbe ab. Er misst so, dass zwei ähnliche Dreiecke entstehen: Das kleine hat die Seiten $4\,\mathrm{m}$ (am Ufer entlang) und $3\,\mathrm{m}$ (vom Ufer weg). Im großen Dreieck entspricht der Flussbreite die $3\,\mathrm{m}$-Seite, der $4\,\mathrm{m}$-Seite eine Strecke von $20\,\mathrm{m}$.`,
    num("Wie breit ist der Fluss (in m)?", (3 * 20) / 4, { points: 2, wrong: [26.67, 19, 60], solution: S`Faktor $k = \dfrac{20}{4} = 5$, also Flussbreite $3 \cdot 5 = 15$.` })),
  Q("A", S`Welche Dreiecke sind sicher ähnlich zueinander? (Alle richtigen ankreuzen.)`,
    ch("", ["zwei Dreiecke, die in zwei Winkeln übereinstimmen", "zwei gleichseitige Dreiecke", "zwei rechtwinklige Dreiecke", "zwei gleichschenklige Dreiecke"], [0, 1], {
      points: 2, solution: S`Stimmen zwei Winkel überein, dann auch der dritte. Gleichseitige Dreiecke haben immer drei $60°$-Winkel. Rechtwinklige oder gleichschenklige Dreiecke können verschiedene Winkel haben.` })),
  Q("A", S`Ein Foto im Format $10\,\mathrm{cm} \times 15\,\mathrm{cm}$ wird so vergrößert, dass es $30\,\mathrm{cm}$ breit ist (die $10\,\mathrm{cm}$-Seite).`,
    num("Wie hoch ist es dann (in cm)?", 45, { wrong: [35, 20, 90], solution: S`Faktor $k = 3$: $15 \cdot 3 = 45$` })),
  Q("A", S`Eine Modelleisenbahn hat den Maßstab $1 : 87$. Eine echte Lok ist $20\,\mathrm{m}$ lang.`,
    num("Wie lang ist das Modell (in cm)? Runde auf eine Nachkommastelle.", 2000 / 87, { dp: 1, wrong: [2.3, 174, 0.23], solution: S`$20\,\mathrm{m} = 2000\,\mathrm{cm}$, $\dfrac{2000}{87} \approx 23{,}0$` })),
  Q("A", S`Die Seiten eines Dreiecks sind $3\,\mathrm{cm}$, $4\,\mathrm{cm}$ und $5\,\mathrm{cm}$ lang. Ein ähnliches Dreieck hat den Umfang $36\,\mathrm{cm}$.`,
    num("Wie lang ist dessen längste Seite (in cm)?", 15, { wrong: [12, 5, 41], solution: S`Umfang $12\,\mathrm{cm}$, Faktor $k = \dfrac{36}{12} = 3$, längste Seite $5 \cdot 3 = 15$.` })),
  Q("A", S`Bei einer Lochkamera ist ein $2\,\mathrm{m}$ hoher Gegenstand $10\,\mathrm{m}$ vom Loch entfernt. Die Kamera ist $5\,\mathrm{cm}$ tief.`,
    num("Wie hoch ist das Bild (in cm)?", (200 * 5) / 1000, { points: 2, wrong: [10, 0.1, 4], solution: S`$\dfrac{b}{5\,\mathrm{cm}} = \dfrac{200\,\mathrm{cm}}{1000\,\mathrm{cm}} \Rightarrow b = 1\,\mathrm{cm}$` })),
  Q("A", S`Auf einer Karte sind $3\,\mathrm{cm}$ in Wirklichkeit $1{,}5\,\mathrm{km}$.`,
    ch("Welchen Maßstab hat die Karte?", [S`$1 : 50\,000$`, S`$1 : 5\,000$`, S`$1 : 500\,000$`, S`$1 : 2$`], 0, {
      solution: S`$1{,}5\,\mathrm{km} = 150\,000\,\mathrm{cm}$ und $150\,000 : 3 = 50\,000$` }),
    num(S`Ein Wald ist auf dieser Karte $2\,\mathrm{cm^2}$ groß. Wie groß ist er in Wirklichkeit (in $\mathrm{km^2}$)?`, 2 * 0.25, {
      points: 2, wrong: [1, 1.5, 100000], solution: S`$1\,\mathrm{cm}$ auf der Karte sind $0{,}5\,\mathrm{km}$, also $1\,\mathrm{cm^2}$ sind $0{,}25\,\mathrm{km^2}$. $2 \cdot 0{,}25 = 0{,}5$` })),

  // 9B
  Q("B", S`Auf einer Karte im Maßstab $1 : 100\,000$ ist ein Weg $5\,\mathrm{cm}$ lang.`,
    num("Wie lang ist der Weg in Wirklichkeit (in km)?", 5, { wrong: [50, 0.5, 500], solution: S`$5\,\mathrm{cm} \cdot 100\,000 = 500\,000\,\mathrm{cm} = 5\,\mathrm{km}$` })),
  Q("B", S`Ein Rechteck mit den Seiten $2\,\mathrm{cm}$ und $3\,\mathrm{cm}$ wird mit dem Faktor 4 vergrößert.`,
    num("Neue kurze Seite in cm?", 8, { wrong: [6, 2], solution: S`$2 \cdot 4 = 8$` }),
    num("Neue lange Seite in cm?", 12, { wrong: [7, 3] })),
  Q("B", S`Ein $1\,\mathrm{m}$ langer Stab wirft einen $2\,\mathrm{m}$ langen Schatten. Ein Haus wirft zur selben Zeit einen $16\,\mathrm{m}$ langen Schatten.`,
    num("Wie hoch ist das Haus (in m)?", 8, { wrong: [32, 17, 4], solution: S`Der Schatten ist doppelt so lang wie das Objekt: $16 : 2 = 8$` })),
  Q("B", S`${FIG} Es ist $\overline{SA} = 2\,\mathrm{cm}$, $\overline{SB} = 6\,\mathrm{cm}$ und $\overline{AC} = 1\,\mathrm{cm}$.`,
    num(S`Wie oft passt $\overline{SA}$ in $\overline{SB}$?`, 3, { wrong: [4, 12], solution: S`$6 : 2 = 3$` }),
    num(S`Länge $\overline{BD}$ in cm?`, 3, { wrong: [5, 2], solution: S`Auch $\overline{BD}$ ist dreimal so lang wie $\overline{AC}$: $1 \cdot 3 = 3$.` })),
  Q("B", S`Zwei Dreiecke sind ähnlich.`,
    ch("Was gilt?", ["Die Winkel sind gleich groß.", "Die Seiten sind gleich lang.", "Die Flächen sind gleich groß.", "Die Umfänge sind gleich groß."], 0, {
      solution: S`Ähnliche Figuren haben gleiche Winkel; ihre Seiten stehen im gleichen Verhältnis.` })),
];
