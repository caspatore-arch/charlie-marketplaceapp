// Tells Bing (and through it ChatGPT search, Copilot and DuckDuckGo) that
// pages changed, so they are crawled in minutes instead of weeks. No account
// needed: the key file at https://trydibbs.com/<key>.txt proves ownership.
//
// Run after a deploy that changed public pages:  npm run seo:ping
// Google does not use IndexNow; it relies on the sitemap in Search Console.

import { INDEXNOW_KEY, SITE, appRoutes, contentPages } from './pages.mjs';

const host = new URL(SITE).host;
const keyLocation = `${SITE}/${INDEXNOW_KEY}.txt`;

const live = await fetch(keyLocation).then((r) => (r.ok ? r.text() : ''), () => '');
if (live.trim() !== INDEXNOW_KEY) {
  console.error(`Not pinging: ${keyLocation} is not live yet. Deploy the site first, then run this again.`);
  process.exit(1);
}

const urlList = [...appRoutes, ...contentPages].map((p) => SITE + p.path);
const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'content-type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host, key: INDEXNOW_KEY, keyLocation, urlList }),
});
console.log(`IndexNow answered ${res.status} for ${urlList.length} URLs (200 or 202 means accepted).`);
process.exit(res.ok ? 0 : 1);
