import { supabase } from "./supabase";
import { readText, writeText } from "./storage";
import { DEFAULT_FLAGS, type Flags, type Identity, type Role } from "./types";
import { askText } from "./components/Ask";

// Anonymous visitors belong to the Public Network (tenant 1) for flag purposes,
// so they get its config without being a member of anything.
const PUBLIC_TENANT_ID = 1;

// The persona this device is signed in as ("public", "teacher-weber",
// "class:<name>"), kept so the next visit starts as the same one.
const PERSONA_KEY = "ms_persona";
export function currentPersonaKey(): string {
  return readText(PERSONA_KEY) ?? "public";
}
function rememberPersona(key: string): void {
  writeText(PERSONA_KEY, key);
}

// Build-2 demo auth: the Public persona is an anonymous sign-in (build-1's
// model); the School personas are seeded email/password accounts so roles,
// assignments and moderation have durable, distinct identities. Their passwords
// are never part of the bundle: the switcher asks for them. Real signup/OAuth
// is a later phase.
export interface Persona {
  key: string;
  label: string;
  sublabel: string;
  kind: "anon" | "password";
  email?: string;
}

// The School 1 demo (supabase/seed/school1.mjs). Password for all: demo1234.
export const PERSONAS: Persona[] = [
  { key: "public", label: "Public visitor", sublabel: "Open network · anonymous", kind: "anon" },
  { key: "teacher-weber", label: "Frau Weber", sublabel: "Mathe, Chemie · Klassenleitung 9A", kind: "password", email: "weber@school1.demo" },
  { key: "teacher-clarke", label: "Mr. Clarke", sublabel: "Englisch", kind: "password", email: "clarke@school1.demo" },
  { key: "teacher-schulz", label: "Herr Schulz", sublabel: "Deutsch · Klassenleitung 9B", kind: "password", email: "schulz@school1.demo" },
  { key: "teacher-yilmaz", label: "Frau Yilmaz", sublabel: "Physik · Klassenleitung 9C", kind: "password", email: "yilmaz@school1.demo" },
  { key: "staff-support", label: "mindSwipe Support", sublabel: "Staff · marketplace reports", kind: "password", email: "support@mindswipe.demo" },
  { key: "student-mia", label: "Mia Becker", sublabel: "Student · 9A", kind: "password", email: "mia9101@students.mindswipe" },
  { key: "student-jonas", label: "Jonas Wolf", sublabel: "Student · 9B", kind: "password", email: "jonas9201@students.mindswipe" },
  { key: "student-emre", label: "Emre Kaya", sublabel: "Student · 9C", kind: "password", email: "emre9301@students.mindswipe" },
];

/** Switch personas. Returns false if the password prompt was cancelled. A wrong
 *  password throws and leaves the current session in place. The caller reloads
 *  afterwards so all per-user state re-hydrates cleanly. */
export async function signInAs(p: Persona): Promise<boolean> {
  if (p.kind === "anon") {
    await supabase.auth.signOut();
    const { error } = await supabase.auth.signInAnonymously();
    if (error) throw error;
  } else {
    const password = await askText({ title: `Sign in as ${p.label}`, message: p.email, label: "Password", confirm: "Sign in", secret: true });
    if (!password) return false;
    const { error } = await supabase.auth.signInWithPassword({ email: p.email as string, password });
    if (error) throw error;
  }
  rememberPersona(p.key);
  return true;
}

// Ensure there is a session for the remembered persona (default: Public/anon).
let ready: Promise<void> | null = null;
export function ensureAuth(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      const { data } = await supabase.auth.getSession();
      if (data.session) {
        // A kept session whose account is gone (the dev box was reset, or the
        // account deleted) still has a valid token, but nothing it writes can
        // be saved. Ask the auth server once per page load; only a refusal
        // counts, not a lost connection.
        const { error } = await supabase.auth.getUser();
        const status = (error as { status?: number } | null)?.status;
        if (!error || !(status === 401 || status === 403 || status === 404)) return;
        await supabase.auth.signOut({ scope: "local" }).catch(() => {});
      }
      // No session: start as the public visitor. School personas need a
      // password, so they are only entered through the switcher.
      await supabase.auth.signInAnonymously().catch(() => {});
      rememberPersona("public");
    })();
  }
  return ready;
}

async function loadFlags(tenantId: number): Promise<{ plan: string | null; flags: Flags }> {
  const { data } = await supabase
    .from("tenant_config")
    .select("plan,flags")
    .eq("tenant_id", tenantId)
    .maybeSingle();
  return {
    plan: (data?.plan as string) ?? null,
    flags: { ...DEFAULT_FLAGS, ...((data?.flags as Partial<Flags>) ?? {}) },
  };
}

/** The signed-in user, their first membership (tenant + role), and the feature
 *  flags of their tenant — the public tenant's flags for anonymous visitors. */
export async function getIdentity(): Promise<Identity> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    const { plan, flags } = await loadFlags(PUBLIC_TENANT_ID);
    return { userId: "", isAnonymous: true, tenantId: null, role: null, displayName: null, plan, flags };
  }
  const { data } = await supabase
    .from("membership")
    .select("tenant_id,role,display_name")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();
  const { plan, flags } = await loadFlags(data?.tenant_id ?? PUBLIC_TENANT_ID);
  return {
    userId: user.id,
    isAnonymous: Boolean((user as { is_anonymous?: boolean }).is_anonymous),
    tenantId: data?.tenant_id ?? null,
    role: (data?.role as Role) ?? null,
    displayName: data?.display_name ?? null,
    plan,
    flags,
  };
}

// Class logins (Phase 3): a user name and password the teacher hands out. The
// account is an email account on a domain nobody owns, so no private address
// is stored. Keep in step with issue_login() in migration 0019.
const CLASS_LOGIN_DOMAIN = "students.mindswipe";

export async function signInClassLogin(username: string, password: string): Promise<void> {
  const name = username.trim().toLowerCase();
  if (!/^[a-z]{1,10}\d{4}$/.test(name)) throw new Error("That is not a class user name (letters, then 4 digits).");
  const { error } = await supabase.auth.signInWithPassword({ email: `${name}@${CLASS_LOGIN_DOMAIN}`, password: password.trim() });
  if (error) throw new Error(error.message === "Invalid login credentials" ? "User name or password is wrong." : error.message);
  rememberPersona(`class:${name}`);
}
