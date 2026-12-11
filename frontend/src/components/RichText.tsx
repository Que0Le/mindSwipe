import { renderMath } from "../math";
import { splitRich } from "../richSplit";
import CodeBlock from "./CodeBlock";
import MediaView from "./MediaView";

interface Props {
  text: string;
  /** In a choice or a list: code blocks without toolbar, lines wrapped. */
  compact?: boolean;
}

/** Raw text from the database with its maths, code and files (docs/CARDS.md):
 *  `$...$` and `$$...$$` as maths, `` `x` `` and ``` fences as code,
 *  `![alt](media:id)` as a player or a picture. */
export default function RichText({ text, compact = false }: Props) {
  return (
    <>
      {splitRich(text).map((s, i) => {
        if (s.kind === "text") return s.text;
        if (s.kind === "math") return <span key={i} dangerouslySetInnerHTML={{ __html: renderMath(s.tex, s.display) }} />;
        if (s.kind === "media") return <MediaView key={i} id={s.id} alt={s.alt} compact={compact} />;
        if (s.block === null)
          return (
            <code key={i} className="ic">
              {s.code}
            </code>
          );
        return <CodeBlock key={i} code={s.code} settings={s.block} compact={compact} />;
      })}
    </>
  );
}
