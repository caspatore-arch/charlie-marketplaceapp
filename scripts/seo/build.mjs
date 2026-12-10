// Runs after `expo export --platform web` (see "web:build" in package.json).
//
// The app is a single-page app: Netlify answers every URL with the same
// index.html. That is fine for people, but it means every page shares one
// title and one canonical link, and crawlers that do not run JavaScript
// (GPTBot, ClaudeBot, PerplexityBot) find nothing to read.
//
// This script writes real HTML files into dist/. Netlify serves a real file
// before its catch-all rewrite, so:
//   - app screens (/about, /why-dibbs, ...) get their own title, description,
//     canonical link and readable fallback text, then load the app as usual;
//   - content pages (/faq, /guides/..., /compare/...) are plain HTML with no
//     app code at all;
//   - sitemap.xml, llms.txt, llms-full.txt, pricing.md and the IndexNow key
//     file are generated from the same data, so they cannot drift apart.
//
// Content lives in scripts/seo/pages.mjs. Usage: node scripts/seo/build.mjs [distDir]

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  CONTACT_EMAIL,
  INDEXNOW_KEY,
  ONE_LINE,
  SITE,
  appRoutes,
  contentPages,
  faq,
} from './pages.mjs';

const dist = path.resolve(process.argv[2] ?? 'dist');

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Turn our small HTML fragments into plain text (for JSON-LD and llms-full.txt). */
function toText(html) {
  return html
    .replace(/<h2[^>]*>/g, '\n\n## ')
    .replace(/<h3[^>]*>/g, '\n\n### ')
    .replace(/<li[^>]*>/g, '\n- ')
    .replace(/<\/t[hd]>\s*<t[hd][^>]*>/g, ' | ')
    .replace(/<tr[^>]*>/g, '\n')
    .replace(/<\/(p|h1|h2|h3|ol|ul|table)>/g, '\n')
    .replace(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/g, (_, href, label) =>
      href.startsWith('mailto:') ? label : `${label} (${href.startsWith('/') ? SITE + href : href})`,
    )
    .replace(/<[^>]+>/g, '')
    .replace(/&middot;/g, '·')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n /g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const url = (p) => SITE + p;
const prettyDate = (iso) =>
  new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });

// --- structured data -------------------------------------------------------

const org = {
  '@type': 'Organization',
  '@id': `${SITE}/#org`,
  name: 'Dibbs',
  url: `${SITE}/`,
  logo: `${SITE}/logo.png`,
  email: CONTACT_EMAIL,
  description: ONE_LINE,
  areaServed: { '@type': 'CollegeOrUniversity', name: 'University of Arizona', address: { '@type': 'PostalAddress', addressLocality: 'Tucson', addressRegion: 'AZ', addressCountry: 'US' } },
};
const website = {
  '@type': 'WebSite',
  '@id': `${SITE}/#site`,
  name: 'Dibbs',
  url: `${SITE}/`,
  description: 'Free campus marketplace for University of Arizona students to buy and sell used items and meet at public campus spots.',
  publisher: { '@id': `${SITE}/#org` },
  inLanguage: 'en-US',
};

function breadcrumbs(page) {
  const parts = page.path.split('/').filter(Boolean);
  const items = [{ name: 'Dibbs', item: `${SITE}/` }];
  if (parts.length > 1 && parts[0] === 'guides') items.push({ name: 'Guides', item: url('/guides') });
  items.push({ name: page.h1 ?? page.title, item: url(page.path) });
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, ...it })),
  };
}

function graphFor(page) {
  const webPage = {
    '@type': 'WebPage',
    '@id': `${url(page.path)}#page`,
    url: url(page.path),
    name: page.title,
    description: page.description,
    isPartOf: { '@id': `${SITE}/#site` },
    dateModified: page.updated,
    inLanguage: 'en-US',
  };
  if (page.path === '/') return [org, website, webPage];

  const graph = [org, website, webPage];
  if (page.kind) graph.push(breadcrumbs(page));
  const article = {
    '@type': 'Article',
    headline: page.h1,
    description: page.description,
    datePublished: page.published ?? page.updated,
    dateModified: page.updated,
    author: { '@id': `${SITE}/#org` },
    publisher: { '@id': `${SITE}/#org` },
    mainEntityOfPage: { '@id': `${url(page.path)}#page` },
    image: `${SITE}/og-image.png`,
  };
  if (page.kind === 'article') graph.push(article);
  if (page.kind === 'howto') {
    graph.push(article, {
      '@type': 'HowTo',
      name: page.h1,
      description: page.description,
      step: page.steps.map((s, i) => ({ '@type': 'HowToStep', position: i + 1, name: s.name, text: s.text })),
    });
  }
  if (page.kind === 'faq') {
    graph.push({
      '@type': 'FAQPage',
      mainEntity: faq.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: toText(f.a) },
      })),
    });
  }
  return graph;
}

