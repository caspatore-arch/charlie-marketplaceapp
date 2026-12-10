#!/usr/bin/env node
/**
 * Read-only audit of the live Dibbs website and API.
 *
 *   node scripts/site-audit.mjs            # human-readable report
 *   node scripts/site-audit.mjs --json     # machine-readable
 *   node scripts/site-audit.mjs --strict   # warnings also fail the run
 *
 * Sends only GET and HEAD requests. Never submits a form, signs in or writes
 * anything. Exit code 1 when a check FAILS (or WARNS under --strict), so a
 * scheduled run can alert on regressions. No dependencies: Node 18+.
 *
 * SITE_URL / API_URL override the targets (e.g. a Netlify deploy preview).
 */
import { resolveTxt } from 'node:dns/promises';

const SITE = (process.env.SITE_URL || 'https://trydibbs.com').replace(/\/$/, '');
const API = (process.env.API_URL || 'https://api.trydibbs.com').replace(/\/$/, '');
const HOST = new URL(SITE).hostname;
const args = new Set(process.argv.slice(2));
const UA = 'dibbs-site-audit';

/** @type {{level: 'PASS'|'WARN'|'FAIL', area: string, name: string, detail: string}[]} */
const results = [];
const add = (level, area, name, detail = '') => results.push({ level, area, name, detail });

async function request(url, init = {}) {
  const started = performance.now();
  const res = await fetch(url, {
    redirect: 'manual',
    ...init,
    headers: { 'user-agent': UA, ...(init.headers || {}) },
    signal: AbortSignal.timeout(init.timeoutMs || 30_000),
  });
  return { res, ms: Math.round(performance.now() - started) };
}

/** Run one check; a thrown error becomes a FAIL instead of ending the audit. */
async function check(area, name, fn) {
  try {
    await fn();
  } catch (err) {
    add('FAIL', area, name, err instanceof Error ? err.message : String(err));
  }
}

function meta(html, attr, key) {
  const tag = html.match(new RegExp(`<meta[^>]*${attr}=["']${key}["'][^>]*>`, 'i'))?.[0];
  return tag?.match(/content=["']([^"']*)["']/i)?.[1] ?? null;
}

let homeHtml = '';

await check('Availability', 'Home page loads', async () => {
  const { res, ms } = await request(`${SITE}/`);
  homeHtml = await res.text();
  if (res.status !== 200) return add('FAIL', 'Availability', 'Home page loads', `status ${res.status}`);
  add(ms > 2000 ? 'WARN' : 'PASS', 'Availability', 'Home page loads', `200 in ${ms} ms`);
});

for (const [name, from] of [
  ['http redirects to https', `http://${HOST}/`],
  ['www redirects to root', `https://www.${HOST}/`],
  ['app subdomain redirects to root', `https://app.${HOST}/`],
]) {
  await check('Availability', name, async () => {
    const { res } = await request(from, { method: 'HEAD' });
    const to = res.headers.get('location') || '';
    const ok = [301, 308].includes(res.status) && to.startsWith(`${SITE}`);
    add(ok ? 'PASS' : 'FAIL', 'Availability', name, `${res.status} -> ${to || '(no location)'}`);
  });
}

await check('Availability', 'API health', async () => {
  const { res, ms } = await request(`${API}/api/health`, { timeoutMs: 70_000 });
  const body = await res.text();
  if (res.status !== 200 || !body.includes('"ok":true')) {
    return add('FAIL', 'Availability', 'API health', `status ${res.status}`);
  }
  add(ms > 5000 ? 'WARN' : 'PASS', 'Availability', 'API health', ms > 5000 ? `ok but slow: ${ms} ms (cold start?)` : `ok in ${ms} ms`);
});

