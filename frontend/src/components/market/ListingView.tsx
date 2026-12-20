import { useState } from "react";
import type { Identity } from "../../types";
import {
  buyListing,
  euro,
  getListing,
  GROUNDS,
  reportListing,
  takeListingUpdate,
  type Grounds,
  type Listing,
  type ListingPage,
  type Wallet,
} from "../../api";
import Dialog from "../classroom/Dialog";
import { Unavailable } from "../classroom/BackBar";
import { errText } from "../../errors";
import { useLoad } from "../useLoad";
import { LICENCE_NO, LICENCE_YES, PriceTag, textbookLabel } from "./shared";
import { useAction } from "../useAction";

// /market/<id>: one listing, buying it, reporting it.
export default function ListingView(props: {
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
            getListing(id).then(
              (x) => x && loaded.setData(x),
              () => setError("Bought. Reload the page to see the listing as it is now.")
            );
          }}
        />
      )}
      {reporting && <ReportDialog l={l} onClose={() => setReporting(false)} />}
    </article>
  );
}

function BuyDialog(props: { l: ListingPage; wallet: Wallet; tenantId: number; onClose: () => void; onBought: () => void }) {
  const { l, wallet } = props;
  const { busy, error, run } = useAction();
  const after = wallet.balanceCents - l.priceCents;
  const buy = () =>
    run(
      async () => {
        await buyListing(l.id, props.tenantId);
        props.onBought();
      },
      "Could not buy.",
      { leaving: true }
    );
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
  const [sent, setSent] = useState(false);
  const { busy, error, run } = useAction();
  const send = () =>
    run(async () => {
      await reportListing(l.id, grounds, details, contact);
      setSent(true);
    }, "Could not send the report.");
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
