#!/usr/bin/env node
/**
 * On-page SEO check for every URL in the sitemap. Read-only.
 *
 *   node scripts/seo-check.mjs                # check the live site
 *   node scripts/seo-check.mjs --dir dist     # check a local build before it ships
 *   node scripts/seo-check.mjs --json         # machine-readable (the SEO agent compares runs)
 *   node scripts/seo-check.mjs --strict       # warnings also fail the run
 *
 * It reads pages the way a crawler that does not run JavaScript does (GPTBot,
 * ClaudeBot, PerplexityBot, and Google's first pass): the raw HTML only. Live
 * mode sends GET requests and nothing else. Exit code 1 on any FAIL.
 * scripts/site-audit.mjs covers uptime, headers, caching and email DNS.
 *
 * SITE_URL overrides the live target (for example a Netlify deploy preview).
 */
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const argv = process.argv.slice(2);
const flags = new Set(argv);
const dir = flags.has('--dir') ? argv[argv.indexOf('--dir') + 1] : null;
const SITE = (process.env.SITE_URL || 'https://trydibbs.com').replace(/\/$/, '');
const AI_CRAWLERS = ['GPTBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended'];

/** @type {{level: 'PASS'|'WARN'|'FAIL', page: string, name: string, detail: string}[]} */
const results = [];
const add = (level, page, name, detail = '') => results.push({ level, page, name, detail });

/** Raw HTML or text for a site path, or null when nothing is served there. */
async function load(urlPath) {
  if (dir) {
    const clean = urlPath.replace(/\/$/, '');
    const candidates = clean === '' ? ['index.html'] : [clean, `${clean}.html`, `${clean}/index.html`];
    for (const candidate of candidates) {
      const file = path.join(dir, candidate);
      if (existsSync(file) && !file.endsWith(path.sep)) {
        try {
          return await readFile(file, 'utf8');
        } catch {
          // A directory with this name: try the next candidate.
        }
      }
    }
    return null;
  }
  try {
    const res = await fetch(`${SITE}${urlPath}`, {
      headers: { 'user-agent': 'dibbs-seo-check' },
      signal: AbortSignal.timeout(30_000),
    });
    return res.ok ? await res.text() : null;
  } catch {
    return null;
  }
}

function meta(html, attr, key) {
  const tag = html.match(new RegExp(`<meta[^>]*${attr}=["']${key}["'][^>]*>`, 'i'))?.[0];
  return tag?.match(/content=["']([^"']*)["']/i)?.[1]?.trim() ?? null;
}

