import { useState } from "react";
import { euro, getMySales, withdrawListing, type Listing } from "../../api";
import { errText } from "../../errors";
import { useLoad } from "../useLoad";
import { ask } from "../Ask";
import { PriceTag, StatusTag } from "./shared";

// /market/sales: the seller's listings and latest sales.
export default function Sales({ onOpen, onOpenClass }: { onOpen: (id: number) => void; onOpenClass: (path: string) => void }) {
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
