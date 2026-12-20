import { useEffect, useRef, useState } from "react";
import { marketFacets, searchMarket, type Listing } from "../../api";
import { errText } from "../../errors";
import { useLoad } from "../useLoad";
import { navigate } from "../../nav";
import { PriceTag, textbookLabel } from "./shared";

// /market: search the listings, with filters.
const queryFromUrl = () => new URLSearchParams(window.location.search).get("q") ?? "";

export default function Browse({ onOpen }: { onOpen: (id: number) => void }) {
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
      navigate(query.trim() ? `/market?q=${encodeURIComponent(query.trim())}` : "/market", true);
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
