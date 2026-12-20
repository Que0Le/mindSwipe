import { useEffect, useState } from "react";
import type { QSet, Question } from "../../types";
import { euro, getListing, getMySales, getWallet, parseEuro, publishListing, type Listing, type Wallet } from "../../api";
import Dialog from "../classroom/Dialog";
import RichText from "../RichText";
import { useAction } from "../useAction";

/** The declaration (docs/MARKETPLACE.md, section 5), version 1. The server
 *  keeps which version the author confirmed, for every listing version. */
export const DECLARATION = [
  "I made this material myself, or I hold the rights to sell it, including every text, picture and recording in it.",
  "It contains no exercises, texts or pictures copied or closely reworded from textbooks or other published material. Naming the textbook it fits is fine.",
  "It contains no personal data of pupils or other people.",
  "I know that mindSwipe may hide or remove it, and the copies made from it, if someone reports a breach of rights or the law, if a court or authority orders it, or if this declaration is untrue. Sales of removed material can be reversed from my balance.",
  "I allow mindSwipe to show the listing and its preview, and to deliver copies to buyers under the marketplace licence.",
];

/** Put one of my lists on the marketplace, or publish a new version of its
 *  listing. Every publish needs the declaration again. */
export default function SellDialog(props: {
  set: QSet;
  questions: Question[];
  onClose: () => void;
  onPublished: (listingId: number) => void;
}) {
  const { set, questions } = props;
  const [wallet, setWallet] = useState<Wallet | null | undefined>(undefined);
  const [current, setCurrent] = useState<Listing | null | undefined>(undefined);
  const [title, setTitle] = useState(set.title);
  const [description, setDescription] = useState("");
  const [subject, setSubject] = useState(set.subject ?? "");
  const [grade, setGrade] = useState("");
  const [topics, setTopics] = useState(set.tags.join(", "));
  const [series, setSeries] = useState("");
  const [edition, setEdition] = useState("");
  const [chapters, setChapters] = useState("");
  const [price, setPrice] = useState("4,90");
  const [preview, setPreview] = useState<number[]>([1]);
  const [agreed, setAgreed] = useState(false);
  const { busy, error, run } = useAction();

  useEffect(() => {
    getWallet().then(setWallet, () => setWallet(null));
    getMySales().then(
      (s) => {
        const l = s.listings.find((x) => x.sourceSetId === set.id && x.status !== "removed") ?? null;
        setCurrent(l);
        if (l) {
          setTitle(l.title);
          setDescription(l.description);
          setSubject(l.subject ?? "");
          setGrade(l.grade ?? "");
          setTopics(l.topics.join(", "));
          setSeries(l.textbook.series ?? "");
          setEdition(l.textbook.edition ?? "");
          setChapters(l.textbook.chapters ?? "");
          setPrice(l.priceCents === 0 ? "0" : euro(l.priceCents).replace(/\s*€$/, ""));
          // the preview picked last time (a preview question's id is its number in the list)
          // if this fails, the preview starts empty: the seller picks again
          getListing(l.id).then((page) => page && setPreview(page.preview.map((q) => q.id)), () => {});
        }
      },
      () => setCurrent(null)
    );
  }, [set.id]);

  if (wallet === undefined || current === undefined)
    return (
      <Dialog title="Sell on the marketplace" onClose={props.onClose}>
        <p className="sec-empty">Loading…</p>
      </Dialog>
    );
  if (wallet === null)
    return (
      <Dialog title="Sell on the marketplace" onClose={props.onClose}>
        <p>Only teachers and authors can sell.</p>
      </Dialog>
    );

  const cents = parseEuro(price);
  const priceOk = cents != null && (cents === 0 || cents >= wallet.minPriceCents);
  const fee = cents ? Math.round((cents * wallet.feeBasisPoints) / 10000) : 0;
  const togglePreview = (n: number) =>
    setPreview((p) => (p.includes(n) ? p.filter((x) => x !== n) : p.length < wallet.previewMax ? [...p, n].sort((a, b) => a - b) : p));

  async function publish() {
    if (cents == null) return;
    await run(
      async () => {
        const id = await publishListing(
          set.id,
          {
            title: title.trim(),
            description: description.trim(),
            subject: subject.trim(),
            grade: grade.trim(),
            topics: topics.split(",").map((t) => t.trim()).filter(Boolean),
            textbook: Object.fromEntries(
              Object.entries({ series: series.trim(), edition: edition.trim(), chapters: chapters.trim() }).filter(([, v]) => v)
            ),
            priceCents: cents,
            preview,
          },
          wallet!.declarationVersion
        );
        props.onPublished(id);
      },
      "Could not publish.",
      { leaving: true }
    );
  }

  return (
    <Dialog title={current ? `Update “${current.title}” on the marketplace` : "Sell on the marketplace"} onClose={props.onClose} wide>
      {current && (
        <p className="cls-notice">
          On sale as version {current.version} ({current.buyers} {current.buyers === 1 ? "buyer" : "buyers"}). If the questions changed,
          this publishes version {current.version + 1}; buyers can take it for free. Price and description change at once.
        </p>
      )}
      <div className="mk-form">
        <label>
          Title
          <input className="mk-input" value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="mk-wide">
          Description, shown to everyone
          <textarea
            className="mk-textarea"
            rows={3}
            value={description}
            placeholder="What it practises, for whom, how long it takes, what makes it good …"
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        <label>
          Subject
          <input className="mk-input" value={subject} onChange={(e) => setSubject(e.target.value)} />
        </label>
        <label>
          Grade
          <input className="mk-input" value={grade} placeholder="e.g. 9" onChange={(e) => setGrade(e.target.value)} />
        </label>
        <label className="mk-wide">
          Topics, separated by commas
          <input className="mk-input" value={topics} onChange={(e) => setTopics(e.target.value)} />
        </label>
        <fieldset className="mk-wide mk-book-fields">
          <legend>Fits textbook (optional)</legend>
          <input className="mk-input" value={series} placeholder="Series, e.g. A123" aria-label="Textbook series" onChange={(e) => setSeries(e.target.value)} />
          <input className="mk-input" value={edition} placeholder="Edition, e.g. Berlin 2024" aria-label="Edition" onChange={(e) => setEdition(e.target.value)} />
          <input className="mk-input" value={chapters} placeholder="Chapters, e.g. 3–5" aria-label="Chapters" onChange={(e) => setChapters(e.target.value)} />
        </fieldset>
        <label>
          Price in €
          <input className="mk-input" value={price} inputMode="decimal" onChange={(e) => setPrice(e.target.value)} />
          <small className={priceOk ? "cls-muted" : "form-error"}>
            {!priceOk
              ? `0 (free) or at least ${euro(wallet.minPriceCents)}`
              : cents === 0
                ? "Free"
                : `You get ${euro(cents! - fee)} per sale (platform fee ${euro(fee)})`}
          </small>
        </label>
      </div>

      <h3 className="mk-h3">
        Preview: questions anyone may try ({preview.length} of at most {wallet.previewMax})
      </h3>
      <div className="mk-preview-pick">
        {questions.map((q, i) => (
          <label key={q.id ?? i} className={preview.includes(i + 1) ? "on" : ""}>
            <input type="checkbox" checked={preview.includes(i + 1)} onChange={() => togglePreview(i + 1)} />
            <b>{i + 1}.</b> <RichText text={q.text.length > 90 ? q.text.slice(0, 90) + " …" : q.text} />
          </label>
        ))}
      </div>

      <h3 className="mk-h3">Declaration</h3>
      <ol className="mk-declaration">
        {DECLARATION.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ol>
      <label className="mk-agree">
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} /> I confirm all of the above.
      </label>
      <p className="cls-muted">
        Buyers get a licence for themselves: use with their own classes, change their copy, no passing on. Your list stays yours; later
        edits go on sale only when you publish them here.
      </p>

      {error && <p className="form-error">{error}</p>}
      <div className="author-actions">
        <button className="btn-primary" disabled={busy || !agreed || !priceOk || !title.trim()} onClick={publish}>
          {busy ? "Publishing…" : current ? "Publish update" : cents === 0 ? "Publish for free" : `Sell for ${euro(cents!)}`}
        </button>
        <button className="btn-secondary" onClick={props.onClose}>
          Cancel
        </button>
      </div>
    </Dialog>
  );
}
