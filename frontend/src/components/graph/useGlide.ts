import { useEffect, useRef, useState } from "react";
import type { Curve } from "../../graphSpec";
import { glide, type Form } from "../../graphForms";

/** The trail stays visible this long after the curve has arrived (graph.css). */
const FADE_MS = 1000;

export interface Trail {
  curve: Curve;
  /** The curve has arrived: the trail fades out. */
  fading: boolean;
}

/** Draws a change as a movement: the curve glides to its new place, and where
 *  it came from stays faintly until it has arrived. While `hold` it stays put
 *  and catches up afterwards. When the device asks for less motion the curve
 *  jumps, and only the fading trail shows the change. */
export function useGlide(target: Curve, form: Form, hold: boolean): { shown: Curve; trail: Trail | null } {
  const [shown, setShown] = useState(target);
  const [trail, setTrail] = useState<Trail | null>(null);
  const now = useRef(target);
  const key = JSON.stringify(target);

  useEffect(() => {
    if (hold) return;
    const arrive = () => {
      now.current = target;
      setShown(target);
      setTrail((t) => t && { ...t, fading: true });
    };
    const from = now.current;
    if (from.kind !== target.kind || JSON.stringify(from) === key) {
      if (from.kind !== target.kind) setTrail(null);
      arrive();
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setTrail((t) => t ?? { curve: from, fading: true });
      arrive();
      return;
    }
    // several changes in a row leave one trail, from where the first began
    setTrail((t) => ({ curve: t?.curve ?? from, fading: false }));
    let last = performance.now();
    let raf = requestAnimationFrame(function frame(t) {
      const next = glide(now.current, target, Math.max(0, t - last), form);
      last = t;
      if (!next) return arrive();
      now.current = next;
      setShown(next);
      raf = requestAnimationFrame(frame);
    });
    return () => cancelAnimationFrame(raf);
  }, [key, hold]); // eslint-disable-line react-hooks/exhaustive-deps

  const fading = trail?.fading;
  useEffect(() => {
    if (!fading) return;
    const t = window.setTimeout(() => setTrail(null), FADE_MS);
    return () => window.clearTimeout(t);
  }, [fading]);

  // another kind of function has nothing to glide from
  if (shown.kind !== target.kind) return { shown: target, trail: null };
  return { shown, trail: hold ? null : trail };
}
