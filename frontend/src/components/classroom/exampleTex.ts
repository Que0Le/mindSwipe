// A short worksheet in the import format (frontend/public/latex/mindswipe.sty),
// one of each kind of answer. Copied from Edit tips and Import LaTeX.
export const EXAMPLE_TEX = String.raw`\titel{Linear equations}

\aufgabe{A phone plan costs 5\,€ a month and 0.10\,€ a minute.}
\teil{Cost of 30 minutes in €?}        \loesung{8}
\teil{How many minutes for 12\,€?}[2]  \loesung{70}
\erklaerung{$5 + 0{,}10x = 12$, so $x = 70$.}

\aufgabe{Calculate $\frac34 + \frac18$.}
\teil{As a fraction}  \loesung{7/8}
\teil{As a decimal}   \loesung{0,875}

\aufgabe{Which equations have the solution $x = 2$?}
\teil{}  \richtig{$3x - 1 = 5$}  \wahl{$2x + 2 = 4$}  \richtig{$x + 2 = 4$}

\aufgabe{Is $x = 3$ a solution of $2x + 1 = 7$? Answer ja or nein.}
\teil{}  \loesung{ja}
`;
