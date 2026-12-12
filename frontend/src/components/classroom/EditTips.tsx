import { useState } from "react";
import RichText from "../RichText";
import Dialog from "./Dialog";
import { copyText } from "./format";
import { EXAMPLE_TEX } from "./exampleTex";

/** What to type for the maths a worksheet needs, and how it looks. */
const MATH: { what: string; tex: string }[] = [
  { what: "Fraction", tex: String.raw`\frac{3}{4}` },
  { what: "Mixed number", tex: String.raw`2\tfrac{1}{2}` },
  { what: "Decimal comma", tex: String.raw`0{,}875` },
  { what: "Power", tex: String.raw`x^{2}` },
  { what: "Negative power", tex: String.raw`10^{-3}` },
  { what: "Index", tex: String.raw`a_{n+1}` },
  { what: "Square root", tex: String.raw`\sqrt{2}` },
  { what: "Other roots", tex: String.raw`\sqrt[3]{8}` },
  { what: "Times", tex: String.raw`3 \cdot 4` },
  { what: "Times (cross)", tex: String.raw`3 \times 4` },
  { what: "Divided by", tex: String.raw`12 : 3` },
  { what: "Divided by (÷)", tex: String.raw`12 \div 3` },
  { what: "Plus or minus", tex: String.raw`x = \pm 3` },
  { what: "Less or equal", tex: String.raw`a \le b` },
  { what: "Greater or equal", tex: String.raw`a \ge b` },
  { what: "Not equal", tex: String.raw`a \ne b` },
  { what: "About", tex: String.raw`\pi \approx 3{,}14` },
  { what: "Unit", tex: String.raw`5\,\text{cm}` },
  { what: "Square unit", tex: String.raw`2\,\text{m}^2` },
  { what: "Degrees", tex: String.raw`90^\circ` },
  { what: "Percent", tex: String.raw`25\,\%` },
  { what: "Text inside maths", tex: String.raw`x = 4 \text{ or } x = -4` },
  { what: "Brackets that grow", tex: String.raw`\left( \frac{1}{2} \right)^2` },
  { what: "Greek letters", tex: String.raw`\alpha, \beta, \gamma, \pi` },
  { what: "Angle", tex: String.raw`\angle ABC` },
  { what: "Line segment", tex: String.raw`\overline{AB}` },
  { what: "Vector", tex: String.raw`\vec{v}` },
  { what: "Function", tex: String.raw`f(x) = 2x + 1` },
];

/** Maths on lines of its own, as typed: copied whole, with the $$ lines.
 *  Several lines need an environment; a bare \\ is not a reliable break. */
const BLOCKS: { what: string; tex: string }[] = [
  {
    what: "One formula, centred",
    tex: String.raw`$$
A = \frac{a \cdot h}{2}
$$`,
  },
  {
    what: "Steps lined up at = (& marks where)",
    tex: String.raw`$$
\begin{aligned}
2x + 3 &= 7 \\
2x &= 4 \\
x &= 2
\end{aligned}
$$`,
  },
  {
    what: "Several lines, centred",
    tex: String.raw`$$
\begin{gathered}
a^2 + b^2 = c^2 \\
3^2 + 4^2 = 5^2
\end{gathered}
$$`,
  },
  {
    what: "System of equations",
    tex: String.raw`$$
\begin{cases}
x + y = 5 \\
x - y = 1
\end{cases}
$$`,
  },
  {
    what: "Table of values",
    tex: String.raw`$$
\begin{array}{c|c|c|c}
x & 0 & 1 & 2 \\ \hline
y & 1 & 3 & 5
\end{array}
$$`,
  },
];

/** Code (docs/CARDS.md): copied whole, fences included. */
const CODE: { what: string; tex: string }[] = [
  { what: "Code in a line", tex: "Is `x++` the same as `x += 1`?" },
  {
    what: "Code block, Java colours",
    tex: "```java\nString s = \"a$b\";\nSystem.out.println(s.length());\n```",
  },
  {
    what: "Line numbers, line 3 marked, file name",
    tex: "```java lines mark=3 title=Main.java\npublic class Main {\n    public static void main(String[] args) {\n        int x = 08;\n    }\n}\n```",
  },
  {
    what: "Numbers from 12, no colours (exam look)",
    tex: "```java lines=12 plain\nvar list = List.of(1, 2, 3);\nlist.add(4);\n```",
  },
];

