// The password a seed signs in with: from PASSWORDS_FILE (the same
// "email  password" lines as ~/mindswipe-passwords.txt on the VPS), else
// from <NAME>_PASSWORD, else demo1234 (the dev box).
//
//   PASSWORDS_FILE=~/mindswipe-passwords.txt SUPABASE_URL=… SUPABASE_KEY=… node supabase/seed/demo/seed.mjs | ssh … psql …
import { readFileSync } from "node:fs";

let lines = null;

export function passwordFor(email) {
  const file = process.env.PASSWORDS_FILE;
  if (file) {
    lines ??= new Map(
      readFileSync(file, "utf8")
        .split(/\r?\n/)
        .map((l) => l.trim().split(/\s+/))
        .filter((p) => p.length >= 2)
        .map(([e, pw]) => [e, pw])
    );
    const pw = lines.get(email);
    if (!pw) throw new Error(`${email}: not in ${file}`);
    return pw;
  }
  const name = email.split("@")[0].toUpperCase();
  return process.env[`${name}_PASSWORD`] ?? "demo1234";
}
