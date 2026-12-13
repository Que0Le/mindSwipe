// The marketplace (docs/MARKETPLACE.md, migration 0038): listings, the euro
// wallet, buying a licence, selling, and takedown cases for staff.
import type { PartFeedback, PartResponse, PlayerQuestion } from "../types";
import { supabase } from "../supabase";
import { ensureAuth } from "../auth";
import { fail } from "./common";

export interface Textbook {
  series?: string;
  edition?: string;
  chapters?: string;
}

export interface Listing {
  id: number;
  title: string;
  description: string;
  subject: string | null;
  grade: string | null;
  topics: string[];
  textbook: Textbook;
  priceCents: number;
  currency: string;
  status: "live" | "suspended" | "removed" | "withdrawn";
  version: number;
  author: string;
  mine: boolean;
  owned: boolean;
  buyers: number;
  questions: number;
  parts: number;
  previewCount: number;
  publishedAt: string;
  createdAt: string;
}

export interface MyLicence {
  id: number;
  versionBought: number;
  priceCents: number;
  grantedAt: string;
  blocked: boolean;
  blockReason: string | null;
}

export interface ListingPage extends Listing {
  preview: PlayerQuestion[];
  previewPoints: number;
  totalPoints: number;
  myLicence: MyLicence | null;
}

export interface WalletEntry {
  at: string;
  kind: "demo_credit" | "grant" | "purchase" | "refund" | "adjustment";
  memo: string;
  amountCents: number;
  listingId: number | null;
}

export interface Wallet {
  currency: string;
  balanceCents: number;
  feeBasisPoints: number;
  minPriceCents: number;
  previewMax: number;
  declarationVersion: number;
  staff: boolean;
  entries: WalletEntry[];
}

export interface SetOrigin {
  listingId: number;
  title: string;
  author: string;
  listingStatus: Listing["status"];
  currentVersion: number;
  originVersion: number | null;
  licenceId: number;
  kind: string;
  versionBought: number;
  priceCents: number;
  currency: string;
  grantedAt: string;
  orderNo: number | null;
  mine: boolean;
  blocked: boolean;
  blockReason: string | null;
}

export interface MySales {
  listings: (Listing & { incomeCents: number; sourceSetId: number | null })[];
  sales: { at: string; listing: string; version: number; buyer: string; priceCents: number; refunded: boolean }[];
}

export type Grounds = "copyright" | "court_order" | "unlawful" | "false_declaration" | "other";

export interface TakedownCase {
  id: number;
  listingId: number;
  listing: string;
  listingStatus: Listing["status"];
  author: string;
  grounds: Grounds;
  details: string;
  contact: string | null;
  reporter: string | null;
  receivedAt: string;
  status: "open" | "suspended" | "restored" | "removed" | "dismissed";
  reasons: string | null;
  decidedAt: string | null;
  buyers: number;
  paidBuyers: number;
}

/** What an author fills in to sell a list. */
export interface ListingMeta {
  title: string;
  description: string;
  subject: string;
  grade: string;
  topics: string[];
  textbook: Textbook;
  priceCents: number;
  /** question numbers (1-based) anyone may try */
  preview: number[];
}

/** "4,90 €" (German style, as the app's numbers). */
export function euro(cents: number, currency = "EUR"): string {
  const sign = cents < 0 ? "−" : "";
  const abs = Math.abs(cents);
  const s = `${Math.floor(abs / 100).toLocaleString("de-DE")},${String(abs % 100).padStart(2, "0")}`;
  return `${sign}${s} ${currency === "EUR" ? "€" : currency}`;
}

