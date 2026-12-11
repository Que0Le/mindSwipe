import { useRef, useState } from "react";

/** The line between two columns: drag it (or use ← →) to set the left
 *  column's width; double-click resets. `onWidth` follows the drag,
 *  `onCommit` gets the width it ends on (to store it). */
export default function SplitGutter(props: {
  width: number;
  min: number;
  /** Most of the parent's width the left column may take, 0 to 1. */
  maxShare: number;
  reset: number;
  label: string;
  onWidth: (w: number) => void;
  onCommit: (w: number) => void;
}) {
  const { width, min, maxShare, reset, label, onWidth, onCommit } = props;
  const ref = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState(false);
  const clamp = (w: number) => {
    const total = ref.current?.parentElement?.clientWidth ?? 1200;
    return Math.round(Math.max(min, Math.min(total * maxShare, w)));
  };
  const commit = (w: number) => {
    onWidth(w);
    onCommit(w);
  };
  return (
    <div
      ref={ref}
      className={`lib-gutter ${drag ? "drag" : ""}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      tabIndex={0}
      title="Drag to resize · double-click to reset"
      onPointerDown={(e) => {
        e.preventDefault();
        const el = e.currentTarget;
        const x0 = e.clientX;
        const w0 = width;
        let last = w0;
        el.setPointerCapture(e.pointerId);
        setDrag(true);
        const move = (ev: PointerEvent) => onWidth((last = clamp(w0 + ev.clientX - x0)));
        // up ends the drag where the pointer is; a cancelled pointer (touch
        // taken over, capture lost) keeps the last width it reached
        const end = (ev: PointerEvent) => {
          commit(ev.type === "pointerup" ? clamp(w0 + ev.clientX - x0) : last);
          setDrag(false);
          el.removeEventListener("pointermove", move);
          el.removeEventListener("pointerup", end);
          el.removeEventListener("pointercancel", end);
          el.removeEventListener("lostpointercapture", end);
        };
        el.addEventListener("pointermove", move);
        el.addEventListener("pointerup", end);
        el.addEventListener("pointercancel", end);
        el.addEventListener("lostpointercapture", end);
      }}
      onDoubleClick={() => commit(reset)}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") commit(clamp(width - 20));
        if (e.key === "ArrowRight") commit(clamp(width + 20));
      }}
    >
      <i />
    </div>
  );
}
