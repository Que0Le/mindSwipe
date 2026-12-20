import { useState, type ReactNode } from "react";
import { getStaffCases, GROUNDS, staffDecide, type Grounds, type TakedownCase } from "../../api";
import Dialog from "../classroom/Dialog";
import { errText } from "../../errors";
import { useLoad } from "../useLoad";
import { StatusTag } from "./shared";
import { useAction } from "../useAction";

// /market/staff: takedown cases, for platform staff.
export default function Staff({ onOpen, onWallet }: { onOpen: (id: number) => void; onWallet: () => void }) {
  const loaded = useLoad(getStaffCases, [], "Could not load the reports.");
  const [deciding, setDeciding] = useState<TakedownCase | null>(null);
  const [error, setError] = useState<string | null>(null);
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
      {error && <p className="form-error">{error}</p>}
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
            getStaffCases().then(
              (c) => loaded.setData(c),
              (e) => setError(errText(e, "Decided. Reload the page to see the reports as they are now."))
            );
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
  const { busy, error, run } = useAction();
  const [result, setResult] = useState<string | null>(null);
  // Hiding is for a listing on sale, restoring for a hidden one.
  const hidden = k.status === "suspended";
  const options: { value: typeof action; label: string; text: ReactNode }[] = [
    ...(hidden
      ? []
      : [{ value: "suspend" as const, label: "Hide while checking", text: "The listing leaves the marketplace; buyers keep using their copies." }]),
    { value: "remove", label: "Remove", text: "The listing is gone for good." },
    ...(hidden ? [{ value: "restore" as const, label: "Restore", text: "The report was unfounded: back on sale." }] : []),
    { value: "dismiss", label: "Dismiss the report", text: hidden ? "The listing stays hidden." : "Nothing changes." },
  ];
  const decide = () =>
    run(async () => {
      const r = await staffDecide(k.id, action, reasons, action === "remove" && block, action === "remove" && refund);
      if (action === "remove")
        setResult(`Removed. ${r.blockedLicences} copies blocked, ${r.archivedTasks} handed-out lists archived, ${r.refunds} refunds.`);
      else onDone();
    }, "Could not decide.");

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
