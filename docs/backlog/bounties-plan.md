# Bounties: plan (2026-12-09)

Owner request: a page of **bounties**, prices Dibbs will pay for specific items.
A student who has the item agrees to the price, picks a time and place when
Dibbs staff are available, and meets them there for the sale. Build a rough
version first; then load about 200 items, then add 10 a week based on what sold
most.

Status: plan only. Nothing built, committed or deployed.

## How it relates to what exists

"Get a Dibbs offer" (`backend/trpc/routes/dibbsOffer.ts`, `app/dibbs-offer/`)
is seller-asks, staff-prices-by-hand. A bounty is the reverse: Dibbs posts the
price first and the seller only says yes. Reuse from that feature:

- Staff identity: `isDibbsStaff` (`backend/dibbs/rules.ts`), `staffProcedure`,
  `components/dibbs-staff/StaffGate.tsx`.
- Meetup spots (`meetupSpots`, `campus.spots`), the 15-minute grid and 7-day
  horizon (`isSlotAligned`, `DIBBS_MEETUP_HORIZON_MS`), and the pickers
  (`components/SpotPicker.tsx`, `components/TimeSlotPicker.tsx`,
  `components/dibbs/MeetupPickerFlow.tsx`).
- Categories and conditions (`constants/campus.ts`, `categoryEnum`, `conditionEnum`).

New, because it does not exist anywhere today: **staff hours**. Dibbs-offer
meetups accept any time in the next 7 days and never check a staff schedule.

## Decisions taken as defaults (owner can change any of them)

| Question | Default in the rough build |
| --- | --- |
| Is the price firm? | Yes, if the item matches the bounty description when staff check it at the meetup. Staff can turn it down at inspection. Copy says exactly that. |
| How is the seller paid? | Outside the app, at the meetup. Staff tick "paid" by hand. No in-app payment, no payment-protection wording (owner decision 2026-11-06). |
| Who sets staff hours? | Staff add shifts in the app: a spot, a start and an end. Bookable times are the 15-minute slots inside shifts. |
| One campus or all? | A bounty belongs to one campus, like listings and spots. |
| Limits | Optional "we want N of these" per bounty; one open claim per seller per bounty. |
| Where does it live? | Tabs stay Browse, Sell, Community, Profile. Entry points: a card on Browse, a fourth choice on the Sell chooser, "My bounties" on Profile. |
| Texts | None. Email only if the existing Dibbs email queue can be reused without changes; otherwise in-app only for now. |

## Phase 1: rough build (this is what the build session does)

### Data (`backend/db/schema.ts`, one new migration)

- `bounties`: campus, title, category, description, "what we accept" text,
  minimum condition, `priceCents`, optional image, optional `quantityWanted`,
  status (`active`, `paused`, `retired`), `slug` (unique per campus, used by the
  catalog import), `isDemo`, created/updated, created-by staff id.
- `staffShifts`: campus, staff id, meetup spot, `startsAt`, `endsAt`.
- `bountyClaims`: bounty, seller, campus, **`priceCents` copied at claim time**
  (a later price change never alters a booked claim), seller's stated condition,
  optional note, shift, spot, `meetupStartsAt`, status (`booked`, `completed`,
  `cancelled_by_seller`, `cancelled_by_staff`, `no_show`, `declined_at_inspection`),
  `paidRecordedAt`, `paidRecordedBy`, `version`, timestamps.
- `bountyClaimEvents`: append-only log of who did what (same idea as `dibbsOfferEvents`).
- Double booking is blocked by the database, not only by code: a partial unique
  index on (`shiftId`, `meetupStartsAt`) where status is `booked`, and another on
  (`bountyId`, `sellerId`) where status is `booked`.

### API (`backend/trpc/routes/bounty.ts`, joined in `app-router.ts`)

- Public: `bounty.list` (campus, category, search), `bounty.byId`,
  `bounty.slots` (open 15-minute slots from staff shifts over the next 7 days,
  minus booked ones and anything in the past).