/** The tags search engines, AI assistants and link previews read. */
function headTags(page) {
  const og = page.ogDescription ?? page.description;
  const json = JSON.stringify({ '@context': 'https://schema.org', '@graph': graphFor(page) }).replace(/</g, '\\u003c');
  return `<title>${esc(page.title)}</title>
    <meta name="description" content="${esc(page.description)}" />
    <link rel="canonical" href="${url(page.path)}" />
    <meta name="theme-color" content="#0D305B" />
    <meta property="og:type" content="${page.kind === 'article' || page.kind === 'howto' ? 'article' : 'website'}" />
    <meta property="og:site_name" content="Dibbs" />
    <meta property="og:url" content="${url(page.path)}" />
    <meta property="og:title" content="${esc(page.title)}" />
    <meta property="og:description" content="${esc(og)}" />
    <meta property="og:image" content="${SITE}/og-image.png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="Dibbs, the University of Arizona campus marketplace" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(page.title)}" />
    <meta name="twitter:description" content="${esc(og)}" />
    <meta name="twitter:image" content="${SITE}/og-image.png" />
    <link rel="alternate" type="text/plain" href="${SITE}/llms.txt" title="Dibbs summary for AI assistants" />
    <script type="application/ld+json">${json}</script>`;
}

// --- app screens: reuse the exported shell, swap head and fallback text -----

function between(html, name, replacement) {
  const start = `<!-- seo:${name} -->`;
  const end = `<!-- /seo:${name} -->`;
  const a = html.indexOf(start);
  const b = html.indexOf(end);
  if (a === -1 || b === -1 || b < a) {
    throw new Error(`public/index.html is missing the "${start} ... ${end}" markers that scripts/seo/build.mjs fills in.`);
  }
  return html.slice(0, a + start.length) + '\n    ' + replacement + '\n    ' + html.slice(b);
}

function renderAppRoute(shell, page) {
  return between(between(shell, 'head', headTags(page)), 'body', page.body.trim());
}

// --- content pages: standalone HTML, no JavaScript --------------------------

const CSS = `
  :root { --navy: #0d305b; --ink: #161513; --muted: #5d5850; --bg: #fcf8f7; --line: #e6dfda; --card: #ffffff; }
  * { box-sizing: border-box; }
  html { -webkit-text-size-adjust: 100%; }
  body { margin: 0; background: var(--bg); color: var(--ink); line-height: 1.6;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
  a { color: var(--navy); }
  .wrap { max-width: 720px; margin: 0 auto; padding: 0 20px; }
  header.site { border-bottom: 1px solid var(--line); background: var(--card); }
  header.site .wrap { display: flex; align-items: center; gap: 18px; flex-wrap: wrap; padding-top: 14px; padding-bottom: 14px; }
  .brand { font-weight: 800; font-size: 22px; letter-spacing: -0.02em; color: var(--navy); text-decoration: none; margin-right: auto; }
  header.site nav { display: flex; gap: 16px; flex-wrap: wrap; align-items: center; font-size: 15px; }
  header.site nav a { text-decoration: none; }
  .btn { display: inline-block; background: var(--navy); color: #fff !important; text-decoration: none; font-weight: 600;
    padding: 10px 18px; border-radius: 999px; }
  main { padding: 36px 0 56px; }
  .crumbs { font-size: 14px; color: var(--muted); margin: 0 0 12px; }
  h1 { color: var(--navy); font-size: 32px; line-height: 1.2; letter-spacing: -0.02em; margin: 0 0 12px; text-wrap: balance; }
  h2 { font-size: 22px; line-height: 1.3; margin: 40px 0 10px; }
  h3 { font-size: 18px; margin: 28px 0 6px; }
  p, li { font-size: 17px; }
  .meta { color: var(--muted); font-size: 14px; margin: 0 0 20px; }
  .lead { font-size: 19px; background: var(--card); border: 1px solid var(--line); border-left: 4px solid var(--navy);
    border-radius: 10px; padding: 16px 18px; margin: 0 0 8px; }
  .note { color: var(--muted); font-size: 14px; }
  .table { overflow-x: auto; margin: 12px 0; border: 1px solid var(--line); border-radius: 10px; background: var(--card); }
  table { border-collapse: collapse; width: 100%; font-size: 15px; }
  th, td { text-align: left; vertical-align: top; padding: 10px 12px; border-bottom: 1px solid var(--line); }
  tr:last-child > * { border-bottom: 0; }
  thead th { background: #f4eeea; }
  .cards { list-style: none; padding: 0; margin: 20px 0; display: grid; gap: 12px; }
  .cards a { display: block; background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 16px 18px; text-decoration: none; }
  .cards strong { display: block; font-size: 18px; }
  .cards span { color: var(--muted); font-size: 15px; }
  .cta { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 22px; margin-top: 44px; }
  .cta h2 { margin-top: 0; }
  footer.site { border-top: 1px solid var(--line); color: var(--muted); font-size: 14px; padding: 24px 0 40px; }
  footer.site a { margin-right: 14px; }
  @media (max-width: 480px) { h1 { font-size: 27px; } p, li { font-size: 16px; } }
`;

