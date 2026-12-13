import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { Identity, PartFeedback } from "../../types";
import {
  buyListing,
  checkPreview,
  euro,
  getListing,
  getMySales,
  getStaffCases,
  getWallet,
  GROUNDS,
  marketFacets,
  reportListing,
  searchMarket,
  staffDecide,
  takeListingUpdate,
  withdrawListing,
  type Grounds,
  type Listing,
  type ListingPage,
  type TakedownCase,
  type Wallet,
} from "../../api";
import TopBar from "../TopBar";
import QuestionPlayer from "../classroom/QuestionPlayer";
import Dialog from "../classroom/Dialog";
import { Unavailable } from "../classroom/BackBar";
import { errText } from "../../errors";
import { useLoad } from "../useLoad";
import { ask } from "../Ask";

// The marketplace (docs/MARKETPLACE.md): /market (browse), /market/<id> (a
// listing), /market/<id>/try (its preview), /market/sales, /market/wallet,
// /market/staff (takedown cases, staff only).
type Page =
  | { page: "browse" }
  | { page: "listing"; id: number }
  | { page: "try"; id: number }
  | { page: "sales" }
  | { page: "wallet" }
  | { page: "staff" };

function pageFromPath(): Page {
  const p = window.location.pathname;
  let m = /^\/market\/(\d+)\/try/.exec(p);
  if (m) return { page: "try", id: Number(m[1]) };
  m = /^\/market\/(\d+)/.exec(p);
  if (m) return { page: "listing", id: Number(m[1]) };
  if (p.startsWith("/market/sales")) return { page: "sales" };
  if (p.startsWith("/market/wallet")) return { page: "wallet" };
  if (p.startsWith("/market/staff")) return { page: "staff" };
  return { page: "browse" };
}
function pathOf(pg: Page): string {
  switch (pg.page) {
    case "listing":
      return `/market/${pg.id}`;
    case "try":
      return `/market/${pg.id}/try`;
    case "browse":
      return "/market";
    default:
      return `/market/${pg.page}`;
  }
}

/** What the individual licence allows, in the words of section 3. */
export const LICENCE_YES = [
  "use it with your own classes: hand it out, show it, practise it",
  "change your copy as you like",
  "keep it for good, even if the author withdraws it",
  "take the author's updates for free",
];
export const LICENCE_NO = ["give it to colleagues, share it by link or make it public", "sell it or anything made from it"];

interface Props {
  identity: Identity;
  onClose: () => void;
  /** Opens a classroom page, e.g. "/lists". */
  onOpenClass: (path: string) => void;
}