function readableWords(html) {
  const body = html.match(/<body[\s\S]*<\/body>/i)?.[0] ?? html;
  const text = body
    .replace(/<(script|style|noscript|template)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z#0-9]+;/gi, ' ');
  return text.split(/\s+/).filter((w) => /[a-z0-9]/i.test(w)).length;
}

// ---- Site-level files ------------------------------------------------------

const sitemap = await load('/sitemap.xml');
const locs = [...(sitemap ?? '').matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => ({
  loc: m[1].match(/<loc>([^<]+)<\/loc>/)?.[1]?.trim(),
  lastmod: m[1].match(/<lastmod>([^<]+)<\/lastmod>/)?.[1]?.trim() ?? null,
})).filter((u) => u.loc);

if (!locs.length) {
  add('FAIL', 'site', 'Sitemap lists pages', sitemap ? 'no <url> entries' : 'sitemap.xml not found');
  locs.push({ loc: `${SITE}/`, lastmod: null });
} else {
  add('PASS', 'site', 'Sitemap lists pages', `${locs.length} URLs`);
  const undated = locs.filter((u) => !u.lastmod).length;
  add(undated ? 'WARN' : 'PASS', 'site', 'Sitemap pages are dated', undated ? `${undated} without <lastmod>` : 'all have <lastmod>');
}

// The address pages should name as canonical: the sitemap's own origin.
const CANON = new URL(locs[0].loc).origin;

const robots = await load('/robots.txt');
if (!robots || /<html/i.test(robots)) {
  add('FAIL', 'site', 'robots.txt', 'not found');
} else {
  add(/^sitemap:\s*\S+/im.test(robots) ? 'PASS' : 'WARN', 'site', 'robots.txt names the sitemap', '');
  const groups = robots.split(/\n\s*\n/).map((g) => g.trim()).filter(Boolean);
  const blocks = (agent) => groups.some((g) => new RegExp(`^user-agent:\\s*${agent}\\s*$`, 'im').test(g) && /^disallow:\s*\/\s*$/im.test(g));
  add(blocks('\\*') ? 'FAIL' : 'PASS', 'site', 'robots.txt lets search engines in', blocks('\\*') ? 'Disallow: / for every crawler' : '');
  const shut = AI_CRAWLERS.filter((a) => blocks(a));
  add(shut.length ? 'WARN' : 'PASS', 'site', 'AI crawlers are allowed', shut.length ? `blocked: ${shut.join(', ')}` : AI_CRAWLERS.join(', '));
}

const llms = await load('/llms.txt');
add(llms && !/<html/i.test(llms) ? 'PASS' : 'WARN', 'site', 'llms.txt', llms && !/<html/i.test(llms) ? `${llms.split('\n').length} lines` : 'not found');

// ---- Every page in the sitemap ----------------------------------------------

const pages = [];
for (const { loc } of locs) {
  const urlPath = new URL(loc).pathname;
  const html = await load(urlPath);
  if (!html) {
    add('FAIL', urlPath, 'Page has its own HTML', dir ? 'no file in the build: this URL would get the app shell' : 'did not load');
    continue;
  }

  const title = html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim() ?? '';
  const description = meta(html, 'name', 'description') ?? '';
  const canonical = html.match(/<link[^>]*rel=["']canonical["'][^>]*>/i)?.[0]?.match(/href=["']([^"']*)["']/i)?.[1] ?? '';
  const h1s = (html.match(/<h1[\s>]/gi) || []).length;
  const words = readableWords(html);
  const links = [...html.matchAll(/<a[^>]*href=["'](\/[^"'#?]*)/gi)].map((m) => m[1].replace(/(.)\/$/, '$1'));
  pages.push({ path: urlPath, title, description, canonical, h1s, words, links });

  if (!title) add('FAIL', urlPath, 'Title', 'missing');
  else add(title.length < 15 || title.length > 65 ? 'WARN' : 'PASS', urlPath, 'Title', `${title.length} chars: "${title}"`);

  if (!description) add('FAIL', urlPath, 'Description', 'missing');
  else add(description.length < 70 || description.length > 165 ? 'WARN' : 'PASS', urlPath, 'Description', `${description.length} chars`);

  const wanted = `${CANON}${urlPath === '/' ? '/' : urlPath.replace(/\/$/, '')}`;
  const same = canonical.replace(/\/$/, '') === wanted.replace(/\/$/, '');
  add(same ? 'PASS' : 'FAIL', urlPath, 'Canonical points at this page', canonical ? (same ? '' : `points at ${canonical}`) : 'missing');

  add(h1s === 1 ? 'PASS' : 'WARN', urlPath, 'One main heading', `${h1s} <h1> in the raw HTML`);
  add(words >= 120 ? 'PASS' : 'WARN', urlPath, 'Readable without JavaScript', `${words} words in the raw HTML`);

  if (/<meta[^>]*name=["']robots["'][^>]*noindex/i.test(html)) add('FAIL', urlPath, 'Indexable', 'page says noindex');

  const missingOg = ['og:title', 'og:description', 'og:image', 'og:url'].filter((p) => !meta(html, 'property', p));
  add(missingOg.length ? 'WARN' : 'PASS', urlPath, 'Share tags', missingOg.length ? `missing ${missingOg.join(', ')}` : '');

  const blocks = [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  const types = [];
  let broken = 0;
  for (const block of blocks) {
    try {
      for (const node of [JSON.parse(block[1])].flat()) types.push(...[node['@type'] ?? node['@graph']?.map((n) => n['@type'])].flat());
    } catch {
      broken += 1;
    }
  }
  if (broken) add('FAIL', urlPath, 'Structured data', `${broken} JSON-LD block(s) are not valid JSON`);
  else add(blocks.length ? 'PASS' : 'WARN', urlPath, 'Structured data', blocks.length ? types.filter(Boolean).join(', ') : 'none');

  const noAlt = (html.match(/<img(?![^>]*\balt=)[^>]*>/gi) || []).length;
  if (noAlt) add('WARN', urlPath, 'Images have alt text', `${noAlt} without alt`);
}

// ---- Across pages -------------------------------------------------------------

for (const field of ['title', 'description']) {
  const seen = new Map();
  for (const p of pages) if (p[field]) seen.set(p[field], [...(seen.get(p[field]) || []), p.path]);
  const dupes = [...seen.values()].filter((paths) => paths.length > 1);
  add(dupes.length ? 'FAIL' : 'PASS', 'site', `Every page has its own ${field}`, dupes.map((d) => d.join(' = ')).join('; '));
}

const known = new Set(pages.map((p) => p.path.replace(/(.)\/$/, '$1')));
const linkedTo = new Set(pages.flatMap((p) => p.links.filter((l) => l !== p.path)));
const orphans = [...known].filter((p) => p !== '/' && !linkedTo.has(p));
if (pages.length > 1) {
  add(orphans.length ? 'WARN' : 'PASS', 'site', 'Every page is linked from another page', orphans.length ? `no inbound link in the raw HTML: ${orphans.join(', ')}` : '');
}

// ---- Report -------------------------------------------------------------------

const count = (level) => results.filter((r) => r.level === level).length;
const failed = count('FAIL') > 0 || (flags.has('--strict') && count('WARN') > 0);

if (flags.has('--json')) {
  const summary = { pass: count('PASS'), warn: count('WARN'), fail: count('FAIL') };
  console.log(JSON.stringify({ target: dir ? `build:${dir}` : SITE, at: new Date().toISOString(), summary, pages, results }, null, 2));
} else {
  console.log(`SEO check: ${dir ? `local build in ${dir}` : SITE}\n`);
  let page = '';
  for (const r of results.filter((x) => x.level !== 'PASS' || flags.has('--all'))) {
    if (r.page !== page) console.log(`${page ? '\n' : ''}${(page = r.page)}`);
    console.log(`  ${r.level.padEnd(4)}  ${r.name}${r.detail ? `: ${r.detail}` : ''}`);
  }
  console.log(`\n${count('PASS')} passed, ${count('WARN')} warnings, ${count('FAIL')} failed (passes hidden; --all shows them)`);
}

process.exit(failed ? 1 : 0);