- Campus-verified seller: `bounty.claim`, `bounty.myClaims`, `bounty.claimById`
  (owner or staff only, NOT_FOUND to anyone else), `bounty.cancelClaim`.
- Staff (`staffProcedure`): `bountyStaff.bounties` list/create/update/setStatus,
  `bountyStaff.shifts` list/create/remove (removing a shift with booked claims is
  refused), `bountyStaff.claims` queue, `bountyStaff.act` (complete and record
  paid, decline at inspection, no-show, cancel) with the version check,
  `bountyStaff.demand` (claims and completions per bounty and per category over
  the last 7 and 30 days, plus marketplace listings sold per category).

Server rules: claim only an `active` bounty on the seller's campus, only a slot
that is inside a real shift, on the 15-minute grid, in the future, within 7
days, and still free; refuse once `quantityWanted` is reached; a cancelled or
no-show claim frees its slot.

### Screens

- `app/bounties/index.tsx`: searchable list with category chips; each row shows
  the item and the price Dibbs pays. Empty and loading states.
- `app/bounties/[id].tsx`: price, what we accept, how it works in three lines,
  "I have this" → condition → place and time (staff slots only) → confirm.
  With no staff hours posted it says so plainly and promises nothing.
- `app/bounties/claims/[id].tsx`: time, place, status, cancel.
- `app/staff/bounties/`: three sections behind `StaffGate`: Claims, Bounties, Hours.
- Entry points: Browse card, Sell chooser card in `app/listing/new.tsx`, Profile
  row (details under "Bounties replaces Get a Dibbs offer" below).
- Follow `DESIGN.md` and `constants/theme.ts`; rough but consistent.

### A full section with two tabs (owner decision, 2026-12-09; overrides anything below that disagrees)

Owner: "make this a full new section, there should be a buy or 'call dibbs' tab
and a 'bounties' tab."

