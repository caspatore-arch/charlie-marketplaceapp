# Dibbs — project directives and work queue

Consolidated October 21, 2026; production section added October 26. Start here
before choosing work. Statuses are dated snapshots: update them with evidence.

## Production as of 2026-10-26

Verified in the provider dashboards on Oct 25-26, 2026. These override older docs.

- **Website:** https://trydibbs.com on Netlify, project `dibbs-app-web`, auto-builds
  from GitHub `main` (`caspatore-arch/charlie-marketplaceapp`) with deploy previews
  for PRs. `www` and `app` subdomains redirect to the root. The Netlify build env has
  `EXPO_PUBLIC_RORK_API_BASE_URL` and `EXPO_PUBLIC_WEB_BASE_URL`. The old waitlist
  site is gone from the domain.
- **API:** Render web service `dibbs-api` (Docker, Oregon, 1 instance), custom domain
  https://api.trydibbs.com (also `dibbs-api-v3cg.onrender.com`), auto-deploys from
  `main`, health check `/api/health`, **Free plan (sleeps when idle)**. Not Railway.
- **Database:** Neon, project "Dibbs Campus Marketplace", branch `production`, Free
  plan, 6-hour restore window, Postgres 18.
- **Email:** Resend, domain `trydibbs.com`, `EMAIL_MODE=live`, free plan (100/day,
  3,000/month). Health reports email live.
- **Photos:** Cloudflare R2 bucket `dibbs-photos` exists, but `S3_BUCKET` was not yet
  set on Render as of Oct 25 (being fixed). Do not claim photos are persistent until
  verified.
- **SMS and payments:** simulated. `/admin` is enabled (`ADMIN_PASSWORD` set).
  Owner decision, 2026-11-06: Dibbs does not need texts or in-app payments. Do not
  plan Twilio/SMS go-live or Stripe go-live work; email is the only sign-in and
  reminder channel, and buyers pay sellers directly at the meetup.
- **Sign-in:** any email can sign in, and since 2026-10-26 (owner decision) any
  verified email can trade too; a campus email adds the "Campus email verified"
  badge. Phone-only accounts still need a campus email or the founder's Approved
  setting. Not yet deployed. Listings are in Browse for 24h, then the Archive; community
  posts do not expire.

Operations guides: `docs/DEPLOY.md` (API, database, photos, email) and
`docs/DEPLOY-WEB.md` (website).

## Read order and decision rules

1. The owner's latest explicit request controls the current task.
2. Read `AGENTS.md`, then this document for priorities and known conflicts.
3. Read `docs/CONTRACT.md` for API/data behavior and the relevant source files.
4. Use the specialist guides below for implementation details. Older handoffs,
   prompts and unchecked lists are historical context, not new assignments.
5. Distinguish requested behavior, committed code, local unfinished changes,
   test results, and verified production behavior. None implies the others.

Do not execute every item just because it is listed here. Select the next item
within the owner's current authorization; keep the remaining queue intact.

## Product direction

- Dibbs is a University of Arizona campus marketplace: list an item, agree on
  price, book a specific campus meetup, and confirm the handoff.
- Current committed direction: one website at `https://trydibbs.com`.
  **Owner decision 2026-12-10 (replaces the 2026-11-09 waitlist below): no
  waitlist.** Signed-out visitors go straight into the app (`/` → `/browse`)
  on the website as in the iPhone app, and every tab's top-right corner shows
  a big "Sign up / Log in" button (`components/AccountButton`) that opens the
  real sign-in, which creates an account for a new email. Gated actions open
  the same sign-in. `/welcome` only forwards to sign-in for old links. The
  `waitlist_signups` table, `waitlist.join` and the `/admin` count/CSV stay
  for the emails already collected. Superseded history follows.
  Owner decision 2026-11-09 (superseded): the front door is a waitlist again. Signed-out visitors
  leave only an email (`waitlist.join`, table `waitlist_signups`, count and CSV
  on `/admin`); no account is made. "Log in" stays for existing members and the
  team, and still creates an account for a new email (server rule unchanged).
  Returning signed-in users see the feed.
  Public listing links remain accessible. Native browsing remains available.
  Owner decisions 2026-12-09 (spec `docs/superpowers/specs/2026-12-09-url-map-design.md`):
  signed-out web visitors, and so Google, may browse the marketplace read-only
  (this narrows the waitlist decision above; `/` stays the waitlist front door,
  and any action still asks for the waitlist email); every screen and option
  gets its own address (the URL map: `/browse` and `/browse/<category>` are
  indexable, the rest `noindex`); every listing gets a readable address,
  `/listing/<slug>-<id>`, and `/listing/<id>` keeps working. Builder call the
  owner did not object to: Community stays sign-in only, and listings and
  profiles stay out of Google's index.
