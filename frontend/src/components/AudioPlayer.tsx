import { useEffect, useRef, useState } from "react";
import { useMedia } from "../api/media";

// The rules (docs/MEDIA.md): tap to play, never on its own; one sound at a
// time; it pauses when its card leaves the screen (swiped away, or another
// page); 1× or 0.75×. The file is only fetched once play is pressed.

let playing: HTMLAudioElement | null = null;

function time(s: number): string {
  if (!Number.isFinite(s) || s < 0) return "0:00";
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
}

/** A recording in a question: `![alt](media:id)`. */
export default function AudioPlayer({ id, alt }: { id: string; alt: string }) {
  const media = useMedia(id);
  const audio = useRef<HTMLAudioElement>(null);
  const box = useRef<HTMLSpanElement>(null);
  const [on, setOn] = useState(false);
  const [at, setAt] = useState(0);
  const [length, setLength] = useState<number | null>(null);
  const [slow, setSlow] = useState(false);
  const [failed, setFailed] = useState(false);

  const file = media.status === "ready" ? media.file : null;
  const total = length ?? (file?.durationMs != null ? file.durationMs / 1000 : 0);

  // pause when less than half of it is on screen
  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.intersectionRatio < 0.5) audio.current?.pause();
      },
      { threshold: [0, 0.5] }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // stop when the question goes away
  useEffect(
    () => () => {
      // read at unmount: the element only exists once the URL is known
      const a = audio.current;
      a?.pause();
      if (playing === a) playing = null;
    },
    []
  );

  useEffect(() => {
    if (audio.current) audio.current.playbackRate = slow ? 0.75 : 1;
  }, [slow]);

  function toggle() {
    const a = audio.current;
    if (!a) return;
    if (!a.paused) {
      a.pause();
      return;
    }
    if (playing && playing !== a) playing.pause();
    playing = a;
    a.playbackRate = slow ? 0.75 : 1;
    void a.play().catch(() => setFailed(true));
  }

  const label = alt || "Recording";
  if (media.status === "missing" || failed) {
    return (
      <span className="ap ap-missing" role="note">
        <span aria-hidden="true">🔇</span> {label}: the recording cannot be played.
      </span>
    );
  }

  return (
    <span className="ap" ref={box} role="group" aria-label={`Recording: ${label}`}>
      <button
        type="button"
        className="ap-play"
        disabled={!file}
        aria-label={on ? `Pause ${label}` : `Play ${label}`}
        onClick={toggle}
      >
        {on ? "❚❚" : "▶"}
      </button>
      <span className="ap-main">
        <span className="ap-label">{label}</span>
        <input
          className="ap-seek"
          type="range"
          min={0}
          max={Math.max(total, 0.1)}
          step={0.1}
          value={Math.min(at, total || at)}
          disabled={!file}
          aria-label="Position"
          onChange={(e) => {
            const a = audio.current;
            const v = Number(e.target.value);
            setAt(v);
            if (a) a.currentTime = v;
          }}
        />
        <span className="ap-time">
          {time(at)} / {time(total)}
        </span>
      </span>
      <button
        type="button"
        className="ap-speed"
        aria-pressed={slow}
        title="Play slower"
        onClick={() => setSlow((s) => !s)}
      >
        {slow ? "0.75×" : "1×"}
      </button>
      {file && (
        <audio
          ref={audio}
          src={file.url}
          preload="none"
          onPlay={() => setOn(true)}
          onPause={() => setOn(false)}
          onEnded={() => {
            setOn(false);
            setAt(0);
          }}
          onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => Number.isFinite(e.currentTarget.duration) && setLength(e.currentTarget.duration)}
          onError={() => setFailed(true)}
        />
      )}
    </span>
  );
}
