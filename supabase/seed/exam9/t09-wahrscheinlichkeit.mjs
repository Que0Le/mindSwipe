import { S, Q, num, ch } from "./lib.mjs";

export const topic = "Wahrscheinlichkeit";

/** A probability: the key as a fraction; 0,33 for 1/3 counts too. */
const p = (prompt, frac, o = {}) => num(prompt, frac.replace(".", ","), { tol: 0.005, ...o });
const asked = "Gib die Wahrscheinlichkeit als Bruch oder als Dezimalzahl mit zwei Nachkommastellen an.";

export default [
  Q("AB", S`Ein normaler Würfel wird einmal geworfen. ${asked}`,
    p("P(gerade Zahl)?", "1/2", { wrong: ["1/6", "3"], solution: S`Günstig sind 2, 4 und 6: $\dfrac{3}{6} = \dfrac{1}{2}$` }),
    p("P(Zahl größer als 4)?", "1/3", { wrong: ["1/2", "2/3", "4/6"], solution: S`Günstig sind 5 und 6: $\dfrac{2}{6} = \dfrac{1}{3}$` })),
  Q("AB", S`Ein Würfel wird zweimal geworfen. ${asked}`,
    p("P(zwei Sechsen)?", "1/36", { wrong: ["1/6", "2/6", "1/12"], solution: S`Pfadregel: $\dfrac{1}{6} \cdot \dfrac{1}{6} = \dfrac{1}{36}$` }),
    p("P(keine Sechs)?", "25/36", { wrong: ["5/6", "11/36", "4/6"], solution: S`$\dfrac{5}{6} \cdot \dfrac{5}{6} = \dfrac{25}{36} \approx 0{,}69$` }),
    p("P(mindestens eine Sechs)?", "11/36", { wrong: ["2/6", "1/36", "25/36"], solution: S`Gegenereignis von „keine Sechs“: $1 - \dfrac{25}{36} = \dfrac{11}{36} \approx 0{,}31$` })),
  Q("A", S`Zwei Würfel werden gleichzeitig geworfen und die Augen addiert. ${asked}`,
    p("P(Augensumme 7)?", "1/6", { wrong: ["1/11", "7/36", "1/12"], solution: S`Günstig: (1,6), (2,5), (3,4), (4,3), (5,2), (6,1), also $\dfrac{6}{36} = \dfrac{1}{6}$` }),
    p("P(Augensumme 11 oder mehr)?", "1/12", { wrong: ["2/11", "1/36", "1/6"], solution: S`(5,6), (6,5), (6,6): $\dfrac{3}{36} = \dfrac{1}{12}$` })),
  Q("A", S`In einer Urne liegen 3 rote und 2 blaue Kugeln. Es wird zweimal ohne Zurücklegen gezogen. ${asked}`,
    p("P(beide rot)?", "3/10", { wrong: ["9/25", "6/25", "1/2"], solution: S`$\dfrac{3}{5} \cdot \dfrac{2}{4} = \dfrac{6}{20} = \dfrac{3}{10}$` }),
    p("P(beide blau)?", "1/10", { wrong: ["4/25", "2/5"], solution: S`$\dfrac{2}{5} \cdot \dfrac{1}{4} = \dfrac{2}{20} = \dfrac{1}{10}$` }),
    p("P(zwei verschiedene Farben)?", "3/5", { wrong: ["3/10", "12/25", "1/2"], solution: S`$1 - \dfrac{3}{10} - \dfrac{1}{10} = \dfrac{6}{10} = \dfrac{3}{5}$` })),
  Q("A", S`In einer Urne liegen 3 rote und 2 blaue Kugeln. Es wird zweimal mit Zurücklegen gezogen. ${asked}`,
    p("P(beide rot)?", "9/25", { wrong: ["3/10", "6/10", "6/25"], solution: S`$\dfrac{3}{5} \cdot \dfrac{3}{5} = \dfrac{9}{25} = 0{,}36$` }),
    p("P(genau eine rote)?", "12/25", { points: 2, wrong: ["6/25", "3/5", "1/2"], solution: S`Zwei Pfade (rot–blau, blau–rot): $2 \cdot \dfrac{3}{5} \cdot \dfrac{2}{5} = \dfrac{12}{25} = 0{,}48$` })),
  Q("A", S`Ein Würfel wird dreimal geworfen.`,
    p("Wie groß ist die Wahrscheinlichkeit für mindestens eine Sechs? Runde auf zwei Nachkommastellen.", "91/216", {
      points: 2, wrong: ["1/2", "3/6", "1/216"], solution: S`$1 - \left(\dfrac{5}{6}\right)^3 = 1 - \dfrac{125}{216} = \dfrac{91}{216} \approx 0{,}42$` })),
  Q("A", S`Eine Münze wird viermal geworfen. ${asked}`,
    p("P(viermal Kopf)?", "1/16", { wrong: ["1/4", "1/8"], solution: S`$\left(\dfrac{1}{2}\right)^4 = \dfrac{1}{16}$` }),
    p("P(genau zweimal Kopf)?", "3/8", { points: 2, wrong: ["1/2", "1/4", "1/16"], solution: S`6 Pfade (KKZZ, KZKZ, KZZK, ZKKZ, ZKZK, ZZKK) mit je $\dfrac{1}{16}$: $\dfrac{6}{16} = \dfrac{3}{8}$` })),
  Q("A", S`Ereignis $E$: „Beim Würfeln fällt eine Primzahl.“ Was ist das Gegenereignis $\overline{E}$?`,
    ch("", ["Es fällt 1, 4 oder 6.", "Es fällt 4 oder 6.", "Es fällt eine gerade Zahl.", "Es fällt keine Zahl."], 0, {
      solution: S`Primzahlen auf dem Würfel: 2, 3, 5. Das Gegenereignis sind alle anderen Ergebnisse: 1, 4, 6. (1 ist keine Primzahl.)` }),
    p(S`$P(\overline{E})$?`, "1/2", { wrong: ["1/3", "2/3"], solution: S`$\dfrac{3}{6} = \dfrac{1}{2}$` })),
  Q("A", S`Ein Los kostet 2 €. Mit Wahrscheinlichkeit $0{,}1$ gewinnt man 10 €, sonst nichts.`,
    num("Mit welchem Gewinn oder Verlust pro Los (in €) muss man im Mittel rechnen? (Verlust negativ)", -1, {
      points: 2, wrong: [1, 8, -2], solution: S`Im Mittel $0{,}1 \cdot 10 = 1$ € Gewinn je Los, abzüglich 2 € Einsatz: $-1$ €.` })),
  Q("A", S`Auf dem Schulweg kommt Ida an zwei Ampeln vorbei. Die erste ist mit Wahrscheinlichkeit $0{,}4$ rot, die zweite mit $0{,}3$. Sie schalten unabhängig.`,
    p("P(beide grün)?", "0.42", { wrong: ["0.3", "0.7", "0.12"], solution: S`$0{,}6 \cdot 0{,}7 = 0{,}42$` }),
    p("P(mindestens eine rot)?", "0.58", { wrong: ["0.7", "0.12", "0.42"], solution: S`$1 - 0{,}42 = 0{,}58$` })),
  Q("A", S`Welche Zufallsexperimente sind Laplace-Experimente (alle Ergebnisse gleich wahrscheinlich)? (Alle richtigen ankreuzen.)`,
    ch("", ["Werfen eines normalen Würfels", "Werfen einer Reißzwecke (Spitze oben / Spitze unten)", "Ziehen einer Karte aus einem gut gemischten Kartenspiel", "Die Augensumme zweier Würfel"], [0, 2], {
      points: 2, solution: S`Bei der Reißzwecke sind die Lagen nicht gleich wahrscheinlich. Die Augensumme 7 ist wahrscheinlicher als 2.` })),
  Q("A", S`Ein Würfel wurde 1000-mal geworfen; 172-mal fiel eine Sechs.`,
    num("Relative Häufigkeit der Sechs?", 0.172, { wrong: [172, 0.167, 17.2], solution: S`$\dfrac{172}{1000} = 0{,}172$, nahe an $\dfrac{1}{6} \approx 0{,}167$.` })),
  Q("A", S`Eine PIN hat 4 Ziffern (jeweils 0 bis 9).`,
    num("Wie viele verschiedene PINs gibt es?", 10000, { wrong: [9999, 40, 5040], solution: S`$10 \cdot 10 \cdot 10 \cdot 10 = 10^4 = 10\,000$` }),
    num("Ein Dieb rät dreimal. Mit welcher Wahrscheinlichkeit trifft er (als Dezimalzahl)?", 3 / 10000, { wrong: [0.0001, 0.003, 0.3], solution: S`$\dfrac{3}{10\,000} = 0{,}0003$` })),
  Q("A", S`Fünf Freundinnen stellen sich für ein Foto in eine Reihe.`,
    num("Wie viele verschiedene Reihenfolgen gibt es?", 120, { wrong: [25, 5, 15], solution: S`$5 \cdot 4 \cdot 3 \cdot 2 \cdot 1 = 120$` }),
    p("Mit welcher Wahrscheinlichkeit steht Zoe ganz links, wenn sich alle zufällig aufstellen?", "1/5", { wrong: ["1/120", "1/25"], solution: S`Jede der 5 kann links stehen: $\dfrac{1}{5}$` })),
  Q("A", S`Ein Glücksrad hat drei Felder: Rot (halber Kreis), Blau (ein Viertel) und Gelb (ein Viertel). Es wird zweimal gedreht. ${asked}`,
    p("P(zweimal Rot)?", "1/4", { wrong: ["1/2", "1/9"], solution: S`$\dfrac{1}{2} \cdot \dfrac{1}{2} = \dfrac{1}{4}$` }),
    p("P(zweimal dieselbe Farbe)?", "3/8", { points: 2, wrong: ["1/3", "1/4", "1/2"], solution: S`$\dfrac{1}{4} + \dfrac{1}{16} + \dfrac{1}{16} = \dfrac{6}{16} = \dfrac{3}{8}$` })),
  Q("A", S`Felix sagt: „Ich habe fünfmal hintereinander keine Sechs gewürfelt. Jetzt ist eine Sechs viel wahrscheinlicher.“ Was stimmt?`,
    ch("", ["Felix hat recht.", S`Falsch: der Würfel hat kein Gedächtnis, es bleibt $\frac{1}{6}$.`, S`Falsch: jetzt ist eine Sechs unwahrscheinlicher.`, S`Falsch: jetzt ist sie sicher.`], 1, {
      solution: S`Die Würfe sind unabhängig. Die Wahrscheinlichkeit für eine Sechs ist bei jedem Wurf $\dfrac{1}{6}$.` })),

  // 9B
  Q("B", S`In einer Tüte sind 4 rote, 5 grüne und 1 gelbes Gummibärchen. Du ziehst eins ohne hinzusehen. ${asked}`,
    p("P(rot)?", "2/5", { wrong: ["4/6", "1/4"], solution: S`$\dfrac{4}{10} = \dfrac{2}{5} = 0{,}4$` }),
    p("P(nicht grün)?", "1/2", { wrong: ["1/5", "2/5"], solution: S`$\dfrac{5}{10} = \dfrac{1}{2}$` })),
  Q("B", S`Ein normaler Würfel wird einmal geworfen. ${asked}`,
    p("P(eine 3)?", "1/6", { wrong: ["1/3", "3/6"], solution: S`Eine von sechs gleich wahrscheinlichen Zahlen.` }),
    p("P(eine 1 oder eine 2)?", "1/3", { wrong: ["1/6", "1/12"], solution: S`$\dfrac{2}{6} = \dfrac{1}{3}$` })),
  Q("B", S`Eine Münze wird zweimal geworfen.`,
    num("Wie viele mögliche Ergebnisse gibt es (KK, KZ, …)?", 4, { wrong: [2, 3], solution: S`KK, KZ, ZK, ZZ` }),
    p("P(zweimal Kopf)?", "1/4", { wrong: ["1/2", "1/3"], solution: S`$\dfrac{1}{2} \cdot \dfrac{1}{2} = \dfrac{1}{4}$` })),
  Q("B", S`Die Wahrscheinlichkeit, dass es morgen regnet, ist $0{,}3$.`,
    num("Wie groß ist die Wahrscheinlichkeit, dass es nicht regnet?", 0.7, { wrong: [0.3, 3, -0.3], solution: S`Gegenereignis: $1 - 0{,}3 = 0{,}7$` })),
  Q("B", S`Welcher Wert kann keine Wahrscheinlichkeit sein?`,
    ch("", ["1,2", "0", "0,5", "1"], 0, { solution: S`Wahrscheinlichkeiten liegen zwischen 0 und 1.` })),
  Q("B", S`In einer Klasse mit 25 Kindern haben 10 eine Katze. Ein Kind wird zufällig ausgelost.`,
    num("Wie groß ist die Wahrscheinlichkeit, dass es eine Katze hat (in Prozent)?", 40, { wrong: [10, 25, 0.4], solution: S`$\dfrac{10}{25} = 0{,}4 = 40\,\%$` })),
];