- `www.trydibbs.com` and `app.trydibbs.com` redirect to the same path
  on the root domain (live). Do not create a second app experience on a subdomain.
- Fixed asking prices and offers replace new auctions. A listing is live in the
  main Browse feed for 24 hours, then moves to an Archive where it stays
  visible, likeable, commentable and open to a buyer-proposed time and place
  that the seller accepts or declines (owner decision, October 24, 2026).
  Community posts stay up until removed. Confirmed meetups survive listing expiry.
- Bookings use exact 30-minute slots and campus-local display times (owner decided 2026-10-22 to move to 15-minute slots inside seller-chosen blocks; see `docs/OVERHAUL.md` "The pitch"). Preserve
  concurrency protection, price checks, report/block behavior and account privacy.
- Tabs: Browse, Sell, Call Dibbs, Bounties, Community (owner decision,
  2026-12-09; on `main` since `c8cea01`). Profile is no longer in the bar: the
  account icon in each tab's top corner opens it. "Call Dibbs" is the renamed
  "Get a Dibbs offer"; Bounties is the list of prices Dibbs pays, booked into
  hours staff post (`docs/CONTRACT.md`, "Bounties"; plan in
  `docs/backlog/bounties-plan.md`). Meetups/messages remain accessible through
  the inbox route and relevant item/meetup screens.
- Any email can sign in. Email leads sign-in while SMS is simulated; `auth.methods` controls the lead
  method and can choose phone when SMS is live. Do not restore unconditional
  phone-first copy from older docs. A verified email of any domain, a campus email, or the founder's Approved setting allows trading/posting (owner decision 2026-10-26);
  phone or email verification is never identity verification.
- Payments remain simulated unless separately approved and configured. No claims
  of guaranteed safety, escrow, protection, fabricated activity or fake reputation.
- Use current theme tokens and accessible mobile layouts. Old design prose is
  not permission to overwrite newer branding or restore removed screens.

## Repository and collaboration

- GitHub: https://github.com/caspatore-arch/charlie-marketplaceapp
- Existing `origin` is that repository; default branch is `main`. Fetch and
  connected GitHub read/push permissions were verified during consolidation.
- Repository visibility is public. Never commit credentials, `.env`, private
  customer data, login codes, API keys or exports of real signups.
- At inspection, local `main` was four commits ahead of `origin/main`:
  `b10ec62` profiles/follows; `1e0c5f3` comments/Hottest;
  `1b480a9` one-domain front door; `f56197a` signup lint fixes.
  Fetch and recheck before integrating: other chats are editing this checkout.
- Uncommitted work observed: profile/layout/router edits plus `app/dashboard.tsx`
  and `backend/trpc/routes/admin.ts`. Treat as unfinished; review authorization,
  privacy and tests before committing or deploying. Do not overwrite it.
- Research and presentation outputs also exist locally. Keep them separate from
  app changes; do not indiscriminately stage the entire workspace.
- Open PR: https://github.com/caspatore-arch/charlie-marketplaceapp/pull/1 —
  “Accepting an offer books the meetup the buyer proposed.” It proposes structured
  meetup fields and booking on acceptance, with a hold fallback if stale. Review
  against current main; do not describe it as merged. No open issues were returned.
- Use focused branches/commits, no force pushes. Do not send instructions to other
  chats without the owner's authorization. Multi-agent workstream prompts are not
  standing permission to launch agents.

