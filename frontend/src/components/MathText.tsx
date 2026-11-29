import { renderMath } from "../math";
import { splitMath } from "../mathSplit";

/** Raw text from the database, with `$...$` and `$$...$$` shown as maths. */
export default function MathText({ text }: { text: string }) {
  return (
    <>
      {splitMath(text).map((s, i) =>
        s.math ? (
          <span key={i} dangerouslySetInnerHTML={{ __html: renderMath(s.tex, s.display) }} />
        ) : (
          s.text
        )
      )}
    </>
  );
}
