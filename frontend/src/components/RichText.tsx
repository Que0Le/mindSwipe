import { renderMath } from "../math";
import { splitRich } from "../richSplit";
import AudioPlayer from "./AudioPlayer";
import CodeBlock from "./CodeBlock";

interface Props {
  text: string;
  /** In a choice or a list: code blocks without toolbar, lines wrapped. */
  compact?: boolean;
}

/** Raw text from the database with its maths, code and audio (docs/CARDS.md):
 *  `$...$` and `$$...$$` as maths, `` `x` `` and ``` fences as code,
 *  `![alt](media:id)` as a player. */
export default function RichText({ text, compact = false }: Props) {
  return (
    <>
      {splitRich(text).map((s, i) => {
        if (s.kind === "text") return s.text;
        if (s.kind === "math") return <span key={i} dangerouslySetInnerHTML={{ __html: renderMath(s.tex, s.display) }} />;
        // a play button inside a choice would tick it: there, only the name
        if (s.kind === "media")
          return compact ? (
            <span key={i} className="ap-name">
              🔈 {s.alt || "Recording"}
            </span>
          ) : (
            <AudioPlayer key={i} id={s.id} alt={s.alt} />
          );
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