- Owner confirmed the same day: **two separate bottom tabs**, not one entry with
  tabs inside, and **five tabs in total**. The bottom bar becomes Browse, Sell,
  Call Dibbs, Bounties, Community. **Profile leaves the bar** and becomes an
  account icon in the top corner of every tab screen (owner's choice); the
  Profile screen and its links keep working. This changes the earlier "four
  tabs" rule; record it in `docs/PROJECT-DIRECTIVES.md` when the branch merges.
- The two tabs:
  - **Bounties**: the searchable price list described under Screens.
  - **Call Dibbs**: the old "Get a Dibbs offer". One short explanation, a main
    button that opens the existing request form (`/dibbs-offer/new`), and the
    seller's own open requests underneath (`dibbsOffer.mine`).
- Any badge that sat on the Profile tab (unread, inbox) moves to the corner icon.
- Preview while the branch is unmerged: backend on port 3100 and Expo web on
  port 8090 from the build worktree (3000 and 8081 belong to other work).
- Name: "Call Dibbs" rather than "Buy", because Browse is already where
  students buy from each other and "Buy" there would read the wrong way round.
  Easy to change; it is one label.
- "Get a Dibbs offer" wording becomes "Call Dibbs" in every screen this build
  touches. The request form and request page keep working as they are.
- The pinned "Don't see your item?" card on the bounties list stays, but now
  jumps to the Call Dibbs tab instead of opening the form directly.
- Sell chooser: the "Get a Dibbs offer" card becomes "Call Dibbs" and opens
  the Call Dibbs tab.

### Bounties replaces "Get a Dibbs offer" (owner decision, 2026-12-09)

Bounties is the one front door for "Dibbs buys from you". The custom-offer
request is no longer its own feature in the app; it shows up as one bounty.

- A pinned card at the top of the bounties list, and at the bottom of an empty
  search: "Don't see your item? Ask Dibbs for an offer." It opens the existing
  request form (`/dibbs-offer/new`). It is a built-in card, not a row in the
  `bounties` table, because it has no fixed price.
- Sell chooser in `app/listing/new.tsx`: the "Get a Dibbs offer" card becomes
  "Bounties" (so there are still three choices, not four). "Do both" and the
  "Also get a Dibbs offer" checkbox are left alone for now; see open questions.
- Browse: the "Get a Dibbs offer" call to action and the empty-feed prompt point
  to Bounties instead.
- Profile: one "My bounties" row replaces the Dibbs offer row. Its page lists
  bounty claims and custom-offer requests together; a request still opens the
  existing `/dibbs-offer/[id]` page.
- Staff: `/staff/bounties` gets a fourth section, "Custom offers", that links to
  the existing queue at `/staff/dibbs-offers`.
- Nothing is deleted on the server. `dibbsOffer.*`, its tables, emails and
  `test:dibbs-offers` stay as they are: the API is live, open requests must keep
  working, and older app builds still call it.
- Not changed here: `app/welcome.tsx` (its "Get a Dibbs offer" section carries
  another session's uncommitted edits). It gets the same wording change once
  that work lands.

### Catalog loading, built now so phases 2 and 3 are data work

- `backend/dibbs/bounty-catalog.json`: an array of `{ slug, title, category,
  description, accepts, minCondition, priceCents, quantityWanted? }`.
- `npm run bounties:import`: upserts by slug for a campus, never deletes, never
  touches claims. Ships with about 12 sample rows marked `isDemo` so the page is
  not empty; demo rows are labeled in the app.

### Tests and docs

- New `npm run test:bounties` (`scripts/bounties-check.ts`, throwaway
  `PGLITE_DIR`, env first then `await import`): public list; unverified account
  cannot claim; slot outside a shift, off-grid, past or beyond 7 days refused;
  two sellers racing for one slot, one wins; second open claim on the same bounty
  refused; cancel frees the slot; price snapshot survives a price change; paused
  bounty refused; quantity cap; non-staff get FORBIDDEN on every staff route;
  other students get NOT_FOUND on a claim; shift with bookings cannot be removed.
- `npm run typecheck`, `npm run lint`, and existing `test:dibbs-offers`,
  `test:workstreams`, `test:e2e` still pass.
- `docs/CONTRACT.md` gets a "Bounties" section with the rules above.

### Out of scope for phase 1

Live payments or payouts, texts, `/admin` changes, the welcome page, push
notifications, the 200-item catalog, pushing or deploying anything.

## Phase 2: owner review of the rough look

Owner looks at the screens, answers the open questions, changes are made.

## Phase 3: the first 200 bounties

Research what college students sell most (textbooks by course, mini fridges,
microwaves, monitors, calculators, bikes, dorm furniture, small electronics and
so on), draft the list in `bounty-catalog.json` with a suggested price each, and
**the owner approves every price before import**. Dibbs is spending real money
on these, so nothing is published on a guessed price.

## Phase 4: ten more a week

A weekly report from `bountyStaff.demand` data: which bounties were claimed and
completed most, which categories sold most on the marketplace, and which
searches on the bounties page found nothing. It proposes 10 additions with
suggested prices; the owner approves; `bounties:import` adds them.

## Open questions for the owner

1. How does Dibbs pay the seller at the meetup (cash, Venmo, Zelle)?
2. Should a bounty price ever be a range, or always one number?
3. Who works the shifts at launch, and at which spots?
4. Should a bounty disappear when the wanted quantity is reached, or show "filled"?
5. Is a no-show limit needed (for example, two no-shows pauses bounty claims)?
6. Should "Do both" (list publicly and also ask Dibbs for an offer) stay on the
   Sell screen now that offers live inside Bounties, or go?

## Merge notes

- Built in its own worktree and branch, because `backend/db/schema.ts`,
  `backend/trpc/app-router.ts`, `package.json` and the migrations journal carry
  another session's uncommitted waitlist work in the shared checkout.
- The waitlist work has an uncommitted `0022_waitlist` migration. The bounties
  branch is cut from `main` and will also produce a `0022`. Whichever lands
  second must be renumbered to `0023` before merge.
