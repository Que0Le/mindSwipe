import { useCallback, useEffect, useRef, useState } from "react";

const PRESENTING_KEY = "mindswipe-presenting";
/** The page fades out this long, switches, then fades back in (classroom.css). */
const FADE_MS = 180;

/** The next page with the switch opens with Presenting on. */
export function startPresenting(): void {
  sessionStorage.setItem(PRESENTING_KEY, "1");
}

/** Presenting (on the projector): kept for this browser tab, off at first.
 *  While on, the page uses the light projector colours. Switching fades the
 *  page out and in, so the change of colours and size is not a jump. */
export function usePresenting(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => sessionStorage.getItem(PRESENTING_KEY) === "1");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    sessionStorage.setItem(PRESENTING_KEY, on ? "1" : "0");
    document.body.classList.toggle("cls-presenting", on);
    document.body.classList.remove("cls-fade"); // switched: fade back in
    return () => document.body.classList.remove("cls-presenting");
  }, [on]);
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      document.body.classList.remove("cls-fade");
    },
    []
  );
  const set = useCallback((next: boolean) => {
    document.body.classList.add("cls-fade");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(
      () =>
        setOn((cur) => {
          // nothing to switch (clicked twice): fade back in here
          if (cur === next) document.body.classList.remove("cls-fade");
          return next;
        }),
      FADE_MS
    );
  }, []);
  return [on, set];
}