function contentBody(page) {
  const guides = contentPages.filter((p) => p.path.startsWith('/guides/') || p.path.startsWith('/compare/'));
  if (page.kind === 'faq') {
    return faq.map((f) => `<h2>${esc(f.q)}</h2>\n<p>${f.a}</p>`).join('\n');
  }
  if (page.kind === 'hub') {
    const cards = guides
      .map((g) => `<li><a href="${g.path}"><strong>${esc(g.h1)}</strong><span>${esc(g.card ?? g.llms)}</span></a></li>`)
      .join('\n');
    return `<ul class="cards">\n${cards}\n<li><a href="/faq"><strong>Dibbs FAQ</strong><span>Fees, meetups, payment and who can use it.</span></a></li>\n</ul>`;
  }
  let html = page.body.trim();
  if (page.steps) {
    const steps = page.steps.map((s) => `<li><strong>${esc(s.name)}.</strong> ${esc(s.text)}</li>`).join('\n');
    html = html.replace('{{steps}}', `<ol>\n${steps}\n</ol>`);
  }
  // Wide tables scroll sideways on phones instead of stretching the page.
  return html.replace(/<table>/g, '<div class="table"><table>').replace(/<\/table>/g, '</table></div>');
}

function renderContentPage(page) {
  const inGuides = page.path.startsWith('/guides/');
  const crumbs = `<p class="crumbs"><a href="/">Dibbs</a>${inGuides ? ' &rsaquo; <a href="/guides">Guides</a>' : ''}</p>`;
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    ${headTags(page)}
    <link rel="icon" href="/favicon.ico" />
    <style>${CSS}</style>
  </head>
  <body>
    <header class="site">
      <div class="wrap">
        <a class="brand" href="/">Dibbs</a>
        <nav aria-label="Site">
          <a href="/about">How it works</a>
          <a href="/guides">Guides</a>
          <a href="/faq">FAQ</a>
          <a class="btn" href="/">Open Dibbs</a>
        </nav>
      </div>
    </header>
    <main>
      <article class="wrap">
        ${crumbs}
        <h1>${esc(page.h1)}</h1>
        <p class="meta">By the Dibbs team &middot; Last updated <time datetime="${page.updated}">${prettyDate(page.updated)}</time></p>
        <p class="lead">${esc(page.lead)}</p>
        ${contentBody(page)}
        <section class="cta">
          <h2>Buy and sell on campus with Dibbs</h2>
          <p>Dibbs is the free marketplace for University of Arizona students. List it for 24 hours, a buyer books a time and a campus spot, and you hand it off in person.</p>
          <p><a class="btn" href="/">Open Dibbs</a></p>
        </section>
      </article>
    </main>
    <footer class="site">
      <div class="wrap">
        <p>
          <a href="/about">How Dibbs works</a><a href="/why-dibbs">Why Dibbs</a><a href="/guides">Guides</a><a href="/faq">FAQ</a>
          <a href="/compare/dibbs-vs-facebook-marketplace-vs-offerup">Compare</a><a href="/legal/terms">Terms</a><a href="/legal/privacy">Privacy</a>
        </p>
        <p>Dibbs is independent and is not run by the University of Arizona. Buyers pay sellers directly; Dibbs does not hold money or offer payment protection. Contact: <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a></p>
      </div>
    </footer>
  </body>
</html>
`;
}

// --- machine-readable files -------------------------------------------------

function sitemap(pages) {
  const priority = (p) => (p.path === '/' ? '1.0' : p.path.startsWith('/legal') ? '0.3' : '0.8');
  const rows = pages
    .map((p) => `  <url><loc>${url(p.path)}</loc><lastmod>${p.updated}</lastmod><priority>${priority(p)}</priority></url>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!-- Generated by scripts/seo/build.mjs from scripts/seo/pages.mjs. -->\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows}\n</urlset>\n`;
}

function llmsTxt() {
  const link = (p) => `- [${p.h1}](${url(p.path)}): ${p.llms}`;
  const guides = contentPages.filter((p) => p.kind === 'article' || p.kind === 'howto');
  return `# Dibbs