/** "4,90" or "4.90" or "4" → 490; null if not a price. */
export function parseEuro(s: string): number | null {
  const t = s.trim().replace(/\s*€$/, "").replace(",", ".");
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

type Row = Record<string, unknown>;
const toListing = (r: Row): Listing => ({
  id: Number(r.id),
  title: String(r.title),
  description: (r.description as string) ?? "",
  subject: (r.subject as string) ?? null,
  grade: (r.grade as string) ?? null,
  topics: (r.topics as string[]) ?? [],
  textbook: (r.textbook as Textbook) ?? {},
  priceCents: Number(r.price_cents),
  currency: String(r.currency ?? "EUR"),
  status: r.status as Listing["status"],
  version: Number(r.version),
  author: String(r.author ?? ""),
  mine: Boolean(r.mine),
  owned: Boolean(r.owned),
  buyers: Number(r.buyers ?? 0),
  questions: Number(r.questions ?? 0),
  parts: Number(r.parts ?? 0),
  previewCount: Number(r.preview_count ?? 0),
  publishedAt: String(r.published_at ?? r.created_at),
  createdAt: String(r.created_at),
});

async function rpc<T>(fn: string, args: Row | undefined, what: string): Promise<T> {
  await ensureAuth();
  const { data, error } = await supabase.rpc(fn, args);
  if (error) fail(error, what);
  return data as T;
}

/** The caller's wallet (books the demo credit on the first look); null for
 *  people who can't trade (students, visitors). */
export async function getWallet(): Promise<Wallet | null> {
  const r = await rpc<Row | null>("my_wallet", undefined, "Loading your balance");
  if (!r) return null;
  return {
    currency: String(r.currency),
    balanceCents: Number(r.balance_cents),
    feeBasisPoints: Number(r.fee_basis_points),
    minPriceCents: Number(r.min_price_cents),
    previewMax: Number(r.preview_max),
    declarationVersion: Number(r.declaration_version),
    staff: Boolean(r.staff),
    entries: ((r.entries as Row[]) ?? []).map((e) => ({
      at: String(e.at),
      kind: e.kind as WalletEntry["kind"],
      memo: String(e.memo ?? ""),
      amountCents: Number(e.amount_cents),
      listingId: e.listing_id == null ? null : Number(e.listing_id),
    })),
  };
}

export async function searchMarket(
  query: string,
  filter: { subject?: string; grade?: string; price?: "" | "free" | "paid"; mine?: boolean } = {}
): Promise<Listing[]> {
  const r = await rpc<Row[]>("market_search", { p_query: query, p_filter: filter, p_limit: 100 }, "Searching");
  return (r ?? []).map(toListing);
}

export async function marketFacets(): Promise<{ subjects: string[]; grades: string[] }> {
  const r = await rpc<{ subjects: string[]; grades: string[] }>("market_facets", undefined, "Loading filters");
  return { subjects: [...(r?.subjects ?? [])].sort(), grades: [...(r?.grades ?? [])].sort((a, b) => a.localeCompare(b, "de", { numeric: true })) };
}

export async function getListing(id: number): Promise<ListingPage | null> {
  const r = await rpc<Row | null>("market_listing", { p_listing: id }, "Loading the listing");
  if (!r) return null;
  const lic = r.my_licence as Row | null;
  return {
    ...toListing(r),
    preview: (r.preview as PlayerQuestion[]) ?? [],
    previewPoints: Number(r.preview_points ?? 0),
    totalPoints: Number(r.total_points ?? 0),
    myLicence: lic
      ? {
          id: Number(lic.id),
          versionBought: Number(lic.version_bought),
          priceCents: Number(lic.price_cents),
          grantedAt: String(lic.granted_at),
          blocked: Boolean(lic.blocked),
          blockReason: (lic.block_reason as string) ?? null,
        }
      : null,
  };
}

/** Grades preview answers; nothing is kept. */
export async function checkPreview(listingId: number, answers: { partId: number; response: PartResponse }[]): Promise<PartFeedback[]> {
  const r = await rpc<Row[]>(
    "check_preview",
    { p_listing: listingId, p_answers: answers.map((a) => ({ part_id: a.partId, response: a.response })) },
    "Checking your answers"
  );
  return (r ?? []).map((f) => ({
    partId: Number(f.part_id),
    response: f.response as PartFeedback["response"],
    correct: Boolean(f.correct),
    earned: Number(f.earned),
    points: Number(f.points),
    key: f.key as PartFeedback["key"],
    solution: (f.solution as string) ?? null,
    trap: null,
  }));
}

/** Buys a listing; the copy goes into the library of school tenantId. */
export async function buyListing(listingId: number, tenantId: number): Promise<{ setId: number; balanceCents: number }> {
  const r = await rpc<Row>("buy_listing", { p_listing: listingId, p_tenant: tenantId }, "Buying");
  return { setId: Number(r.set_id), balanceCents: Number(r.balance_cents) };
}

/** The newest version as a new copy; returns its list id. */
export async function takeListingUpdate(licenceId: number, tenantId: number): Promise<number> {
  return Number(await rpc<number>("take_listing_update", { p_licence: licenceId, p_tenant: tenantId }, "Taking the update"));
}

export async function publishListing(setId: number, meta: ListingMeta, declarationVersion: number): Promise<number> {
  const p_meta = {
    title: meta.title,
    description: meta.description,
    subject: meta.subject,
    grade: meta.grade,
    topics: meta.topics,
    textbook: meta.textbook,
    price_cents: meta.priceCents,
    preview: meta.preview,
  };
  return Number(await rpc<number>("publish_listing", { p_set: setId, p_meta, p_declaration: declarationVersion }, "Publishing"));
}

export async function withdrawListing(listingId: number): Promise<void> {
  await rpc("withdraw_listing", { p_listing: listingId }, "Withdrawing");
}

export async function getSetOrigin(setId: number): Promise<SetOrigin | null> {
  const r = await rpc<Row | null>("set_origin", { p_set: setId }, "Loading where the list comes from");
  if (!r) return null;
  return {
    listingId: Number(r.listing_id),
    title: String(r.title),
    author: String(r.author),
    listingStatus: r.listing_status as Listing["status"],
    currentVersion: Number(r.current_version),
    originVersion: r.origin_version == null ? null : Number(r.origin_version),
    licenceId: Number(r.licence_id),
    kind: String(r.kind),
    versionBought: Number(r.version_bought),
    priceCents: Number(r.price_cents),
    currency: String(r.currency),
    grantedAt: String(r.granted_at),
    orderNo: r.order_no == null ? null : Number(r.order_no),
    mine: Boolean(r.mine),
    blocked: Boolean(r.blocked),
    blockReason: (r.block_reason as string) ?? null,
  };
}

/** "© P1, “Title” · used and adapted by T1 under licence", or null. */
export async function getTaskCredit(taskId: number): Promise<string | null> {
  return (await rpc<string | null>("task_credit", { p_task: taskId }, "Loading the credit")) ?? null;
}

export async function getMySales(): Promise<MySales> {
  const r = await rpc<Row>("my_sales", undefined, "Loading your sales");
  return {
    listings: ((r.listings as Row[]) ?? []).map((l) => ({
      ...toListing(l),
      incomeCents: Number(l.income_cents ?? 0),
      sourceSetId: l.source_set_id == null ? null : Number(l.source_set_id),
    })),
    sales: ((r.sales as Row[]) ?? []).map((s) => ({
      at: String(s.at),
      listing: String(s.listing),
      version: Number(s.version),
      buyer: String(s.buyer),
      priceCents: Number(s.price_cents),
      refunded: Boolean(s.refunded),
    })),
  };
}

export async function reportListing(listingId: number, grounds: Grounds, details: string, contact: string): Promise<number> {
  return Number(
    await rpc<number>("report_listing", { p_listing: listingId, p_grounds: grounds, p_details: details, p_contact: contact }, "Reporting")
  );
}

export async function getStaffCases(): Promise<TakedownCase[]> {
  const r = await rpc<Row[]>("staff_cases", undefined, "Loading the cases");
  return (r ?? []).map((k) => ({
    id: Number(k.id),
    listingId: Number(k.listing_id),
    listing: String(k.listing),
    listingStatus: k.listing_status as Listing["status"],
    author: String(k.author),
    grounds: k.grounds as Grounds,
    details: String(k.details),
    contact: (k.contact as string) ?? null,
    reporter: (k.reporter as string) ?? null,
    receivedAt: String(k.received_at),
    status: k.status as TakedownCase["status"],
    reasons: (k.reasons as string) ?? null,
    decidedAt: (k.decided_at as string) ?? null,
    buyers: Number(k.buyers),
    paidBuyers: Number(k.paid_buyers),
  }));
}

export async function staffDecide(
  caseId: number,
  action: "suspend" | "restore" | "remove" | "dismiss",
  reasons: string,
  block: boolean,
  refund: boolean
): Promise<{ blockedLicences: number; archivedTasks: number; refunds: number }> {
  const r = await rpc<Row>(
    "staff_decide",
    { p_case: caseId, p_action: action, p_reasons: reasons, p_block: block, p_refund: refund },
    "Deciding"
  );
  return { blockedLicences: Number(r.blocked_licences), archivedTasks: Number(r.archived_tasks), refunds: Number(r.refunds) };
}

export const GROUNDS: { value: Grounds; label: string }[] = [
  { value: "copyright", label: "Copied material: it breaks someone's copyright" },
  { value: "court_order", label: "A court or authority ordered its removal" },
  { value: "unlawful", label: "Unlawful or harmful content" },
  { value: "false_declaration", label: "Personal data, or not the author's own work" },
  { value: "other", label: "Something else" },
];
