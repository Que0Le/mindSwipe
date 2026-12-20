import { euro, type Listing } from "../../api";

// Small pieces several marketplace screens share.
/** What the individual licence allows, in the words of section 3. */
export const LICENCE_YES = [
  "use it with your own classes: hand it out, show it, practise it",
  "change your copy as you like",
  "keep it for good, even if the author withdraws it",
  "take the author's updates for free",
];
export const LICENCE_NO = ["give it to colleagues, share it by link or make it public", "sell it or anything made from it"];

export function PriceTag({ l }: { l: Pick<Listing, "priceCents" | "currency"> }) {
  return <span className={`mk-price ${l.priceCents === 0 ? "free" : ""}`}>{l.priceCents === 0 ? "Free" : euro(l.priceCents, l.currency)}</span>;
}

export const textbookLabel = (l: Pick<Listing, "textbook">) =>
  [l.textbook.series, l.textbook.edition, l.textbook.chapters && `ch. ${l.textbook.chapters}`].filter(Boolean).join(", ");

export function StatusTag({ status }: { status: Listing["status"] }) {
  const label = { live: "on sale", suspended: "hidden: report", removed: "removed", withdrawn: "withdrawn" }[status];
  return <span className={`mk-status mk-status-${status}`}>{label}</span>;
}
