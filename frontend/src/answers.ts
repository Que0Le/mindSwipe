// Answer types and checks for classroom questions. Grading happens in the
// database (part_correct() in migration 0019); this copy exists so the editor
// and import can tell a teacher at once whether a key is readable, and so the
// library preview can check a try-out answer. Keep parseNumber() in step with
// public.parse_number().

export type AnswerType = "number" | "text" | "choice";

export interface PartKey {
  value?: string; // number
  tolerance?: string; // number, optional
  accepted?: string[]; // text: any of these
  match_case?: boolean; // text: "Ja" is not "ja"
  correct?: string[]; // choice ids
}

/** A stored type; "single" and "multiple" are the old names of "choice". */
export function asAnswerType(t: string): AnswerType {
  return t === "number" || t === "text" ? t : "choice";
}

/** A typed answer as it is compared: no outer or doubled spaces, umlauts
 *  stored one way, and lower case unless case matters. Keep in step with
 *  public.norm_answer(). */
export function normText(s: string | null | undefined, matchCase = false): string {
  const t = (s ?? "").normalize("NFC").replace(/[\s\u00a0\u202f]+/g, " ").trim();
  return matchCase ? t : t.toLowerCase();
}

/** A number as students write it: 5, −5, 0,5, .5, 1/2, 1 1/2, \frac12,
 *  1.000,5, 1 000. null if unreadable. */
export function parseNumber(input: string | null | undefined): number | null {
  if (input == null) return null;
  let s = input.trim();
  s = s.replace(/[−–]/g, "-").replace(/ /g, " ");
  s = s.replace(/^\$+\s*([\s\S]*?)\s*\$+$/, "$1");
  s = s.replace(/\{,\}/g, ",").replace(/\{\.\}/g, ".").trim();
  let sign = 1;
  if (s.startsWith("-")) {
    sign = -1;
    s = s.slice(1).trim();
  } else if (s.startsWith("+")) {
    s = s.slice(1).trim();
  }
  if (s === "" || s.length > 40) return null;

  let m = /^(\d+)\s+(\d+)\s*\/\s*(\d+)$/.exec(s);
  if (m) return Number(m[3]) === 0 ? null : sign * (Number(m[1]) + Number(m[2]) / Number(m[3]));

  s = s.replace(/ /g, "");

  m = /^\\[dt]?frac(?:\{(\d+)\}|(\d))(?:\{(\d+)\}|(\d))$/.exec(s);
  if (m) {
    const den = Number(m[3] ?? m[4]);
    return den === 0 ? null : (sign * Number(m[1] ?? m[2])) / den;
  }

  m = /^(\d+(?:[.,]\d+)?)\/(\d+(?:[.,]\d+)?)$/.exec(s);
  if (m) {
    const den = Number(m[2].replace(",", "."));
    return den === 0 ? null : (sign * Number(m[1].replace(",", "."))) / den;
  }

  if (/^[1-9]\d{0,2}(\.\d{3})+,\d+$/.test(s) || /^[1-9]\d{0,2}(\.\d{3}){2,}$/.test(s))
    return sign * Number(s.replace(/\./g, "").replace(",", "."));
  if (/^[1-9]\d{0,2}(,\d{3})+\.\d+$/.test(s) || /^[1-9]\d{0,2}(,\d{3}){2,}$/.test(s))
    return sign * Number(s.replace(/,/g, ""));
  if (/^(\d+([.,]\d*)?|[.,]\d+)$/.test(s)) return sign * Number(s.replace(",", "."));
  return null;
}

export function keyIsComplete(type: AnswerType, key: PartKey): boolean {
  if (type === "number") return parseNumber(key.value) != null;
  if (type === "text") return (key.accepted ?? []).some((a) => normText(a) !== "");
  return Array.isArray(key.correct) && key.correct.length > 0;
}

export interface Response {
  value?: string;
  choices?: string[];
}

export function isCorrect(type: AnswerType, key: PartKey, r: Response): boolean {
  if (type === "number") {
    const k = parseNumber(key.value);
    const v = parseNumber(r.value);
    if (k == null || v == null) return false;
    const tol = Math.abs(parseNumber(key.tolerance) ?? 0);
    return Math.abs(v - k) <= tol + 1e-9 * Math.max(1, Math.abs(k));
  }
  if (type === "text") {
    const mc = key.match_case === true;
    const v = normText(r.value, mc);
    return v !== "" && (key.accepted ?? []).some((a) => normText(a, mc) === v);
  }
  const want = new Set(key.correct ?? []);
  const got = r.choices ?? [];
  return got.length > 0 && got.length === want.size && got.every((c) => want.has(c));
}

/** Has the student put something in? */
export function hasResponse(type: AnswerType, r: Response | undefined): boolean {
  if (!r) return false;
  return type === "choice" ? (r.choices ?? []).length > 0 : (r.value ?? "").trim() !== "";
}

export const PART_LABELS = "abcdefghijklmnopqrstuvwxyz";
