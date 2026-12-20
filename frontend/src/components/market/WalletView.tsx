import { euro, type Wallet } from "../../api";

// /market/wallet: the balance and its bookings.
const KIND_LABEL: Record<string, string> = {
  demo_credit: "Demo credit",
  grant: "Credit",
  purchase: "Purchase",
  refund: "Refund",
  adjustment: "Correction",
};

export default function WalletView({ wallet, onOpen }: { wallet: Wallet | null; onOpen: (id: number) => void }) {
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