## Ordered work queue

| Priority | Directive | Completion evidence |
|---|---|---|
| 1 | Reconcile local commits, open PR and dashboard work before publishing the full app. | Reviewed diffs, appropriate checks, recorded commit/branch and deployment source. |
| 2 | ~~Recheck current Cloudflare DNS and Netlify deployments; select the one-domain app target.~~ **Done 2026-10-26**: `trydibbs.com` on Netlify `dibbs-app-web`. | Documented in "Production as of 2026-10-26". |
| 3 | ~~Finish Resend domain verification and owner-approved sending key.~~ **Done 2026-10-26**: domain verified, `EMAIL_MODE=live`. | Domain Verified; key stored directly by owner, never in chat or git. |
| 4 | **Partly done.** Backend (Render) and Postgres (Neon) are live. Remaining: set the R2 `S3_*` variables on Render and prove a photo survives a redeploy. | Real upload/read test across a redeploy. Plan upgrades (Render/Neon/Resend) need owner input. |
| 5 | ~~Configure backend email and browser origins, then build/deploy the web app to Netlify.~~ **Done 2026-10-26.** | `EMAIL_MODE=live`, secret `RESEND_API_KEY`, `EMAIL_FROM=Dibbs <codes@trydibbs.com>` on backend; health reports live and a real code arrives. Correct public API URL baked into build; CORS permits intended domains. |
| 6 | ~~Connect root/www DNS to the selected site and provision HTTPS.~~ **Done 2026-10-26.** | Owner approves exact DNS records first; Netlify verifies domains/certificate; browser loads intended front door and direct listing routes. |
| 7 | Verify pilot flows on phone and desktop. | Signup/login, profile, listing/photos, offers, booking race, messaging, cancel/reschedule, handoff, expiry, blocking/reporting, deep links and restart persistence. |
| 8 | Resolve founder/pilot operations decisions. | Confirmed meetup locations/hours, moderation owner, support/privacy contact, eligibility, retention/deletion and reviewed legal copy. |
| 9 | Native/TestFlight/App Store preparation when web pilot is ready. | Device QA, stable bundle ID, Apple/Expo account details, public privacy/support pages and reviewed store disclosures. |

Dependency matters more than old checklist order: a static app deployment cannot
prove working sign-in without the backend and email provider. Do not activate paid
services or production money movement simply to clear this queue.

## Domain setup handoff and owner boundaries

Verified in this chat earlier on October 21:

- Registrar and authoritative DNS: Cloudflare; zone was Active with Full DNS.
- Email Routing was already enabled with locked DNS records. Added the routing
  rule `hello@trydibbs.com` to the owner's verified Gmail destination; rule Active.
  No DNS records were created or deleted by this chat. Recipient remains in the
  account UI rather than this public repository document.
- An existing pending destination for `hello@trydibbs.com` was left untouched.
- Registrar status initially said Email Verification Required. Recheck whether
  the owner completed the registration email; this is separate from Gmail routing.
- Superseded: an earlier Netlify inspection (no Dibbs project) and a failed folder
  upload are obsolete. The site, Resend and the domain are now live (see
  "Production as of 2026-10-26"); inspect current dashboards before changing anything.

Owner's explicit operating rules persist:

1. Open login pages and pause for owner login/password/2FA/CAPTCHA. Never type
   passwords. Keep the relevant browser tab open when handing control back.
2. Before EVERY DNS change, show type, name, exact value and proxy setting, plus
   MX priority where applicable; wait for “ok.” Netlify web records use DNS only.
3. Do not delete existing DNS records without asking, change nameservers, buy
   anything, change billing, or create API keys/tokens without approval.
4. Preserve Cloudflare routing MX/TXT records. Resend sending MX normally belongs
   on a subdomain such as `send`; if it conflicts with inbound mail, stop and ask.
5. Before creating a Resend key, ask. If approved: `dibbs-production`, Sending
   access only. Owner copies directly to password manager; never show the key.
6. Provide a short status after each completed task. Final domain report must
   include forwarding/verification, HTTPS, form detection or why obsolete,
   Resend/key status, and every added DNS record plus unresolved uncertainty.