/** One tip: what it is, what to type (a click copies it), and how it looks.
 *  The worksheet has neither a name nor a look, only the text. */
function Tip(props: { what?: string; tex: string; shown?: string; kind?: "block" | "sample"; copied: boolean; onCopy: () => void }) {
  const kind = props.kind ? `cls-tip-block ${props.kind === "sample" ? "cls-tip-sample" : ""}` : "";
  return (
    <button className={`cls-tip ${kind}`} onClick={props.onCopy} title="Copy">
      {props.what && <span className="cls-tip-what">{props.what}</span>}
      <code className="cls-tip-tex">{props.tex}</code>
      {props.shown && (
        <span className="cls-tip-out">
          <RichText text={props.shown} />
        </span>
      )}
      <span className={`cls-tip-copied ${props.copied ? "on" : ""}`}>{props.copied ? "copied ✓" : "copy"}</span>
    </button>
  );
}

/** "Edit tips" button and its popup, next to "Import LaTeX". */
export default function EditTips() {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const copy = (tex: string) => void copyText(tex).then((ok) => ok && setCopied(tex));
  const tip = (tex: string) => ({ tex, copied: copied === tex, onCopy: () => copy(tex) });
  return (
    <>
      <button className="btn-secondary btn-sm" onClick={() => setOpen(true)}>
        Edit tips
      </button>
      {open && (
        <Dialog title="Edit tips" onClose={() => setOpen(false)} wide>
          <ul className="cls-tips-list">
            <li>
              Maths goes between dollar signs: <code>$\frac34$</code> in a line, <code>$$…$$</code> or{" "}
              <code>\[…\]</code> on a line of its own.
            </li>
            <li>
              Code goes between backticks: <code>`x++`</code> in a line, or a block between lines of three backticks{" "}
              <code>```java</code> … <code>```</code>. After the language: <code>lines</code> (or <code>lines=12</code>),{" "}
              <code>mark=3,5-7</code>, <code>plain</code> (no colours), <code>title=Main.java</code>. Nothing in code is
              read as maths. Tab inside a block indents.
            </li>
            <li>
              <em>Add audio</em> under a question's text uploads an .mp3 or .m4a (up to 10 MB and 10 minutes);{" "}
              <em>Add picture</em> a .jpg, .png or .webp (big photos are made smaller first). Each appears in the text as{" "}
              <code>![name](media:…)</code>: the name is on the player, or read out for a picture. Move that line
              anywhere, also into a choice ("which graph shows f?"). Put a transcript into a worked solution: students
              see it only after answering.
            </li>
            <li>
              Select some text and press <kbd>Ctrl</kbd>+<kbd>M</kbd> to put it between dollar signs.
            </li>
            <li>The preview on the right shows the question as students see it.</li>
          </ul>
          <h3 className="cls-tips-h">Maths</h3>
          <p className="cls-muted">Click a line to copy what to type.</p>
          <div className="cls-tips">
            {MATH.map((m) => (
              <Tip key={m.what} what={m.what} shown={`$${m.tex}$`} {...tip(m.tex)} />
            ))}
          </div>
          <h3 className="cls-tips-h">Blocks over several lines</h3>
          <p className="cls-muted">
            Between <code>$$</code> lines. Each <code>\\</code> starts a new line inside <code>aligned</code>,{" "}
            <code>gathered</code>, <code>cases</code> or <code>array</code>. Click to copy the whole block.
          </p>
          <div className="cls-tips">
            {BLOCKS.map((m) => (
              <Tip key={m.what} what={m.what} shown={m.tex} kind="block" {...tip(m.tex)} />
            ))}
          </div>
          <h3 className="cls-tips-h">Code</h3>
          <p className="cls-muted">Click to copy, fences included.</p>
          <div className="cls-tips">
            {CODE.map((m) => (
              <Tip key={m.what} what={m.what} shown={m.tex} kind="block" {...tip(m.tex)} />
            ))}
          </div>
          <h3 className="cls-tips-h">A worksheet for Import LaTeX</h3>
          <p className="cls-muted">
            Questions, sub-questions, answers and choices as <em>Import LaTeX</em> reads them. Click to copy, change it,
            paste it into the import box.
          </p>
          <div className="cls-tips">
            <Tip kind="sample" {...tip(EXAMPLE_TEX)} />
          </div>
          <div className="author-actions">
            <button className="btn-secondary" onClick={() => setOpen(false)}>
              Close
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