await check('Search', 'Title, description, canonical and share image', async () => {
  const title = homeHtml.match(/<title>([^<]*)<\/title>/i)?.[1]?.trim();
  const missing = [
    !title && 'title',
    !meta(homeHtml, 'name', 'description') && 'description',
    !/<link[^>]*rel=["']canonical["']/i.test(homeHtml) && 'canonical',
    !meta(homeHtml, 'property', 'og:image') && 'og:image',
  ].filter(Boolean);
  add(missing.length ? 'FAIL' : 'PASS', 'Search', 'Title, description, canonical and share image', missing.length ? `missing: ${missing.join(', ')}` : `"${title}"`);
});

for (const path of ['/robots.txt', '/sitemap.xml', '/llms.txt', '/og-image.png']) {
  await check('Search', `${path} is served`, async () => {
    const { res } = await request(`${SITE}${path}`);
    const type = res.headers.get('content-type') || '';
    // The SPA catch-all answers 200 with HTML for anything missing, so check the type too.
    const ok = res.status === 200 && !type.includes('text/html');
    add(ok ? 'PASS' : 'FAIL', 'Search', `${path} is served`, `${res.status} ${type}`);
  });
}

await check('Search', 'Every sitemap URL loads', async () => {
  const { res } = await request(`${SITE}/sitemap.xml`);
  const locs = [...(await res.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());
  if (!locs.length) return add('FAIL', 'Search', 'Every sitemap URL loads', 'no <loc> entries');
  const bad = [];
  for (const loc of locs) {
    const r = await request(loc, { method: 'HEAD' });
    if (r.res.status !== 200) bad.push(`${loc} (${r.res.status})`);
  }
  add(bad.length ? 'FAIL' : 'PASS', 'Search', 'Every sitemap URL loads', bad.length ? bad.join(', ') : `${locs.length} URLs`);
});

await check('Search', 'Pages have their own title and canonical', async () => {
  const { res } = await request(`${SITE}/about`);
  const same = (await res.text()) === homeHtml;
  add(same ? 'WARN' : 'PASS', 'Search', 'Pages have their own title and canonical', same ? '/about serves the same HTML as / (single-page app shell)' : '/about differs from /');
});

await check('Search', 'Unknown pages return 404', async () => {
  const { res } = await request(`${SITE}/audit-missing-${Date.now()}`, { method: 'HEAD' });
  add(res.status === 404 ? 'PASS' : 'WARN', 'Search', 'Unknown pages return 404', `status ${res.status}${res.status === 200 ? ' (soft 404)' : ''}`);
});

await check('Speed', 'App bundle size and caching', async () => {
  const src = homeHtml.match(/<script[^>]*src=["']([^"']*\/_expo\/[^"']+\.js)["']/i)?.[1];
  if (!src) return add('WARN', 'Speed', 'App bundle size and caching', 'no /_expo/ script tag found in the HTML');
  const { res } = await request(new URL(src, SITE).href, { headers: { 'accept-encoding': 'br, gzip' } });
  const bytes = (await res.arrayBuffer()).byteLength;
  const cache = res.headers.get('cache-control') || '(none)';
  const maxAge = Number(cache.match(/max-age=(\d+)/)?.[1] ?? 0);
  const mb = (bytes / 1_048_576).toFixed(1);
  add(maxAge >= 86_400 ? 'PASS' : 'WARN', 'Speed', 'Hashed bundle is cached by browsers', `cache-control: ${cache}`);
  add(bytes > 3_500_000 ? 'WARN' : 'PASS', 'Speed', 'App bundle size', `${mb} MB uncompressed, sent as ${res.headers.get('content-encoding') || 'identity'}`);
});

await check('Security', 'Response headers', async () => {
  const { res } = await request(`${SITE}/`, { method: 'HEAD' });
  const h = (n) => res.headers.get(n);
  add(h('strict-transport-security') ? 'PASS' : 'FAIL', 'Security', 'HSTS', h('strict-transport-security') || 'missing');
  const framing = h('x-frame-options') || (h('content-security-policy') || '').match(/frame-ancestors[^;]*/)?.[0];
  add(framing ? 'PASS' : 'WARN', 'Security', 'Clickjacking protection', framing || 'no X-Frame-Options or frame-ancestors');
  for (const name of ['x-content-type-options', 'referrer-policy', 'permissions-policy']) {
    add(h(name) ? 'PASS' : 'WARN', 'Security', name, h(name) ? 'set' : 'missing');
  }
  // A policy that only names frame-ancestors does not limit what scripts can run.
  const limitsScripts = /(default-src|script-src)/.test(h('content-security-policy') || '');
  add(limitsScripts ? 'PASS' : 'WARN', 'Security', 'Script policy (CSP)', limitsScripts ? 'set' : 'no default-src or script-src policy');
});

await check('Security', 'API refuses other websites (CORS)', async () => {
  const { res } = await request(`${API}/api/health`, { headers: { origin: 'https://evil.example' } });
  const allow = res.headers.get('access-control-allow-origin');
  const open = allow === '*' || allow === 'https://evil.example';
  add(open ? 'FAIL' : 'PASS', 'Security', 'API refuses other websites (CORS)', allow ? `allow-origin: ${allow}` : 'no allow-origin for a foreign origin');
});

await check('Email', 'SPF and DMARC records', async () => {
  const flat = async (name) => (await resolveTxt(name).catch(() => [])).map((parts) => parts.join(''));
  const spf = (await flat(HOST)).find((t) => t.startsWith('v=spf1'));
  const dmarc = (await flat(`_dmarc.${HOST}`)).find((t) => t.startsWith('v=DMARC1'));
  add(spf ? 'PASS' : 'FAIL', 'Email', 'SPF record', spf || 'missing');
  if (!dmarc) return add('FAIL', 'Email', 'DMARC record', 'missing');
  add(/p=(quarantine|reject)/.test(dmarc) ? 'PASS' : 'WARN', 'Email', 'DMARC policy enforced', dmarc);
});

const count = (level) => results.filter((r) => r.level === level).length;
const failed = count('FAIL') > 0 || (args.has('--strict') && count('WARN') > 0);

if (args.has('--json')) {
  console.log(JSON.stringify({ site: SITE, api: API, at: new Date().toISOString(), results }, null, 2));
} else {
  console.log(`Site audit: ${SITE} (API ${API})\n`);
  let area = '';
  for (const r of results) {
    if (r.area !== area) console.log(`${area ? '\n' : ''}${(area = r.area)}`);
    console.log(`  ${r.level.padEnd(4)}  ${r.name}${r.detail ? `: ${r.detail}` : ''}`);
  }
  console.log(`\n${count('PASS')} passed, ${count('WARN')} warnings, ${count('FAIL')} failed`);
}

process.exit(failed ? 1 : 0);