## Validation and deferred work

- Run checks appropriate to actual code changes: `npm run typecheck`,
  `npm run lint`, `npm run test:workstreams`, `npm run test:e2e`, and focused
  scripts as relevant. Historical PASS claims are not current results.
- Do not seed/reset a database while the backend owns it. Do not run migration,
  seed or destructive test scripts against production without reviewing scope.
- Real email/SMS/payment tests require explicit live configuration. Keep ordinary
  automated tests simulated. Preserve dev/demo labels and production dev-login gates.
- Review PR #1 migrations and existing hosted migration prechecks before rollout.
- Maps remain backlog with an accessible list fallback. Profile category labels
  remain exploratory; profiles/follows themselves now exist in local commits.
- Saved-search alerts, collections, richer discovery, product previews and campus
  “Wanted” improvements are research recommendations, not approved build scope.
  Compare against existing Community functionality before proposing duplicate work.
- Consumer slides describe a team-offer feature. Since 2026-11-01 it exists as local,
  uncommitted, undeployed code ("Get a Dibbs offer", below); do not present it as live.
  Slides and logo/research work are supporting assets, not release proof.
- SMS carrier registration/consent and STOP-sync work, real payments, payout policy,
  geocoding provider choice, push delivery and scaled rate limiting remain separate
  integration decisions; confirm current code and deployment before declaring gaps closed.

## Source map and known limits

| Source | Use |
|---|---|
| `docs/CONTRACT.md`, actual backend routes/schema | API and data behavior; resolve stale phone-first statements with current `auth.methods`. |
| `docs/DEPLOY.md`, `.env.example` | Operations guide for the live backend (Render, Neon, R2, Resend); re-verify plan/price details in dashboards. |
| `docs/DEPLOY-WEB.md`, `netlify.toml`, `public/_redirects` | Operations guide for the live one-domain website on Netlify. |
| `docs/INTEGRATION-CHECKLIST.md`, `docs/BRIEF.md` | Acceptance references; older phone-first/profiles-only-backlog items need current-scope interpretation. |
| `docs/LEGAL-TODO.md`, `docs/APP-STORE.md` | Founder and native-release decisions; auction sections are historical. |
| `docs/DESIGN.md`, `constants/theme.ts` | Visual/accessibility rules; current tokens and implemented flow supersede old screen descriptions. |
| `docs/HANDOFF.md`, `docs/AUCTIONS.md` | Trimmed. Keep for what is simulated, turning payments on (HANDOFF sections 3, 3a, 7) and custom meetup addresses/payments spec (AUCTIONS sections 2, 3; section 1 auctions is retired). The old workstream/prompt docs were deleted 2026-10-26. |
| `docs/backlog/`, `docs/concepts/BUYOUT.md` | Deferred ideas; buyout concept stays gated, not a live auction feature. |
| `competitor-profiles/`, `output/` | Local research and presentation artifacts; not all are committed. |

Relevant chats inspected/listed: “Set up trydibbs.com”, “Consolidate site to
trydibbs.com domain”, “MVP deployment and waitlist launch”, “GitHub repo addition”,
“Create a Dibbs logo inspired by Snag”, and “Create a DIBBS vision slideshow”.
The latter reports a daily 5–5:30 p.m. launch check-in for tester feedback,
collaborator follow-ups and the next blocker; calendar state was not reverified.

Memory search failed twice (automatic and guided). Three imported chats returned
unsupported detail reads; their summaries and corresponding commits/docs were
available. This consolidation does not claim exhaustive recovery of those records.
No application tests or production verification were performed for this docs pass.

## October 21 site improvement update

Owner authorized repo changes/push: stronger logo, explanatory landing content,
two public explainer pages, more color, first-post tutorial, post-publish share
link, hour-by-hour availability, photo swipe/scroll review, meetup email/upvote
checks, Twilio integration and running-cost scenarios.

- Fresh fetch found local main and origin/main both at `e93adc7`; the previously
  observed dashboard work is committed. Work is on `codex/dibbs-site-improvements`.
