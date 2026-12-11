import { useState } from "react";
import { useMedia } from "../api/media";
import AudioPlayer from "./AudioPlayer";

interface Props {
  id: string;
  alt: string;
  /** In a choice: a picture smaller; a recording only by name (a play
   *  button inside a choice would tick it). */
  compact?: boolean;
}

/** A file in text, `![alt](media:id)` (docs/MEDIA.md): the token does not say
 *  what it is, so this asks first, then shows a player or a picture. */
export default function MediaView({ id, alt, compact = false }: Props) {
  const media = useMedia(id);
  const [broken, setBroken] = useState(false);

  if (media.status === "loading") {
    return <span className={`mv-wait ${compact ? "mv-wait-compact" : ""}`} aria-label="Loading" />;
  }
  if (media.status === "missing" || broken) {
    return (
      <span className="ap-missing" role="note">
        {alt || "A file"} cannot be shown.
      </span>
    );
  }
  const f = media.file;
  if (f.kind === "audio") {
    return compact ? <span className="ap-name">🔈 {alt || "Recording"}</span> : <AudioPlayer file={f} alt={alt} />;
  }
  // The stored size gives the box before the picture arrives: as wide as fits,
  // at most its own width, and not taller than the limit (55% of the screen;
  // 140 px in a choice). No jump when it loads.
  const ratio = f.width && f.height ? f.width / f.height : null;
  const tallest = compact ? "140px" : "55vh";
  const style = ratio
    ? { width: `min(100%, ${f.width}px, calc(${tallest} * ${ratio.toFixed(4)}))`, aspectRatio: `${f.width} / ${f.height}` }
    : undefined;
  return (
    <span className={`mi ${compact ? "mi-compact" : ""}`}>
      <img
        src={f.url}
        alt={alt}
        style={style}
        loading="lazy"
        decoding="async"
        draggable={false}
        onError={() => setBroken(true)}
      />
    </span>
  );
}
