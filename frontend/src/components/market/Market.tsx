import { useCallback, useEffect, useState } from "react";
import type { Identity } from "../../types";
import { euro, getWallet, type Wallet } from "../../api";
import TopBar from "../TopBar";
import Browse from "./Browse";
import ListingView from "./ListingView";
import TryPreview from "./TryPreview";
import Sales from "./Sales";
import WalletView from "./WalletView";
import Staff from "./Staff";
import { navigate, usePath } from "../../nav";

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

function pageOf(p: string): Page {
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

interface Props {
  identity: Identity;
  onClose: () => void;
  /** Opens a classroom page, e.g. "/lists". */
  onOpenClass: (path: string) => void;
}

export default function Market({ identity, onClose, onOpenClass }: Props) {
  const pg = pageOf(usePath());
  const [wallet, setWallet] = useState<Wallet | null | undefined>(undefined);
  const trader = identity.role === "teacher" || identity.role === "author" || identity.role === "tenant_admin";

  const reloadWallet = useCallback(() => {
    if (!trader) return setWallet(null);
    getWallet().then(setWallet, () => setWallet(null));
  }, [trader]);
  useEffect(reloadWallet, [reloadWallet]);

  const go = (next: Page) => {
    navigate(pathOf(next));
    window.scrollTo({ top: 0 });
  };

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