- Added `/about`, `/why-dibbs`, login explanation, six-step listing tutorial
  (per account/device, replayable), hourly availability chips retaining 30-minute
  booking slots, visible share URL, and accessible photo paging controls.
- Added transactional booking email queue/migration `0014_booking_emails`, with
  retries, stale-state checks, and provider idempotency keys. Requires backend
  deployment/migration and live Resend configuration to deliver real email.
- Added signed Twilio incoming STOP callback. Account activation, approved sender,
  credentials, webhook configuration and real-device delivery remain unverified.
- Current checks: typecheck and web export pass; workstreams 39/39; e2e 17/17.
  Focused lint has no errors. Full lint reports 20 existing errors in unrelated
  source. Public explainer navigation checked in local browser; physical-device
  swipe testing and production delivery remain pending.
- Claude cost calculation could not authenticate (expired session). Locally
  calculated assumptions and scenarios are in `docs/RUNNING-COSTS.md`.
- No DNS/billing/credential/account changes or production deployment performed.
  Existing uncommitted AGENTS.md, README.md and research outputs are preserved.

## October 22 feed additions (local, uncommitted, not deployed)

Owner-approved additive work: likes, shares and Hottest on Browse; automatic listing posts in Community; story art and an optional video email after posting. Existing look, controls, auth, offers, booking and 24-hour expiry were preserved. Nothing here is committed, pushed or deployed; the hosted database has NOT been migrated.

Verified locally on a throwaway sandbox database (never the shared dev DB or production), October 22:
- Backend: `npm run typecheck`; new `npm run test:engagement` 58/58; existing `test:workstreams` 42/42, `test:e2e` 17/17, `test:comments` 24/24, `test:save` 9/9, `test:payments` 39/39, `test:geo` 6/6.
- Browser (headless Chrome, 1440x900 and 390x844): Browse is newest-first by default; Hottest chip beside All; 4 columns at >= 1200px, 3 at >= 900, 2 at >= 600, 1 on phones; filter-row arrows scroll the chips; likes persist across reload and show identically in Community; a rapid double tap is one like; Saved is separate and unrenamed; the same listing comment shows under the Browse card, on the Community listing post and in the listing page thread; replies, save/unsave and swipe view still work; no console errors. Screenshots of welcome, saved, profile, sell and listing detail are byte-identical before/after at both widths.
- After posting (web, 1440x900 / 390x844 / 320x640): the success modal keeps its existing content and adds an optional "Share to your story" image (real 1080x1920 PNG with the Dibbs logo, photo, price and title; Save downloads it; Share image uses the browser file share when supported, else saves) and a free, optional "Email your video" `mailto:` (nothing is uploaded or auto-published; "a feature is not guaranteed"). Both appear only in the post-publish modal, never on the Sell form. The copy never says anything was posted to Instagram.
- Share count rule (see `docs/CONTRACT.md` "Likes, shares and Hottest"): signed-in person, share sheet not cancelled or link copied, one per person per listing. It is not proof of an Instagram (or any) post.

Decisions and open items for the owner:
- Community now opens on the Sellers tab (listing posts are `selling` posts); it was Buyers. One-line revert in `app/(tabs)/community.tsx`.
- No dedicated video inbox exists. The "Email your video" section reuses `hello@trydibbs.com` (the Cloudflare-routed founder inbox recorded above); override with `EXPO_PUBLIC_VIDEO_EMAIL`. Owner to confirm or name another inbox.
- Migration `0016_listing_engagement` is additive (no backfill): listings created before it have no Community post; new and relisted ones do. Review it with the existing hosted-migration prechecks before rollout.
- Not counted as shares: the listing page's own share button and the intent chips (WhatsApp, X, ...). On Android the OS cannot report a cancelled share sheet, so a cancelled sheet may count there.
- Native (iPhone/Android) was not run: no Xcode on this machine. The iPhone story-image export (react-native-svg `toDataURL`, `expo-file-system`, iOS share sheet) is written and typechecks but is untested on a device; the Story section is hidden on Android because React Native's `Share` ignores `url` there (the video email still shows).
- Lint: `npx expo lint` still reports the pre-existing errors (e.g. `Confetti.tsx`, `Skeleton.tsx`); none are in the files added or changed for this work.

