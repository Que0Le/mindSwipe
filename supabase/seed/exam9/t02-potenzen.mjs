import { S, Q, num, ch } from "./lib.mjs";

export const topic = "Potenzen";

export default [
  Q("AB", S`Schreibe als eine Potenz.`,
    num(S`$2^5 \cdot 2^3 = 2^n$, $n$ = ?`, 8, { wrong: [15, 2], solution: S`Gleiche Basis: Exponenten addieren, $5 + 3 = 8$.` }),
    num(S`$\dfrac{3^7}{3^4} = 3^n$, $n$ = ?`, 3, { wrong: [11, 1.75], solution: S`Exponenten subtrahieren: $7 - 4 = 3$.` }),
    num(S`$(5^2)^3 = 5^n$, $n$ = ?`, 6, { wrong: [5, 8], solution: S`Potenz einer Potenz: Exponenten multiplizieren, $2 \cdot 3 = 6$.` })),
  Q("AB", S`Schreibe als Dezimalzahl.`,
    num(S`$10^{-3}$`, 0.001, { wrong: [-1000, 0.0001], solution: S`$10^{-3} = \dfrac{1}{10^3} = \dfrac{1}{1000} = 0{,}001$` }),
    num(S`$2^{-3}$`, 0.125, { wrong: [-8, -6], solution: S`$2^{-3} = \dfrac{1}{2^3} = \dfrac{1}{8} = 0{,}125$` })),
  Q("A", S`Berechne $\left(\dfrac{2}{3}\right)^{-2}$. Gib das Ergebnis als Dezimalzahl oder Bruch an.`,
    num("", "9/4", { wrong: ["4/9", "-4/9"], solution: S`$\left(\dfrac{2}{3}\right)^{-2} = \left(\dfrac{3}{2}\right)^2 = \dfrac{9}{4} = 2{,}25$` })),
  Q("A", S`Schreibe in wissenschaftlicher Schreibweise.`,
    num(S`$0{,}00042 = 4{,}2 \cdot 10^n$, $n$ = ?`, -4, { wrong: [-5, 4, -3], solution: S`Das Komma wandert 4 Stellen nach rechts: $4{,}2 \cdot 10^{-4}$.` }),
    num(S`$380\,000 = 3{,}8 \cdot 10^n$, $n$ = ?`, 5, { wrong: [4, 6], solution: S`Das Komma wandert 5 Stellen nach links: $3{,}8 \cdot 10^5$.` })),
  Q("A", S`Licht legt $3 \cdot 10^8\,\mathrm{m}$ pro Sekunde zurück. Die Sonne ist etwa $1{,}5 \cdot 10^{11}\,\mathrm{m}$ von der Erde entfernt.`,
    num("Wie viele Sekunden braucht das Licht von der Sonne zur Erde?", 500, {
      wrong: [5000, 50, 0.002], solution: S`$\dfrac{1{,}5 \cdot 10^{11}}{3 \cdot 10^8} = 0{,}5 \cdot 10^3 = 500$ Sekunden, gut 8 Minuten.` })),
  Q("A", S`Vereinfache $a^3 \cdot a^{-5} \cdot a^4 = a^n$.`,
    num("$n$ = ?", 2, { wrong: [12, -60, 3], solution: S`$3 + (-5) + 4 = 2$` })),
  Q("A", S`Vereinfache $\dfrac{x^5 y^2}{x^2 y^5} = x^m y^n$.`,
    num("$m$ = ?", 3, { wrong: [7, 2.5], solution: S`$x^{5-2} = x^3$ und $y^{2-5} = y^{-3}$` }),
    num("$n$ = ?", -3, { wrong: [3, 7] })),
  Q("A", S`Berechne ohne Taschenrechner.`,
    num(S`$8^{\frac{1}{3}}$`, 2, { wrong: [2.67, 24], solution: S`$8^{\frac{1}{3}} = \sqrt[3]{8} = 2$` }),
    num(S`$16^{0{,}75}$`, 8, { wrong: [12, 4], solution: S`$16^{0{,}75} = \left(\sqrt[4]{16}\right)^3 = 2^3 = 8$` })),
  Q("A", S`Welche Terme haben den Wert $2^{10}$? (Alle richtigen ankreuzen.)`,
    ch("", [S`$4^5$`, S`$1024$`, S`$(2^5)^2$`, S`$2^5 + 2^5$`, S`$10^2$`], [0, 1, 2], {
      points: 2, solution: S`$4^5 = (2^2)^5 = 2^{10} = 1024$ und $(2^5)^2 = 2^{10}$. Aber $2^5 + 2^5 = 2 \cdot 2^5 = 2^6 = 64$.` })),
  Q("A", S`Lea rechnet: $3^2 + 3^2 = 3^4$. Was stimmt?`,
    ch("", ["Lea hat recht.", S`Falsch: $3^2 + 3^2 = 2 \cdot 3^2 = 18$`, S`Falsch: $3^2 + 3^2 = 6^2$`, S`Falsch: $3^2 + 3^2 = 3^3$`], 1, {
      solution: S`Potenzgesetze gelten fürs Multiplizieren, nicht fürs Addieren. $9 + 9 = 18$, aber $3^4 = 81$.` })),
  Q("A", S`Welche Zahl ist am größten?`,
    ch("", [S`$2^{30}$`, S`$3^{20}$`, S`$4^{14}$`, S`$10^9$`], 1, {
      points: 2, solution: S`$2^{30} \approx 1{,}07 \cdot 10^9$, $3^{20} \approx 3{,}49 \cdot 10^9$, $4^{14} = 2^{28} \approx 2{,}7 \cdot 10^8$. Am größten ist $3^{20}$.` })),
  Q("A", S`Bakterien verdoppeln sich alle 20 Minuten. Am Anfang sind es 500.`,
    num("Wie viele sind es nach 2 Stunden?", 500 * 2 ** 6, { wrong: [3000, 1000, 6000], solution: S`2 Stunden sind 6 Verdopplungen: $500 \cdot 2^6 = 500 \cdot 64 = 32\,000$` }),
    num("Nach wie vielen Minuten sind es erstmals mehr als eine Million?", 220, {
      points: 2, wrong: [200, 240],
      solution: S`$500 \cdot 2^{10} = 512\,000$, $500 \cdot 2^{11} = 1\,024\,000$. Also nach 11 Verdopplungen: $11 \cdot 20 = 220$ Minuten.` })),
  Q("A", S`Ein Wassertropfen enthält etwa $1{,}7 \cdot 10^{21}$ Moleküle. Ein Glas enthält $2 \cdot 10^{3}$-mal so viel Wasser.`,
    ch("Wie viele Moleküle sind es etwa?", [S`$3{,}4 \cdot 10^{24}$`, S`$3{,}4 \cdot 10^{63}$`, S`$3{,}7 \cdot 10^{24}$`, S`$1{,}7 \cdot 10^{24}$`], 0, {
      solution: S`$1{,}7 \cdot 2 = 3{,}4$ und $10^{21} \cdot 10^3 = 10^{24}$` })),
  Q("A", S`Ein Virus ist etwa $1{,}2 \cdot 10^{-7}\,\mathrm{m}$ groß, ein Haar $6 \cdot 10^{-5}\,\mathrm{m}$ dick.`,
    num("Wie viele Viren passen nebeneinander über die Dicke des Haares?", 500, {
      wrong: [5000, 50, 0.002], solution: S`$\dfrac{6 \cdot 10^{-5}}{1{,}2 \cdot 10^{-7}} = 5 \cdot 10^2 = 500$` })),
  Q("A", S`Für welches $x$ gilt $3^x = 81$?`,
    num("$x$ = ?", 4, { wrong: [27, 3], solution: S`$3^4 = 81$` })),
  Q("A", S`Für welches $x$ gilt $2^x = \dfrac{1}{32}$?`,
    num("$x$ = ?", -5, { wrong: [5, 16], solution: S`$\dfrac{1}{32} = \dfrac{1}{2^5} = 2^{-5}$` })),

  // 9B
  Q("B", S`Berechne.`,
    num(S`$5^0$`, 1, { wrong: [0, 5], solution: S`Jede Zahl (außer 0) hoch 0 ist 1.` }),
    num(S`$10^4$`, 10000, { wrong: [40, 1000] }),
    num(S`$2^{-1}$`, 0.5, { wrong: [-2, -0.5], solution: S`$2^{-1} = \dfrac{1}{2} = 0{,}5$` })),
  Q("B", S`Schreibe als Dezimalzahl.`,
    num(S`$3{,}2 \cdot 10^3$`, 3200, { wrong: [320, 32000], solution: S`Das Komma wandert 3 Stellen nach rechts.` }),
    num(S`$5 \cdot 10^{-2}$`, 0.05, { wrong: [0.5, 500], solution: S`$5 \cdot \dfrac{1}{100} = 0{,}05$` })),
  Q("B", S`Schreibe als eine Potenz: $x^4 \cdot x^3 = x^n$.`,
    num("$n$ = ?", 7, { wrong: [12, 1], solution: S`Gleiche Basis: Exponenten addieren, $4 + 3 = 7$.` })),
  Q("B", S`Welche Schreibweise ist die wissenschaftliche Schreibweise von $45\,000$?`,
    ch("", [S`$4{,}5 \cdot 10^4$`, S`$45 \cdot 10^3$`, S`$4{,}5 \cdot 10^3$`, S`$0{,}45 \cdot 10^5$`], 0, {
      solution: S`Vor dem Komma steht genau eine Ziffer (nicht 0): $4{,}5 \cdot 10\,000$.` })),
  Q("B", S`Ein Papierblatt ist $0{,}1\,\mathrm{mm}$ dick. Du faltest es mehrmals in der Mitte.`,
    num("Wie dick ist es nach 5 Faltungen (in mm)?", 0.1 * 2 ** 5, { wrong: [0.5, 1, 10], solution: S`Jede Faltung verdoppelt: $0{,}1 \cdot 2^5 = 0{,}1 \cdot 32 = 3{,}2$` })),
];
