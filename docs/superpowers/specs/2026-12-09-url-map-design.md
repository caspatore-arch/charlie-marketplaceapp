# Dibbs URL map: design (approved by owner 2026-12-09)

## Intent

The owner wants every screen and every action on Dibbs to have its own web
address so search engines can find more of the site ("get SEO thriving"), and
every listing to have its own personal address.

## Owner decisions (2026-12-09)

- Signed-out visitors on the web, and so Google, may browse the marketplace
  **read-only**. Any action (message, offer, book, save, sell, post) still asks
  for the waitlist email. This narrows the 2026-11-09 waitlist decision; `/`
  stays the waitlist front door for signed-out visitors.
- The URL map below.
- Every listing gets a readable personal address.

Calls made by the builder session, stated to the owner and not objected to:

- Community stays sign-in only (student posts are not put on the public web).
- Listings (24-hour lifetime, see `docs/SEO.md`) and personal profiles stay out
  of Google's index. They are public by link, as today.

## Goals

1. Public, indexable pages: `/browse` and one per category.
2. Every tab, filter, sort, view mode, step and sheet that changes what is on
   screen is reflected in the address, and opening that address restores it.
3. Listings live at `/listing/<slug>-<uuid>`; `/listing/<uuid>` keeps working.
4. Each public page has its own title, description and canonical address; the
   sitemap lists the indexable ones; private and thin pages are `noindex`.

## Non-goals

- Server rendering or changing `web.output` (stays `"single"`; Rork layout and
  Netlify SPA hosting are kept). Static HTML per public page comes from the
  existing `scripts/seo/` build step.
- Per-listing link previews for chat apps (needs an edge function; follow-up).
- Universal links / app association files.
- Opening Community to signed-out visitors.

## Anti-goals

- Old links breaking (`/listing/<uuid>`, `/inbox`, `/profile`, `/community`,
  `/user/<id>`, `/` in emails, shares and bookmarks).
- A signed-out visitor creating an account past the waitlist, or seeing data
  that is sign-in only today.
- Copy that invents numbers or implies payment protection (`docs/SEO.md`).
- Any regression on native (Expo Go on iPhone is the demo path).

## URL map

| State | Address | Index |
|---|---|---|
| Marketplace | `/browse` | yes |
| Category | `/browse/<category>`; category is one of `clothing shoes jewelry accessories dorm books tech other` | yes |
| Search / filters / sort / view | query on the above: `q`, `min`, `max` (whole dollars), `size`, `pickup=today`, `sort`, `view=swipe`, `archive=1`; defaults are omitted | canonical is the clean path; `q` adds `noindex` |
| Listing | `/listing/<slug>-<uuid>` (slug from the title; bare `<uuid>` when the slug is empty) | no |
| Listing sheets | `?sheet=offer|report|share` | no |
| Own profile tabs | `/profile/listings|archive|posts|comments|followers|following` (`/profile` redirects to `listings`) | no |
| Other profile tabs | `/user/<id>` (listings) and `/user/<id>/archive|posts|comments`; `?sheet=report` | no |
| Community | `/community/sellers|buyers` (`/community` redirects to `sellers`), `?sort=` | no, sign-in only |
| Inbox | `/inbox/meetups|offers|messages` (`/inbox` redirects to `meetups`) | no |
| Sell choice | `/listing/new?mode=choose|list|both` | no |
| Booking steps | `/reservation/request?...&step=pick|confirm`, `/reservation/propose?...&step=` | no |
| Reservation sheets | `/reservation/<id>?sheet=propose|cancel|report` | no |
| Home | `/` signed out on web: waitlist (`/welcome`), with a link to `/browse`; signed in: `/browse` | as today |

Unknown or invalid values in any address fall back to the default state (or the
not-found state for a listing id that is not a UUID). They never crash.

## Approaches considered

1. **Query strings only on today's routes** (`/?category=tech`). Least code,
   but Google treats them as variants of one page; no rankable category pages.
2. **Clean paths for pages, query for options, static HTML from the existing
   build script (chosen).** Rankable category pages, shareable state, no
   hosting change.
3. **Server or static rendering via expo-router (`web.output`).** Best crawler
   support in theory; rejected because it changes the Rork layout and Netlify
   SPA setup and every data screen would need a server data path.

## Constraints

- Expo SDK 57, expo-router; check https://docs.expo.dev/versions/v57.0.0/ for
  any router API you are unsure of.
- Work only in the worktree `.claude/worktrees/url-map`, branch `feat/url-map`.
  Never edit the shared checkout. Never push.
- Baseline `npm run typecheck` has 5 known errors (`.unref` on timers in
  `backend/`); add none.
- Never touch port 3000 (another project). Dibbs backend runs on 3100.