## October 24 Archive and permanent posts (local, uncommitted, not deployed)

Owner decision: a listing is live in Browse for 24 hours, then moves to an **Archive** where it stays usable (a buyer proposes the time and place; the seller accepts or declines), and Community posts stay up until removed. Behavior is specified in `docs/CONTRACT.md` ("Archive, buyer-proposed meetups and permanent posts"). Nothing is committed, pushed or deployed; no hosted database has been migrated (adds migration `0017_posts_no_expiry`; `0016` from the October 22 work is already on `main`).

Verified locally on a throwaway sandbox database (never the shared dev DB or production), October 24:
- `npm run typecheck`; new `npm run test:archive` 43/43; `test:engagement` 58/58, `test:workstreams` 42/42, `test:e2e` 17/17, `test:comments` 24/24, `test:save` 9/9, `test:payments` 39/39, `test:geo` 6/6. The e2e and workstreams checks that asserted "community posts expire after 24 hours" were rewritten to the new rule (posts stay; removal takes them down).
- Browser (headless Chrome, 1440x900 and 390x844): an Archive chip beside Hottest shows unsold listings past their 24 hours (cards say "Archived · propose a time"; Pickup today is disabled there); archived listings stay likeable and open the listing page; the live feed no longer shows them; Community keeps a five-day-old text post and labels archived listings' posts "Archived", with no countdowns; no console errors. The buyer flow (listing page "Propose a time and place" -> pick a day/time up to 7 days out -> pick a campus spot or address -> confirm -> sent) and the seller's Accept / Propose another time / Decline screen were exercised in the browser by a helper session; screenshots are in the session scratchpad.

Open items for the owner:
- Offers stay live-listing only (and are currently hidden); instant booking stays live-listing only. Buyers on an archived listing can like, comment and request a meetup.
- A buyer can propose any time up to 7 days out and any active campus spot or a custom address (the existing campus-radius check). Change `ARCHIVE_REQUEST_HORIZON_MS` or the spot rule if you want it tighter.
- The posting brake changed from "5 live posts" to "5 new posts per rolling 24 hours" because posts no longer lapse.
- The draft Terms/Privacy wording was updated to match (posts and archived listings do not expire), but retention (`DATA_RETENTION_PERIOD`) and deletion promises still need the founder's and a lawyer's review (`docs/LEGAL-TODO.md`).
- `docs/OVERHAUL.md` was not touched: the coordinator should record this decision there.
- Native (iPhone) not run: no Xcode on this machine.

## November 1 "Get a Dibbs offer" (on main; API live, website pending)

Owner request: Dibbs buys items directly from students. Staff review each request by hand and send offers; no automatic or AI pricing. Behavior is specified in `docs/CONTRACT.md` ("Dibbs offer requests").