> ${ONE_LINE}

Dibbs is independent and is not run by the University of Arizona. It is free: no listing fees and no transaction fees. Buyers pay sellers directly at the meetup; Dibbs does not process payments, hold money or offer buyer or seller payment protection. A "Campus email verified" badge means someone controls a University of Arizona email address. It is not identity verification. Dibbs runs in the browser at ${SITE}; there is no shipping.

## About Dibbs

- [How Dibbs works](${url('/about')}): listing for 24 hours, booking a campus meetup, handing off
- [Why Dibbs](${url('/why-dibbs')}): fixed price, no fees, public campus meetups
- [Dibbs FAQ](${url('/faq')}): ${contentPages.find((p) => p.path === '/faq').llms}
- [Pricing](${url('/pricing.md')}): free, with no fees

## Guides

${guides.map(link).join('\n')}

## Optional

- [Everything on one page](${url('/llms-full.txt')}): the FAQ and all guides as plain text
- [Terms](${url('/legal/terms')})
- [Privacy](${url('/legal/privacy')})
- Contact: ${CONTACT_EMAIL}
`;
}

function llmsFull() {
  const parts = [`# Dibbs\n\n> ${ONE_LINE}\n\nSource: ${SITE}. Contact: ${CONTACT_EMAIL}.`];
  parts.push(`# Dibbs FAQ\n\nSource: ${url('/faq')}\n\n` + faq.map((f) => `## ${f.q}\n\n${toText(f.a)}`).join('\n\n'));
  for (const p of contentPages.filter((x) => x.kind === 'article' || x.kind === 'howto')) {
    parts.push(`# ${p.h1}\n\nSource: ${url(p.path)}\nLast updated: ${p.updated}\n\n${p.lead}\n\n${toText(contentBody(p))}`);
  }
  return parts.join('\n\n---\n\n') + '\n';
}

const pricingMd = `# Pricing: Dibbs

Dibbs is free.

- Listing an item: $0
- Selling an item: $0 (no transaction fee, no commission; sellers keep 100% of the asking price)
- Buying an item: the seller's asking price, paid directly to the seller at the meetup
- Subscriptions or paid tiers: none

Dibbs does not process payments, hold money or offer payment protection.

Last updated: 2026-11-17. Source: ${SITE}/faq
`;

// --- write everything -------------------------------------------------------

/** "/about" -> dist/about.html, "/" -> dist/index.html. Netlify serves /about from about.html. */
const fileFor = (p) => path.join(dist, p === '/' ? 'index.html' : `${p.slice(1)}.html`);

async function write(file, contents) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, contents);
}

const shell = await readFile(path.join(dist, 'index.html'), 'utf8');
if (!shell.includes('/_expo/')) {
  throw new Error(`${dist}/index.html has no app bundle. Run "expo export --platform web" first.`);
}

for (const page of appRoutes) await write(fileFor(page.path), renderAppRoute(shell, page));
for (const page of contentPages) await write(fileFor(page.path), renderContentPage(page));

const all = [...appRoutes, ...contentPages];
await write(path.join(dist, 'sitemap.xml'), sitemap(all));
await write(path.join(dist, 'llms.txt'), llmsTxt());
await write(path.join(dist, 'llms-full.txt'), llmsFull());
await write(path.join(dist, 'pricing.md'), pricingMd);
await write(path.join(dist, `${INDEXNOW_KEY}.txt`), INDEXNOW_KEY);

console.log(`SEO: wrote ${appRoutes.length} app pages, ${contentPages.length} content pages, sitemap.xml, llms.txt, llms-full.txt, pricing.md to ${dist}`);