export default function Market({ identity, onClose, onOpenClass }: Props) {
  const [pg, setPg] = useState<Page>(pageFromPath);
  const [wallet, setWallet] = useState<Wallet | null | undefined>(undefined);
  const trader = identity.role === "teacher" || identity.role === "author" || identity.role === "tenant_admin";

  const reloadWallet = useCallback(() => {
    if (!trader) return setWallet(null);
    getWallet().then(setWallet, () => setWallet(null));
  }, [trader]);
  useEffect(reloadWallet, [reloadWallet]);

  useEffect(() => {
    const onPop = () => window.location.pathname.startsWith("/market") && setPg(pageFromPath());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const go = useCallback((next: Page, replace = false) => {
    const url = pathOf(next);
    if (replace) window.history.replaceState({ ms: "market" }, "", url);
    else window.history.pushState({ ms: "market" }, "", url);
    setPg(next);
    window.scrollTo({ top: 0 });
  }, []);

  if (pg.page === "try")
    return <TryPreview key={pg.id} id={pg.id} onBack={() => go({ page: "listing", id: pg.id })} />;

  const tab = (p: Page["page"], label: string) => (
    <button className={`cls-tab ${pg.page === p || (p === "browse" && pg.page === "listing") ? "on" : ""}`} onClick={() => go({ page: p } as Page)}>
      {label}
    </button>
  );
  return (
    <div className="cls">
      <TopBar
        onHome={onClose}
        navLabel="Marketplace"
        nav={
          <>
            {tab("browse", "Marketplace")}
            {trader && tab("sales", "My sales")}
            {wallet?.staff && tab("staff", "Reports")}
            {wallet && (
              <button className={`mk-balance ${pg.page === "wallet" ? "on" : ""}`} onClick={() => go({ page: "wallet" })} title="Your balance">
                {euro(wallet.balanceCents, wallet.currency)}
              </button>
            )}
          </>
        }
      />
      <div className="cls-body">
        <div className="mk-page">
          {pg.page === "browse" && <Browse onOpen={(id) => go({ page: "listing", id })} />}
          {pg.page === "listing" && (
            <ListingView
              key={pg.id}
              id={pg.id}
              identity={identity}
              wallet={wallet ?? null}
              onWallet={reloadWallet}
              onTry={() => go({ page: "try", id: pg.id })}
              onBack={() => go({ page: "browse" })}
              onOpenClass={onOpenClass}
            />
          )}
          {pg.page === "sales" && <Sales onOpen={(id) => go({ page: "listing", id })} onOpenClass={onOpenClass} />}
          {pg.page === "wallet" && <WalletView wallet={wallet ?? null} onOpen={(id) => go({ page: "listing", id })} />}
          {pg.page === "staff" && <Staff onOpen={(id) => go({ page: "listing", id })} onWallet={reloadWallet} />}
        </div>
      </div>
    </div>
  );
}

// --- browse --------------------------------------------------------------------------
const queryFromUrl = () => new URLSearchParams(window.location.search).get("q") ?? "";

function Browse({ onOpen }: { onOpen: (id: number) => void }) {
  const [query, setQuery] = useState(queryFromUrl);
  const [subject, setSubject] = useState("");
  const [grade, setGrade] = useState("");
  const [price, setPrice] = useState<"" | "free" | "paid">("");
  const [list, setList] = useState<Listing[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const facets = useLoad(marketFacets, []);
  const latest = useRef(0);

  useEffect(() => {
    const n = ++latest.current;
    const t = window.setTimeout(() => {
      window.history.replaceState({ ms: "market" }, "", query.trim() ? `/market?q=${encodeURIComponent(query.trim())}` : "/market");
      searchMarket(query, { subject, grade, price }).then(
        (r) => n === latest.current && (setList(r), setError(null)),
        (e) => n === latest.current && setError(errText(e, "Could not search."))
      );
    }, query ? 250 : 0);
    return () => window.clearTimeout(t);
  }, [query, subject, grade, price]);

  return (
    <>
      <h1 className="mk-h1">Marketplace</h1>
      <p className="cls-muted mk-lead">Exercise lists by teachers, for teachers. Buy a licence, change your copy, hand it out to your classes.</p>
      <input
        className="ex-search"
        type="search"
        placeholder="Search: a topic, a textbook, a word…"
        aria-label="Search the marketplace"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="mk-filters">
        <select value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="Subject">
          <option value="">All subjects</option>
          {(facets.data?.subjects ?? []).map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select value={grade} onChange={(e) => setGrade(e.target.value)} aria-label="Grade">
          <option value="">All grades</option>
          {(facets.data?.grades ?? []).map((g) => (
            <option key={g} value={g}>
              Grade {g}
            </option>
          ))}
        </select>
        <select value={price} onChange={(e) => setPrice(e.target.value as typeof price)} aria-label="Price">
          <option value="">Free and paid</option>
          <option value="free">Free</option>
          <option value="paid">Paid</option>
        </select>
      </div>
      {error && <p className="form-error">{error}</p>}
      {list === null ? (
        <p className="sec-empty">Loading…</p>
      ) : list.length === 0 ? (
        <p className="sec-empty">{query.trim() || subject || grade || price ? "Nothing matches." : "Nothing for sale yet."}</p>
      ) : (
        <>
          <p className="cls-muted ex-count">
            {list.length} {list.length === 1 ? "list" : "lists"}, most bought first
          </p>
          {list.map((l) => (
            <ListingCard key={l.id} l={l} onOpen={() => onOpen(l.id)} />
          ))}
        </>
      )}
    </>
  );
}

export function PriceTag({ l }: { l: Pick<Listing, "priceCents" | "currency"> }) {
  return <span className={`mk-price ${l.priceCents === 0 ? "free" : ""}`}>{l.priceCents === 0 ? "Free" : euro(l.priceCents, l.currency)}</span>;
}

const textbookLabel = (l: Pick<Listing, "textbook">) =>
  [l.textbook.series, l.textbook.edition, l.textbook.chapters && `ch. ${l.textbook.chapters}`].filter(Boolean).join(", ");

function ListingCard({ l, onOpen }: { l: Listing; onOpen: () => void }) {
  const book = textbookLabel(l);
  const meta = [
    `${l.questions} ${l.questions === 1 ? "question" : "questions"}`,
    l.grade && `grade ${l.grade}`,
    `by ${l.author}`,
    l.buyers > 0 ? `${l.buyers} ${l.buyers === 1 ? "buyer" : "buyers"}` : "new",
  ].filter(Boolean);
  return (
    <button className="ex-card mk-card" onClick={onOpen}>
      <span className="ex-card-head">
        <strong>{l.title}</strong>
        <PriceTag l={l} />
      </span>
      {l.description && <span className="ex-desc">{l.description}</span>}
      <span className="ex-meta">
        {l.subject && <span className="ex-subject">{l.subject}</span>} {meta.join(" · ")}
        {book && <span className="mk-book"> · 📘 {book}</span>}
        {l.owned && <span className="mk-owned"> · in your library</span>}
        {l.mine && <span className="mk-owned"> · your listing</span>}
      </span>
    </button>
  );
}

// --- one listing ---------------------------------------------------------------------
function ListingView(props: {
  id: number;
  identity: Identity;
  wallet: Wallet | null;
  onWallet: () => void;
  onTry: () => void;
  onBack: () => void;
  onOpenClass: (path: string) => void;
}) {
  const { id, wallet, identity } = props;
  const loaded = useLoad(() => getListing(id), [id], "Could not load the listing.");
  const [buying, setBuying] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const l = loaded.data;

  if (loaded.error) return <p className="form-error">{loaded.error}</p>;
  if (l === undefined) return <p className="sec-empty">Loading…</p>;
  if (l === null) return <Unavailable backLabel="← Marketplace" onBack={props.onBack} message="This listing is not available." />;

  const book = textbookLabel(l);
  const lic = l.myLicence;
  const canBuy = wallet != null && identity.tenantId != null && !l.mine && !lic && l.status === "live";
  const update = lic && !lic.blocked && lic.versionBought < l.version;

  async function takeUpdate() {
    if (!lic || identity.tenantId == null) return;
    setError(null);
    try {
      await takeListingUpdate(lic.id, identity.tenantId);
      setDone(`Version ${l!.version} is in your library, under “Marketplace”. Your earlier copy stays as it is.`);
      loaded.setData((x) => x && x.myLicence && { ...x, myLicence: { ...x.myLicence, versionBought: x.version } });
    } catch (e) {
      setError(errText(e, "Could not take the update."));
    }
  }

  return (
    <article className="mk-listing">
      <button className="link mk-back" onClick={props.onBack}>
        ← Marketplace
      </button>
      {l.status !== "live" && (
        <p className="cls-notice">
          {l.status === "suspended"
            ? "This listing is hidden while a report is checked."
            : l.status === "withdrawn"
              ? "The author withdrew this listing. Buyers keep their copies."
              : "This listing was removed."}
        </p>
      )}
      <div className="mk-head">
        <div>
          <h1 className="mk-h1">{l.title}</h1>
          <p className="cls-muted">
            by <b>{l.author}</b> · version {l.version} · {new Date(l.publishedAt).toLocaleDateString()}
            {l.buyers > 0 && ` · ${l.buyers} ${l.buyers === 1 ? "buyer" : "buyers"}`}
          </p>
        </div>
        <PriceTag l={l} />
      </div>

      <dl className="mk-facts">
        {l.subject && (
          <>
            <dt>Subject</dt>
            <dd>{l.subject}</dd>
          </>
        )}
        {l.grade && (
          <>
            <dt>Grade</dt>
            <dd>{l.grade}</dd>
          </>
        )}
        {book && (
          <>
            <dt>Fits textbook</dt>
            <dd>📘 {book}</dd>
          </>
        )}
        <dt>Content</dt>
        <dd>
          {l.questions} questions, {l.parts} parts, {l.totalPoints} points
        </dd>
        {l.topics.length > 0 && (
          <>
            <dt>Topics</dt>
            <dd>{l.topics.join(", ")}</dd>
          </>
        )}
      </dl>
      {l.description && <p className="mk-desc">{l.description}</p>}

      <div className="mk-actions">
        {l.preview.length > 0 && (
          <button className="btn-secondary" onClick={props.onTry}>
            Try {l.preview.length} {l.preview.length === 1 ? "question" : "questions"}
          </button>
        )}
        {canBuy && (
          <button className="btn-primary" onClick={() => setBuying(true)}>
            {l.priceCents === 0 ? "Get for free" : `Buy for ${euro(l.priceCents, l.currency)}`}
          </button>
        )}
        {lic && !lic.blocked && (
          <button className="btn-primary" onClick={() => props.onOpenClass("/lists")}>
            Open in my library
          </button>
        )}
        {update && (
          <button className="btn-secondary" onClick={takeUpdate}>
            Take version {l.version}
          </button>
        )}
        {l.mine && <span className="cls-muted">Your listing. Change it from your list in the library: “Sell…”.</span>}
        {wallet === null && !l.mine && <span className="cls-muted">Teachers and authors can buy.</span>}
      </div>
      {error && <p className="form-error">{error}</p>}
      {done && <p className="cls-notice">{done}</p>}

      <section className="mk-licence">
        <h2>Licence: for you personally</h2>
        {lic && (
          <p className="cls-muted">
            {lic.blocked
              ? `Blocked: ${lic.blockReason ?? "removed after a report"}.`
              : `You have it since ${new Date(lic.grantedAt).toLocaleDateString()} (version ${lic.versionBought}${lic.priceCents ? `, ${euro(lic.priceCents)}` : ", free"}).`}
          </p>
        )}
        <div className="mk-licence-cols">
          <ul className="mk-yes">
            {LICENCE_YES.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          <ul className="mk-no">
            {LICENCE_NO.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
        <p className="cls-muted">
          © {l.author}. Your students see the author and that you use it under licence, nothing about the purchase.
        </p>
      </section>

      {!l.mine && (
        <p className="mk-report">
          <button className="link" onClick={() => setReporting(true)}>
            Report this listing
          </button>
          <span className="cls-muted">: copied material, personal data, or anything unlawful.</span>
        </p>
      )}

      {buying && wallet && identity.tenantId != null && (
        <BuyDialog
          l={l}
          wallet={wallet}
          tenantId={identity.tenantId}
          onClose={() => setBuying(false)}
          onBought={() => {
            setBuying(false);
            props.onWallet();
            setDone("It's in your library, in the folder “Marketplace”. Change it as you like and hand it out to your classes.");
            void getListing(id).then((x) => x && loaded.setData(x));
          }}
        />
      )}
      {reporting && <ReportDialog l={l} onClose={() => setReporting(false)} />}
    </article>
  );
}

function BuyDialog(props: { l: ListingPage; wallet: Wallet; tenantId: number; onClose: () => void; onBought: () => void }) {
  const { l, wallet } = props;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const after = wallet.balanceCents - l.priceCents;
  async function buy() {
    setBusy(true);
    setError(null);
    try {
      await buyListing(l.id, props.tenantId);
      props.onBought();
    } catch (e) {
      setError(errText(e, "Could not buy."));
      setBusy(false);
    }
  }
  return (
    <Dialog title={l.priceCents === 0 ? `Get “${l.title}”` : `Buy “${l.title}”`} onClose={props.onClose}>
      <table className="mk-sum">
        <tbody>
          <tr>
            <td>Price</td>
            <td>{l.priceCents === 0 ? "Free" : euro(l.priceCents, l.currency)}</td>
          </tr>
          <tr>
            <td>Your balance</td>
            <td>{euro(wallet.balanceCents, wallet.currency)}</td>
          </tr>
          <tr className="mk-sum-total">
            <td>After</td>
            <td className={after < 0 ? "bad" : ""}>{euro(after, wallet.currency)}</td>
          </tr>
        </tbody>
      </table>
      <p className="cls-muted">A licence for you personally: use it with your own classes and change your copy, but don't pass it on.</p>
      {after < 0 && <p className="form-error">Not enough money in your balance.</p>}
      {error && <p className="form-error">{error}</p>}
      <div className="author-actions">
        <button className="btn-primary" disabled={busy || after < 0} onClick={buy}>
          {busy ? "Buying…" : l.priceCents === 0 ? "Get it" : `Pay ${euro(l.priceCents, l.currency)}`}
        </button>
        <button className="btn-secondary" onClick={props.onClose}>
          Cancel
        </button>
      </div>
    </Dialog>
  );
}

function ReportDialog({ l, onClose }: { l: Listing; onClose: () => void }) {
  const [grounds, setGrounds] = useState<Grounds>("copyright");
  const [details, setDetails] = useState("");
  const [contact, setContact] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function send() {
    setBusy(true);
    setError(null);
    try {
      await reportListing(l.id, grounds, details, contact);
      setSent(true);
    } catch (e) {
      setError(errText(e, "Could not send the report."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog title={`Report “${l.title}”`} onClose={onClose}>
      {sent ? (
        <>
          <p>Thank you. mindSwipe checks the report; the listing may be hidden meanwhile. Both sides are told the decision.</p>
          <div className="author-actions">
            <button className="btn-primary" onClick={onClose}>
              Close
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="cls-share-options" role="radiogroup" aria-label="What is wrong">
            {GROUNDS.map((g) => (
              <label key={g.value} className={`cls-share-option ${grounds === g.value ? "on" : ""}`}>
                <input type="radio" name="grounds" checked={grounds === g.value} onChange={() => setGrounds(g.value)} />
                <span>{g.label}</span>
              </label>
            ))}
          </div>
          <textarea
            className="mk-textarea"
            rows={4}
            value={details}
            placeholder="What exactly, and where? E.g. “Questions 3–5 are copied from textbook X, page 42.” For a court order: its reference."
            aria-label="Details"
            onChange={(e) => setDetails(e.target.value)}
          />
          <input
            className="mk-input"
            value={contact}
            placeholder="How to reach you (optional): e-mail or phone, for questions about the report"
            aria-label="Contact"
            onChange={(e) => setContact(e.target.value)}
          />
          {error && <p className="form-error">{error}</p>}
          <div className="author-actions">
            <button className="btn-primary" disabled={busy || !details.trim()} onClick={send}>
              {busy ? "Sending…" : "Send report"}
            </button>
            <button className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
          </div>
        </>
      )}
    </Dialog>
  );
}

// --- preview ---------------------------------------------------------------------------
function TryPreview({ id, onBack }: { id: number; onBack: () => void }) {
  const loaded = useLoad(() => getListing(id).catch(() => null), [id]);
  const [feedback, setFeedback] = useState<Record<number, PartFeedback>>({});
  const onCheck = useCallback(
    async (answers: Parameters<typeof checkPreview>[1]) => {
      try {
        const fb = await checkPreview(id, answers);
        setFeedback((cur) => {
          const next = { ...cur };
          for (const f of fb) next[f.partId] = f;
          return next;
        });
      } catch (e) {
        throw new Error(errText(e, "Could not check. Try again."));
      }
    },
    [id]
  );
  const l = loaded.data;
  if (l === undefined) return <div className="splash">Loading…</div>;
  if (l === null || l.preview.length === 0)
    return <Unavailable backLabel="← Listing" onBack={onBack} message="There is nothing to try for this listing." />;
  return (
    <QuestionPlayer
      title={l.title}
      sub={`Preview: ${l.preview.length} of ${l.questions} questions · by ${l.author}`}
      questions={l.preview}
      totalPoints={l.previewPoints}
      feedback={feedback}
      summaryNote={<p className="cls-muted">That was the preview. The full list has {l.questions} questions.</p>}
      onCheck={onCheck}
      onClose={onBack}
      backLabel="← Listing"
      closeLabel="Back to the listing"
    />
  );
}

// --- my sales --------------------------------------------------------------------------
function Sales({ onOpen, onOpenClass }: { onOpen: (id: number) => void; onOpenClass: (path: string) => void }) {
  const loaded = useLoad(getMySales, [], "Could not load your sales.");
  const [error, setError] = useState<string | null>(null);
  const s = loaded.data;
  if (loaded.error) return <p className="form-error">{loaded.error}</p>;
  if (!s) return <p className="sec-empty">Loading…</p>;
  const income = s.listings.reduce((n, l) => n + l.incomeCents, 0);

  async function withdraw(l: Listing) {
    const ok = await ask({
      title: `Withdraw “${l.title}”?`,
      message: "It leaves the marketplace. Everyone who bought it keeps their copy and licence.",
      confirm: "Withdraw",
      danger: true,
    });
    if (!ok) return;
    try {
      await withdrawListing(l.id);
      loaded.setData((x) => x && { ...x, listings: x.listings.map((y) => (y.id === l.id ? { ...y, status: "withdrawn" } : y)) });
    } catch (e) {
      setError(errText(e, "Could not withdraw."));
    }
  }

  return (
    <>
      <h1 className="mk-h1">My sales</h1>
      <p className="cls-muted mk-lead">
        To sell a list: open it in <button className="link" onClick={() => onOpenClass("/lists")}>Exercise lists</button> and choose
        “Sell…”. Income so far: <b>{euro(income)}</b> (after the platform fee).
      </p>
      {error && <p className="form-error">{error}</p>}
      {s.listings.length === 0 ? (
        <p className="sec-empty">You don't sell anything yet.</p>
      ) : (
        <table className="mk-table">
          <thead>
            <tr>
              <th>Listing</th>
              <th>Status</th>
              <th>Price</th>
              <th>Buyers</th>
              <th>Income</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {s.listings.map((l) => (
              <tr key={l.id}>
                <td>
                  <button className="link" onClick={() => onOpen(l.id)}>
                    {l.title}
                  </button>{" "}
                  <span className="cls-muted">v{l.version}</span>
                </td>
                <td>
                  <StatusTag status={l.status} />
                </td>
                <td>
                  <PriceTag l={l} />
                </td>
                <td>{l.buyers}</td>
                <td>{euro(l.incomeCents)}</td>
                <td>
                  {l.status === "live" && (
                    <button className="btn-secondary btn-sm" onClick={() => withdraw(l)}>
                      Withdraw
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {s.sales.length > 0 && (
        <>
          <h2 className="sec-title">Latest sales</h2>
          <table className="mk-table">
            <tbody>
              {s.sales.map((x, i) => (
                <tr key={i}>
                  <td>{new Date(x.at).toLocaleDateString()}</td>
                  <td>
                    {x.listing} <span className="cls-muted">v{x.version}</span>
                  </td>
                  <td>{x.buyer}</td>
                  <td>
                    {x.priceCents === 0 ? "free" : euro(x.priceCents)}
                    {x.refunded && <span className="cls-muted"> · refunded</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  );
}

function StatusTag({ status }: { status: Listing["status"] }) {
  const label = { live: "on sale", suspended: "hidden: report", removed: "removed", withdrawn: "withdrawn" }[status];
  return <span className={`mk-status mk-status-${status}`}>{label}</span>;
}

// --- wallet ----------------------------------------------------------------------------
const KIND_LABEL: Record<string, string> = {
  demo_credit: "Demo credit",
  grant: "Credit",
  purchase: "Purchase",
  refund: "Refund",
  adjustment: "Correction",
};

function WalletView({ wallet, onOpen }: { wallet: Wallet | null; onOpen: (id: number) => void }) {
  if (wallet === null) return <p className="sec-empty">Teachers and authors have a balance to buy with.</p>;
  return (
    <>
      <h1 className="mk-h1">Balance: {euro(wallet.balanceCents, wallet.currency)}</h1>
      <p className="cls-muted mk-lead">
        A demo: everyone starts with demo credit, and no real money comes in or goes out. When you sell, you get the price less
        the platform fee of {(wallet.feeBasisPoints / 100).toLocaleString("de-DE")} %.
      </p>
      <table className="mk-table">
        <tbody>
          {wallet.entries.map((e, i) => (
            <tr key={i}>
              <td>{new Date(e.at).toLocaleDateString()}</td>
              <td>{KIND_LABEL[e.kind] ?? e.kind}</td>
              <td>
                {e.listingId ? (
                  <button className="link" onClick={() => onOpen(e.listingId!)}>
                    {e.memo}
                  </button>
                ) : (
                  e.memo
                )}
                {e.kind === "purchase" && e.amountCents > 0 && <span className="cls-muted"> · sale</span>}
              </td>
              <td className={`mk-amount ${e.amountCents < 0 ? "out" : "in"}`}>
                {e.amountCents > 0 ? "+" : ""}
                {euro(e.amountCents, wallet.currency)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

// --- staff: takedown cases ----------------------------------------------------------------
function Staff({ onOpen, onWallet }: { onOpen: (id: number) => void; onWallet: () => void }) {
  const loaded = useLoad(getStaffCases, [], "Could not load the reports.");
  const [deciding, setDeciding] = useState<TakedownCase | null>(null);
  const cases = loaded.data;
  if (loaded.error) return <p className="form-error">{loaded.error}</p>;
  if (!cases) return <p className="sec-empty">Loading…</p>;
  const grounds = (g: Grounds) => GROUNDS.find((x) => x.value === g)?.label ?? g;
  return (
    <>
      <h1 className="mk-h1">Reports</h1>
      <p className="cls-muted mk-lead">
        Notices about listings. Hide a listing while you check; remove it, block buyers' copies and refund them when the material
        breaks rights or the law. Give reasons: the author and the reporter are told.
      </p>
      {cases.length === 0 && <p className="sec-empty">No reports.</p>}
      {cases.map((k) => (
        <div className={`mk-case mk-case-${k.status}`} key={k.id}>
          <div className="mk-case-head">
            <b>#{k.id}</b>{" "}
            <button className="link" onClick={() => onOpen(k.listingId)}>
              {k.listing}
            </button>{" "}
            <span className="cls-muted">by {k.author}</span> <StatusTag status={k.listingStatus} />
            <span className="cls-grow" />
            <span className="mk-status">{k.status}</span>
          </div>
          <p>
            <b>{grounds(k.grounds)}.</b> {k.details}
          </p>
          <p className="cls-muted">
            Received {new Date(k.receivedAt).toLocaleString()} from {k.reporter ?? "a visitor"}
            {k.contact && ` (${k.contact})`} · {k.buyers} {k.buyers === 1 ? "buyer" : "buyers"}, {k.paidBuyers} paid
            {k.reasons && (
              <>
                <br />
                Decision: {k.reasons}
              </>
            )}
          </p>
          {(k.status === "open" || k.status === "suspended") && (
            <button className="btn-secondary btn-sm" onClick={() => setDeciding(k)}>
              Decide…
            </button>
          )}
        </div>
      ))}
      {deciding && (
        <DecideDialog
          k={deciding}
          onClose={() => setDeciding(null)}
          onDone={() => {
            setDeciding(null);
            onWallet();
            void getStaffCases().then((c) => loaded.setData(c));
          }}
        />
      )}
    </>
  );
}

function DecideDialog({ k, onClose, onDone }: { k: TakedownCase; onClose: () => void; onDone: () => void }) {
  const [action, setAction] = useState<"suspend" | "restore" | "remove" | "dismiss">(k.status === "open" ? "suspend" : "remove");
  const [reasons, setReasons] = useState("");
  const [block, setBlock] = useState(true);
  const [refund, setRefund] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const options: { value: typeof action; label: string; text: ReactNode }[] = [
    { value: "suspend", label: "Hide while checking", text: "The listing leaves the marketplace; buyers keep using their copies." },
    { value: "remove", label: "Remove", text: "The listing is gone for good." },
    { value: "restore", label: "Restore", text: "The report was unfounded: back on sale." },
    { value: "dismiss", label: "Dismiss the report", text: "Nothing changes." },
  ];
  async function decide() {
    setBusy(true);
    setError(null);
    try {
      const r = await staffDecide(k.id, action, reasons, action === "remove" && block, action === "remove" && refund);
      if (action === "remove")
        setResult(`Removed. ${r.blockedLicences} copies blocked, ${r.archivedTasks} handed-out lists archived, ${r.refunds} refunds.`);
      else onDone();
    } catch (e) {
      setError(errText(e, "Could not decide."));
    } finally {
      setBusy(false);
    }
  }
  if (result)
    return (
      <Dialog title={`Report #${k.id}`} onClose={onDone}>
        <p>{result}</p>
        <div className="author-actions">
          <button className="btn-primary" onClick={onDone}>
            Done
          </button>
        </div>
      </Dialog>
    );
  return (
    <Dialog title={`Report #${k.id}: “${k.listing}”`} onClose={onClose}>
      <div className="cls-share-options" role="radiogroup" aria-label="Decision">
        {options.map((o) => (
          <label key={o.value} className={`cls-share-option ${action === o.value ? "on" : ""}`}>
            <input type="radio" name="action" checked={action === o.value} onChange={() => setAction(o.value)} />
            <span>
              <b>{o.label}</b>
              <br />
              <span className="cls-muted">{o.text}</span>
            </span>
          </label>
        ))}
      </div>
      {action === "remove" && (
        <div className="mk-checks">
          <label>
            <input type="checkbox" checked={block} onChange={(e) => setBlock(e.target.checked)} /> Block buyers' copies ({k.buyers}): they
            can't be handed out again, and lists already handed out are archived
          </label>
          <label>
            <input type="checkbox" checked={refund} onChange={(e) => setRefund(e.target.checked)} /> Refund the {k.paidBuyers} paid{" "}
            {k.paidBuyers === 1 ? "sale" : "sales"} from the author's balance
          </label>
        </div>
      )}
      <textarea
        className="mk-textarea"
        rows={3}
        value={reasons}
        placeholder={action === "suspend" ? "Note (optional)" : "Reasons, for the author and the reporter"}
        aria-label="Reasons"
        onChange={(e) => setReasons(e.target.value)}
      />
      {error && <p className="form-error">{error}</p>}
      <div className="author-actions">
        <button className={action === "remove" ? "btn-danger" : "btn-primary"} disabled={busy || (action !== "suspend" && !reasons.trim())} onClick={decide}>
          {busy ? "Saving…" : "Decide"}
        </button>
        <button className="btn-secondary" onClick={onClose}>
          Cancel
        </button>
      </div>
    </Dialog>
  );
}