Deployment status, verified November 1, 2026:
- Merged to `main` on owner instruction (PR caspatore-arch/charlie-marketplaceapp#12, commits `f540178`, `9186ea0`).
- Render deployed the API about 3 minutes later. Health is OK and migration `0021_dibbs_offer_requests` (additive) ran on Neon.
- Checked live: new endpoints refuse unsigned or anonymous access, and Browse and Archive are unchanged.
- **Website not updated.** Netlify skipped the production deploy ("account credit usage exceeded" for this billing cycle), so trydibbs.com still serves `main@4c8bf34` (Oct 28) without the new screens. Fix: owner upgrades the Netlify team or waits for the next cycle, then retries the skipped deploy. The PR's deploy preview shows the new screens.
- Not yet usable in production:
  - No staff are configured (`DIBBS_STAFF_EMAILS`), and team alerts are off (`DIBBS_OFFERS_EMAIL`).
  - Private offer media sits on Render's disk, which is wiped on redeploy, until R2 is set up (`docs/R2-SETUP.md`).

### November 3 — `/api/health` now reports whether it is actually usable

Until now those three gaps were silent: a request was accepted and saved even
with no staff, no team-inbox alert and (in the public-bucket-but-no-private-bucket
case) a 503 on upload, and the only way to notice was reading Render logs or
trying the flow by hand. `/api/health` now adds a `dibbsOffers` object
(`backend/hono.ts`, config read in `backend/env.ts`, store check in
`backend/dibbs/media.ts`'s new `privateMediaReady()`):

```json
"dibbsOffers": { "staffConfigured": true, "teamInboxConfigured": true, "privateMediaReady": true }
```

- `staffConfigured`: `true` once `DIBBS_STAFF_EMAILS` or `DIBBS_STAFF_USER_IDS`
  has at least one entry — i.e. someone can actually open `/staff/dibbs-offers`.
- `teamInboxConfigured`: `true` once `DIBBS_OFFERS_EMAIL` is set — i.e. new-request
  alerts go out instead of being silently skipped (`backend/dibbs/notify.ts` already
  logged this once per process; it still does).
- `privateMediaReady`: `true` when a private-media store is actually reachable
  right now (local disk, or S3 with `S3_PRIVATE_BUCKET`, or S3 with no
  `S3_PUBLIC_BASE_URL`); `false` in the "public main bucket, no private bucket"
  case, where uploads are refused with a 503.

This does not set the Render env vars or configure R2 — that is still the
owner's step (see the two bullets above and `docs/R2-SETUP.md`). It only makes
the gap visible without reading logs, so whoever flips those switches on Render
can confirm it actually took by re-hitting `/api/health` instead of guessing.

Verified November 3, 2026, on a throwaway local database (never the shared dev
DB or production): `npm run typecheck` (no new errors; five pre-existing
`unref()` errors in unrelated files — `backend/dibbs/notify.ts`,
`backend/email/bookings.ts`, `backend/retention.ts`, `backend/sms/outbox.ts` —
predate this change and were not introduced or touched by it); `npx eslint` on
the three changed files, clean; `npm run test:dibbs-offers` 233/233 (7 new
checks: configured/unconfigured staff and team inbox, and private-media-ready
across local disk, public-bucket-without-private-bucket, and back); existing
suites unaffected: `test:e2e` 17/17, `test:geo` 6/6, `npx tsx
scripts/payments-check.ts` 39/39. Not verified: the real Render/Neon
production environment (no access from this session) or that these three env
vars, once set there, are the only remaining blockers — R2 upload/read across
a real redeploy is still unverified per item 4 above.

What exists:
- Sell now starts with three choices: "List on Dibbs" (the unchanged listing flow, plus an optional, unchecked "Also get a Dibbs offer"), "Get a Dibbs offer" (a private request: photos or one short video, item name, optional condition/specs/description, no asking price), and "Do both" (owner request: the listing form with "Also get a Dibbs offer" already ticked; it can still be unticked).
- A private request page the seller can revisit from Profile, with updates, answers to questions, estimate response, campus meetup scheduling (same spots, 15-minute grid, 7-day horizon), explicit accept/decline of the final offer after inspection, and withdraw.
- A staff queue in the app at `/staff/dibbs-offers` for accounts listed by sign-in email in `DIBBS_STAFF_EMAILS` (owner request, Nov 1) or by id in `DIBBS_STAFF_USER_IDS`, with media, details, waiting time, status, linked listing, every action recorded by staff id, and a version check against conflicting updates. `/admin` shows counts and links to it (its shared password can't identify who acted).
- Team alert email to `DIBBS_OFFERS_EMAIL` through the existing Resend adapter, via a durable retrying queue; seller emails and pushes for updates.
- Private media is stored and served separately from public photos, by short-lived signed links only.
- Listing and request for the same item share one lock (the listing's `reserved` status); the 24-hour Browse period, Archive and the normal booking flow are unchanged.

Owner decisions still open (reversible defaults in code):
- **Eligible categories**: none enforced (phones/electronics are examples only). No minimum purchase price.
- **Staffed hours**: none shown or promised; copy says the team aims to reply quickly, not guaranteed.
  Owner decision, Nov 3: the welcome page (`app/welcome.tsx`, "Get a Dibbs offer" section) now
  promises "an offer within an hour" and "sell it the same day", qualified as "during Dibbs team
  hours". Team hours are still not set or shown anywhere, so set them and staff the queue before
  this copy reaches production. In-app request screens still say "aims to reply quickly".
  Owner request, Nov 6: the welcome hero also offers it (a send-a-photo line and a "Get a Dibbs
  offer" button; signing up from either goes to `/dibbs-offer/new` after profile setup), and an
  empty Browse feed shows "Sell your stuff" with "Get a Dibbs offer" first and "Put it on the
  marketplace" second (`components/browse/EmptyFeedSell.tsx`). Nov 6 check: trydibbs.com's
  live bundle includes the Dibbs offer screens, so Netlify is deploying again.
- **Payout method**: not integrated. Completing the handoff never means payment was sent; staff can record a payout made outside the app by hand. No live payments or payout provider.
- **Offer validity**: estimates lapse after 48 hours unanswered (`DIBBS_ESTIMATE_VALID_MS` in `backend/dibbs/rules.ts`).
- **Team inbox and staff accounts**: set `DIBBS_OFFERS_EMAIL` and `DIBBS_STAFF_EMAILS` (staff sign-in emails) on Render before use. With R2 public access (`S3_PUBLIC_BASE_URL`), also create and set `S3_PRIVATE_BUCKET`, or private uploads are refused.
- `docs/OVERHAUL.md` was not touched: the coordinator should record the new Sell choice there.

Checks run on November 1, 2026, on throwaway local databases with simulated email (never the shared dev DB or production):
- `npm run typecheck` passes; eslint on every new and changed file has no errors.
- New `npm run test:dibbs-offers`: 218/218. It covers private access (other students get NOT_FOUND; non-staff get FORBIDDEN), media privacy (signed links only, tampered or expired links refused, private files unreachable via `/api/uploads`, type sniffing, the 30 s video limit, per-request limits), staff version conflicts and audit, estimate and final-offer version checks, duplicate requests, email queue retry/dedupe/skip, booking conflicts in both directions, hold and release, sold-elsewhere, estimate expiry, and leaks into feed, Archive, Community, profiles and listing pages.
- Existing suites unchanged and passing: `test:workstreams` 44/44, `test:e2e` 17/17, `test:archive` 43, `test:engagement` 62, `test:comments` 24, `test:save` 9, `test:payments` 39, `test:geo` 6/6.
- Browser (local web build, isolated backend, 375x812 and 1280x800), exercised end to end:
  - Sell choice screen, then the private request form, with a real upload through `POST /api/private-media` and the confirmation.
  - The staff queue and detail, sending a $450–$550 range with a confirm step and the staff name recorded.
  - The seller's estimate view, agree to meet with the existing time picker and campus spots only, and "Waiting for Dibbs".
  - List flow with the unchecked "Also get a Dibbs offer" box, and the Profile entry.
  - The simulated team email contained the item, details and the sign-in-required review link.
- Not run:
  - Native iPhone (no Xcode).
  - Real Resend delivery and the inline photo preview in a real inbox.
  - A real video file from a phone camera (the duration parser is unit-tested with synthetic MP4 headers).
  - `/admin` card visually (typechecked only).
  - Final-offer, handoff and payout screens in the browser (covered by the API tests).


## December 9 team analytics (branch `worktree-team-analytics`, not merged or deployed)

- Employees get a read-only analytics page at `/admin`: emails listed in `DIBBS_TEAM_EMAILS` sign in with an emailed code, not the owner password. It shows only visit, new-account and activity counts, where visitors came from, and a link maker. It calls `/admin/team/stats.json` only, so it cannot reach user lists, posting access or the waitlist.
- Traffic sources are anonymous counters: share links carry `?src=<source>` (instagram, tiktok, facebook, x, snapchat, linkedin, youtube, reddit, google, email; no source counts as direct), stored as `site_visits.source` and `signup_sources`. No personal data is attached. The owner dashboard has the same "Where visitors came from" card and link maker.
- Social account stats (followers, views, likes) are not built; the team page says they are not connected yet.
