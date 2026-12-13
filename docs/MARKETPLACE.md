# Marketplace: sell and buy exercise lists (concept)

*Status: concept for the demo, 2026-12-13. Nothing built yet.*

Anyone can put one of their own lists on the marketplace and set a price.
Anyone can buy it. The buyer gets a **licence for themselves** and a copy in
their library, which they may change and hand out to their own classes. Money
is an **on-platform balance in euro**: for the demo everyone gets a starting
balance, and no money comes in or goes out. The model is the usual one of
online marketplaces (app stores, stock photos, teacher marketplaces): personal
licences, a wallet, a platform that hosts but does not check every item, and
takedown when someone has a right to demand it.

This is not legal advice. Before real money or real sellers, the terms, the
declaration and the takedown process need a lawyer (see "Later").

## 1. Words

| Word | Meaning |
|---|---|
| **Author** | Whoever puts a list on the marketplace. Stays the author for good (German copyright can't be sold, only licences). |
| **Listing** | A list on the marketplace: a frozen version of the author's list, with a public description, price and preview. |
| **Buyer** | A signed-in person who buys a listing. Holds the licence. |
| **Licence** | The buyer's right to use the listing, as set out in section 3. One per buyer and listing. |
| **Copy** | The list the buyer gets in their library. It remembers the listing, version and licence it came from. |
| **Derived list** | A copy the buyer has changed (A123-sub-advance). Still bound by the same licence. |
| **Wallet** | A person's balance in euro, kept as a ledger. |
| **Platform** | mindSwipe as operator, with staff who handle takedowns. |

## 2. The demo: in and out

**In:** publishing listings, a marketplace page with search and preview, buying
with the balance, the licence and the copy, attribution, the declaration, and
takedown by platform staff.

**Out (later, section 11):** paying in or out, payment processors, other
currencies, school purchases and school allowances, ratings, VAT and tax
reporting, payouts to authors.

## 3. The licence (one kind for now: individual)

A licence belongs to **one person**, not to their school.

The buyer may:
- use the list with **their own classes**: hand it out, show it, practise it;
- **change** their copy, keep several versions, rename it;
- keep it **for good**, even if the author withdraws the listing;
- take **updates** of the same listing for free (the author fixes a mistake).

The buyer may not:
- give it to colleagues, share it by link or make it public;
- put it, or anything derived from it, on the marketplace;
- export it for use outside mindSwipe (there is no export of licensed lists).

A listing with price 0 € is free, under the same licence. (Open licences such as
CC-BY for free listings: later.)

The app enforces what it can (section 8). Everything else is in the terms
buyers accept.

## 4. The wallet

- Amounts are **whole cents** (`4,90 €` is `490`), with a currency code, `EUR`
  for now. Other currencies later: one wallet per currency, no exchange.
- The balance is **never stored**, only derived from a **ledger**: every
  movement is a transaction with two or more entries that add up to zero
  (buyer −490, author +490). Entries are never changed or deleted; a mistake
  is fixed by a new transaction that reverses it.
- Accounts: one per person, plus platform accounts (**demo credit**, **fees**,
  later **payment processor**).
- **Demo credit:** every account gets a starting balance once (proposal:
  100,00 €), booked from the demo-credit account and shown as "demo credit".
  Staff can grant more.
- **Platform fee:** a rate per sale, booked to the fees account. 0 % in the
  demo, but the bookings exist so the split is visible from day one.
- A balance can't go below zero. No cash in, no cash out.

## 5. Publishing a listing

Anybody with an account can publish. There is no review before; the platform
reacts to notices (section 9).

1. In the library, on one of **their own** lists: *Sell on the marketplace*.
2. The author fills in:
   - title and **public description** (separate from the private note);
   - subject, grade (Klassenstufe), topics;
   - **fits textbook** (optional): series, edition, chapters. As data, not only
     a tag, so buyers can search "everything for my book";
   - **price** (0 € or from 0,50 €);
   - **preview**: which questions visitors may try before buying (proposal: up
     to 3, played without the answer keys).
3. The author must confirm the **declaration** (below). Without it, no listing.
4. The listing goes live at once. It is a **frozen version**: later edits to
   the author's list are not sold until the author publishes them as a new
   version. Buyers then see "update available", as with templates today.

Only **original** lists can be listed: a copy of a licensed list (or a list with
questions taken from one) can't. Pictures and recordings must be the author's
own uploads.

### The declaration

Shown in full, every time a listing or a new version is published. Stored with
who, when, which listing version and which declaration text version.

> I confirm that:
> 1. I made this material myself, or I hold the rights to sell it, including
>    every text, picture and recording in it.
> 2. It contains no exercises, texts or pictures copied or closely reworded
>    from textbooks or other published material. Naming the textbook it fits
>    is fine.
> 3. It contains no personal data of pupils or other people.
> 4. I know that mindSwipe may hide or remove it, and the copies made from it,
>    if someone reports a breach of rights or the law, if a court or authority
>    orders it, or if this declaration is untrue. Sales of removed material can
>    be reversed from my balance.
> 5. I allow mindSwipe to show the listing and its preview, and to deliver
>    copies to buyers under the marketplace licence.

## 6. Finding and buying

**Marketplace page** (new top-level page, next to Explore):
- search box; filters: subject, grade, textbook, free or paid;
- cards: title, author, price, number of questions, number of buyers;
- the wallet balance in the corner.

**Listing page:** description, textbook fit, topics, number of questions and
parts, the preview questions to try, the licence in plain words, the author,
version and date. One button: *Buy for 4,90 €*, or *Get for free*, or
*In your library* if already bought. Authors can't buy their own listings.

**Buying** (one database call, all or nothing):
1. Confirm dialog: price, balance after, what the licence allows.
2. The server checks the balance, books the transaction, creates the licence
   and puts the copy in the buyer's library.
3. The buyer lands on the copy, ready to edit or hand out.

## 7. Using and changing

The copy is an ordinary list in the buyer's library: edit it, rename it, hand it
out. It carries its origin: listing, version, licence, and the author's credit.
Copying it again inside one's own library keeps the same origin.

In the example: T1 buys *A123-subplimental* (P1, version 3), changes it into
*A123-sub-advance* and hands it out to 8b and 9a. Students practise it like any
other list.

## 8. What the app enforces

| Where | Rule |
|---|---|
| Sharing (`set_visibility`) | A list with a licence origin stays private: no link, no Explore. |
| Marketplace | A list with a licence origin can't be listed. |
| Handing out | Only the licence holder hands it out (lists are owner-bound already). |
| Copying | Copies inherit the origin; other people can't copy a licensed list. |
| Export | None for licensed lists. |
| Withdrawal | If the author withdraws a listing, buyers keep their copies. |
| Takedown | Staff can block a listing and, where needed, all copies (section 9). |

## 9. Takedown

The platform hosts what others publish and must act when it learns of a breach.
It keeps the right to remove material.

**Grounds:**
- a notice from a rights holder (e.g. a publisher's takedown letter);
- a court order or an order from an authority;
- clearly unlawful content;
- a false declaration (copied textbook exercises, someone else's pictures,
  personal data).

**Process:**
1. **Notice** through a report form on every listing, or by letter or e-mail.
   Recorded as a case: who, what, which listing, grounds, received when.
2. **Hide** the listing while the case is open (status *suspended*). Existing
   copies keep working, unless the content is clearly unlawful.
3. **Tell the author** the reason; the author can reply.
4. **Decide:** restore, or remove. With the reasons, to both sides.
5. **If removed:**
   - the listing is gone from the marketplace;
   - copies are **blocked** where the material itself infringes: buyers see why,
     students see "This material is no longer available";
   - sales can be reversed from the author's balance (refund to buyers);
   - repeat offenders lose the right to publish.

Every case and decision is kept.

## 10. Who sees what

| Who | Sees |
|---|---|
| **Student** | The credit line: "© P1 · adapted by T1", with the titles. Nothing about price, licence or purchase. |
| **Buyer (T1)** | The full origin: listing, version, author, licence in plain words, purchase date and price, order number, updates. |
| **Author (P1)** | Sales per listing and version, buyers' display names, income. Never classes, students or results. At most, all-school totals ("practised by 340 students"). |
| **Platform staff** | Everything needed for cases and corrections: listings, licences, ledger, declarations. |
| **Visitor** | The listing page and the preview, without answer keys. |

Answer keys never reach students' devices (graded on the server, as now). That
protects what authors sell better than a PDF does.

## 11. Later

**Money:**
- Top up with a payment processor (cards, PayPal, SEPA), or pay a listing
  directly without a balance.
- Payouts to authors: needs identity checks of sellers, a payment provider
  built for marketplaces (e.g. Stripe Connect, Mollie), VAT for digital sales in
  the EU, reporting of sellers' income to the tax office, consumer rights
  (withdrawal for digital content), terms and a legal notice.
- More currencies (one wallet each).

**Schools:**
- School wallet; the school buys a **school licence** for all its teachers.
- **Allowance:** the school gives each teacher a budget per semester, spendable
  only on the marketplace, expiring at the end of the semester.
- Pay by invoice.

**Marketplace:**
- Ratings and reviews by buyers who used the list with a class.
- Bundles, discounts, free previews of whole topics.
- Other licences: school, open (CC-BY, CC-BY-SA) for free listings, and "may
  sell derived lists" with a revenue share for the original author.
- Selling single questions, not only whole lists.

## 12. Data (sketch)

```
wallet_account   id, owner_user | owner_org | system name, currency
ledger_txn       id, kind (demo_credit, purchase, refund, fee, adjustment), ref, created_by, created_at
ledger_entry     txn_id, account_id, amount_cents (signed)      -- each txn sums to 0
listing          id, author_id, source_set_id, status (live, suspended, removed, withdrawn),
                 title, description, subject, grade, topics, textbook jsonb,
                 price_cents, currency, current_version, created_at
listing_version  listing_id, version, content (frozen questions), preview question ids, published_at
declaration      listing_id, version, user_id, text_version, accepted_at
licence          id, listing_id, holder_id, kind ('individual'), version_bought,
                 price_cents, txn_id, granted_at, blocked_at, block_reason
question_set     + licence_id, origin_listing_id, origin_version    -- the copy's origin
takedown_case    id, listing_id, received_at, from, grounds, status, decision, reasons, decided_by
```

Calls: `publish_listing`, `update_listing` (new version), `withdraw_listing`,
`buy_listing`, `my_wallet`, `grant_credit` (staff), `takedown_*` (staff).

## 13. Build order

1. Wallet: ledger, accounts, demo credit, balance in the top bar.
2. Listings: publish with the declaration, marketplace page, listing page with
   preview.
3. Buying: one call books the money, creates the licence and the copy.
4. Rules and credits: the checks in section 8, the credit line for students,
   the origin for buyers, sales for authors.
5. Takedown: report form, staff case page, suspend, block, refund.
6. Demo data: Frau Weber sells the grade-9 exam lists, Mr. Clarke the listening
   list, a few teachers with balances who have bought something.

## 14. Decided (December 2026)

- Starting balance: 100,00 € demo credit, booked on the first look at the wallet.
- Platform fee: 10 %, shown to the author before publishing ("you get … per sale").
- Minimum price: 0,50 €; 0 means free. Maximum 1.000 €.
- Who trades: teachers and authors (and school admins). Students don't see the
  marketplace; they see the credit line on a bought list they were given.
- Preview: up to 3 questions, chosen by the author.
- Staff: a flag on the user (`platform_staff`). Demo account "mindSwipe Support"
  (supabase/seed/market/support.sql).
- One open report per person and listing.

## 15. Status

Built on the branch `marketplace`, running on the dev box only:

- Migration 0038: wallet and ledger, listings with versions, declaration,
  licences, licensed copies, takedown cases, staff decisions (with block and refund).
- App: /market (search, filters), /market/<id> (listing, licence in plain words,
  buy, report), /market/<id>/try (preview), /market/sales, /market/wallet,
  /market/staff (reports). "Sell…" on own lists in the library; a bought copy
  shows its origin and licence and can't be shared or sold; a handed-out
  bought list shows "© author … under licence" to students.
- Demo data: supabase/seed/market/seed.mjs.
