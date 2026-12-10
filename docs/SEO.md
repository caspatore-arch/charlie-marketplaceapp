# Getting found on Google and in AI answers

How trydibbs.com is set up to be found by Google, Bing, ChatGPT, Claude,
Perplexity and Gemini. Last reworked 2026-11-17.

## How it works

The app is a single-page app: Netlify answers every URL with the same
`index.html`. On its own that gives every page the same title, and AI crawlers
(which mostly do not run JavaScript) find nothing to read. So the web build has
a second step:

```
npm run web:build  =  expo export --platform web  &&  node scripts/seo/build.mjs
```

`scripts/seo/build.mjs` writes real HTML files into `dist/`. Netlify serves a
real file before its catch-all rewrite, so nothing in the app changes.

| What | Where it comes from | Result |
|------|---------------------|--------|
| App screens (`/`, `/about`, `/why-dibbs`, `/legal/*`) | `appRoutes` in `scripts/seo/pages.mjs` | Own title, description, canonical link, structured data and readable fallback text. The app still loads on top. |
| Content pages (`/faq`, `/guides`, `/guides/*`, `/compare/*`) | `contentPages` and `faq` in `scripts/seo/pages.mjs` | Plain HTML, no app code. These are what assistants quote. |
| `sitemap.xml`, `llms.txt`, `llms-full.txt`, `pricing.md` | Generated from the same data | Cannot drift from the pages. |
| `robots.txt`, `og-image.png`, `logo.png` | `public/` | Copied as is. AI crawlers are named and allowed. |
| IndexNow key file | `INDEXNOW_KEY` in `pages.mjs` | Lets `npm run seo:ping` tell Bing about changes. |

`public/index.html` holds two pairs of markers (`seo:head`, `seo:body`) that the
script fills in. If they are removed the build fails on purpose.

## Adding or changing a page

1. Edit `scripts/seo/pages.mjs`. Add a guide by copying an entry in
   `contentPages`; add a question to `faq`.
2. Set that page's `updated` date. It shows on the page and in the sitemap.
3. Say only what the product does today. No invented numbers or reviews, and
   never imply payment protection or identity verification (see `CLAUDE.md`).
4. After it deploys, run `npm run seo:ping`.

Writing for AI answers: open each page with a two or three sentence answer that
makes sense on its own, use headings phrased the way people ask, and prefer
tables and numbered steps over long paragraphs. Be fair in comparisons;
assistants skip pages that read like ads.

To check a build locally: `npx expo export --platform web --output-dir /tmp/x && node scripts/seo/build.mjs /tmp/x`.

## URL map

Every screen and option has its own address; the full design is in
`docs/superpowers/specs/2026-12-09-url-map-design.md`. Indexable pages added
by it, all generated from `scripts/seo/pages.mjs` and listed in the sitemap:

- `/browse`
- `/browse/clothing`, `/browse/shoes`, `/browse/jewelry`, `/browse/accessories`,
  `/browse/dorm`, `/browse/books`, `/browse/tech`, `/browse/other`

These are a pre-rendered shell; the app then loads the live listings, so their
copy describes the category and how Dibbs works, never current stock or prices.
Everything else (listings, profiles, Community, Inbox, booking, Settings and
so on) is `noindex`: `netlify.toml` sends `X-Robots-Tag: noindex` for those
paths. Search (`?q=`) pages are `noindex` too, set by the app because a header
rule cannot see the query string.

## Not covered

- Listings have a readable address (`/listing/<slug>-<id>`) and stay `noindex`
  because they last 24 hours. They still share the homepage's title and preview
  image. Per-listing link previews would need a Netlify edge function that asks
  the API for the item.
- The app has no link to `/faq` or `/guides` in its own screens yet. Search
  engines find them through the sitemap and the fallback text.

## Needs the owner (accounts and off-site)

A new site is cited by assistants mostly through what other sites say about it,
so these matter as much as the pages.

1. **Google Search Console.** The property `https://trydibbs.com/` was added on
   2026-11-17 under the owner's Google account and is waiting to be verified.
   Its proof file is `public/google19389e622556012c.html` (do not delete it).
   Once that file is live: open search.google.com/search-console, click Verify,
   then Sitemaps, and submit `https://trydibbs.com/sitemap.xml`.
2. **Bing Webmaster Tools.** bing.com/webmasters, "Import from Google Search
   Console". Bing feeds ChatGPT search and Copilot.
3. **Profiles that assistants read.** Google Business Profile is not a fit (no
   storefront). Do: LinkedIn company page, Instagram bio link, Crunchbase,
   Product Hunt, BetaList, AlternativeTo (as an alternative to Facebook
   Marketplace and OfferUp). Use the one-line description from `llms.txt`
   everywhere so the facts match.
4. **Campus mentions.** One honest post in r/UofArizona, a note to the Daily
   Wildcat, and UArizona student org or startup listings. A single article on a
   `.edu` or local news site is worth more than every directory combined.
5. **Monthly check.** Ask ChatGPT, Perplexity, Gemini and Claude: "how do I sell
   used stuff at the University of Arizona", "what is Dibbs trydibbs", "UArizona
   student marketplace". Note whether Dibbs is named and which page is cited.
