# SEO agent log

The SEO agent (`.claude/agents/seo-agent.md`) reads this at the start of every run and updates it at the end. It is the agent's only memory between runs, so keep it short and current. People can edit it too: reorder the backlog or answer a question and the next run follows.

**Mode:** `pr` (open one pull request per run; never merge). Change to `report` to keep the agent from pushing anything.

**Last IndexNow ping:** never

## Runs

Numbers are passed / warnings / failed from the two scripts, run against the live site.

| Date | `seo-check.mjs` | `site-audit.mjs` | Pages in sitemap | What changed |
|---|---|---|---|---|
| 2026-11-17 | 32 / 6 / 6 | 14 / 10 / 0 | 5 | Baseline, taken by hand when the agent was set up. No agent run yet. |

## Backlog (top first)

1. **Every page shares one title, description and canonical.** All six failures in the baseline are this. The fix is the SEO build in `scripts/seo/` (`build.mjs` writes real HTML per page). As of 2026-11-17 it was uncommitted in the shared checkout. Once it is live, rerun the check and confirm the failures are gone.
2. **Home page is thin without JavaScript** (115 words in the raw HTML). Check again after item 1 ships, since the build adds readable fallback text.
3. **Sitemap has no `<lastmod>` dates.** The SEO build generates the sitemap from each page's `updated` date; confirm after item 1.
4. **Structured data is only Organization and WebSite**, and the Organization logo points at the 1200x630 share banner instead of a logo. Add FAQ markup to `/faq` once that page is live.
5. **Find the next two questions worth a page.** Research what UArizona students search for around selling and buying used things (move-out in December and May, textbooks, dorm furniture, bikes) and what currently answers it. Propose before writing.

## Questions for the owner

- **Google Search Console and Bing Webmaster Tools.** The agent cannot sign in. Without them it can see what the pages say but not which searches show Dibbs or which pages Google has indexed. If you verify the site and submit `https://trydibbs.com/sitemap.xml`, a monthly export of the "Performance" report dropped into `docs/seo/` would let the agent work from real search data.

## Notes

- Uptime, response headers, caching and email DNS are checked by `scripts/site-audit.mjs`, not here.
- The site is a waitlist as of 2026-11-17. Pages must not describe browsing or buying as open to everyone until it is.
