/**
 * Visit and sign-up source counters, checked against a throwaway PGlite.
 *
 *   npm run test:visit-sources
 *
 * Covers: source normalisation (aliases, unknown -> other, missing -> direct),
 * an old-style request with no `source`, counters split by source, the
 * sign-up counter, the unknown-platform 400, getVisitStats totals adding up
 * across sources, and the client's pure source detection (lib/visitSource.ts).
 *
 * Modules are loaded with `await import(...)` after the env block: the db
 * client reads PGLITE_DIR when it is first imported.
 */
import fs from 'node:fs';
import path from 'node:path';

process.env.PGLITE_DIR ??= 'backend/data/visit-sources-check-pg';
if (!process.env.DATABASE_URL) {
  fs.rmSync(path.resolve(process.env.PGLITE_DIR), { recursive: true, force: true });
}

let passes = 0;
let failures = 0;
function check(label: string, condition: boolean, detail = ''): void {
  if (condition) passes += 1;
  else failures += 1;
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`);
}

async function main() {
  const { db, pglite } = await import('../backend/db/client');
  const { runMigrations } = await import('../backend/db/migrate');
  const { __resetRateLimitsForTests } = await import('../backend/ratelimit');
  const visits = await import('../backend/admin/visits');
  const client = await import('../lib/visitSource');
  const { app } = await import('../backend/hono');
  await runMigrations();
  void db;

  // --- server normalisation
  const n = visits.normaliseVisitSource;
  check('missing -> direct', n(undefined) === 'direct' && n('') === 'direct' && n('  ') === 'direct');
  check('aliases', n('ig') === 'instagram' && n('TT') === 'tiktok' && n('fb') === 'facebook' && n('twitter') === 'x' && n('newsletter') === 'email');
  check('listed values pass through', visits.VISIT_SOURCES.every((s) => n(s) === s));
  check('unknown -> other', n('myspace') === 'other' && n('https://evil.example/?a=1') === 'other');

  // --- client list mirrors the server list
  check('client list matches server list', JSON.stringify(client.VISIT_SOURCES) === JSON.stringify(visits.VISIT_SOURCES));

  // --- HTTP
  const post = (p: string) => app.request(p, { method: 'POST', headers: { 'cf-connecting-ip': '203.0.113.50' } });
  __resetRateLimitsForTests();
  check('old-style request (no source) is 204', (await post('/api/visit?platform=web')).status === 204);
  check('instagram web visit', (await post('/api/visit?platform=web&source=instagram')).status === 204);
  check('alias ig counts as instagram', (await post('/api/visit?platform=web&source=ig')).status === 204);
  check('unknown source is 204 and stored as other', (await post('/api/visit?platform=ios&source=weird-site.com')).status === 204);
  const bad = await post('/api/visit?platform=toaster&source=instagram');
  check('unknown platform is 400', bad.status === 400);

  const raw = await (pglite as { query: (q: string) => Promise<{ rows: { source: string; platform: string; visits: number }[] }> }).query(
    'select source, platform, visits from site_visits order by source, platform',
  );
  const by = (src: string, plat: string) => raw.rows.find((r) => r.source === src && r.platform === plat)?.visits ?? 0;
  check('old request stored as direct', by('direct', 'web') === 1);
  check('instagram web = 2 (plain + alias)', by('instagram', 'web') === 2, JSON.stringify(raw.rows));
  check('unknown ios stored as other, no raw value', by('other', 'ios') === 1 && !raw.rows.some((r) => r.source.includes('weird')));

  const stats = await visits.getVisitStats();
  check('last30BySource has every source with zeros', visits.VISIT_SOURCES.every((s) => typeof stats.last30BySource[s] === 'number'));
  check('by-source split', stats.last30BySource.instagram === 2 && stats.last30BySource.direct === 1 && stats.last30BySource.other === 1 && stats.last30BySource.tiktok === 0);
  const sourceSum = Object.values(stats.last30BySource).reduce((a, b) => a + b, 0);
  const platformSum = Object.values(stats.last30ByPlatform).reduce((a, b) => a + b, 0);
  check('totals add up across sources', stats.total === 4 && stats.last30Days === 4 && stats.today === 4 && sourceSum === 4 && platformSum === 4, `total ${stats.total}, sources ${sourceSum}, platforms ${platformSum}`);
  check('existing fields still present', stats.daily.length === 30 && stats.last7Days === 4);

  // --- sign-ups
  check('signup instagram', (await post('/api/visit/signup?source=instagram')).status === 204);
  check('signup alias tt', (await post('/api/visit/signup?source=tt')).status === 204);
  check('signup without source -> direct', (await post('/api/visit/signup')).status === 204);
  const su = await visits.getSignupSourceStats();
  check('signup totals per source, zeros included', su.instagram === 1 && su.tiktok === 1 && su.direct === 1 && su.google === 0 && Object.keys(su).length === visits.VISIT_SOURCES.length, JSON.stringify(su));
  check('signup limited to a few per hour', (await Promise.all([1, 2, 3, 4].map(() => post('/api/visit/signup?source=email')))).some((r) => r.status === 429));
  const visitStatsAfter = await visits.getVisitStats();
  check('signups do not touch visit counts', visitStatsAfter.total === 4);

  // --- client detection (pure)
  const d = client.detectSource;
  const own = 'dibbs.test';
  check('?src= wins over utm and referrer', d({ search: '?src=tt&utm_source=fb', referrer: 'https://www.instagram.com/', ownHost: own }) === 'tiktok');
  check('utm_source next', d({ search: '?utm_source=newsletter', referrer: 'https://www.instagram.com/', ownHost: own }) === 'email');
  check('unknown ?src= -> other', d({ search: '?src=blog', referrer: '', ownHost: own }) === 'other');
  const ref = (u: string) => d({ search: '', referrer: u, ownHost: own });
  check('referrer hosts', ref('https://l.instagram.com/?u=x') === 'instagram' && ref('https://www.tiktok.com/') === 'tiktok' && ref('https://m.facebook.com/') === 'facebook' && ref('https://l.facebook.com/l.php') === 'facebook' && ref('https://fb.com/') === 'facebook');
  check('x hosts', ref('https://t.co/abc') === 'x' && ref('https://x.com/') === 'x' && ref('https://twitter.com/') === 'x');
  check('other known hosts', ref('https://www.snapchat.com/') === 'snapchat' && ref('https://lnkd.in/x') === 'linkedin' && ref('https://www.linkedin.com/') === 'linkedin' && ref('https://youtu.be/x') === 'youtube' && ref('https://www.reddit.com/r/x') === 'reddit');
  check('google search hosts', ref('https://www.google.com/') === 'google' && ref('https://www.google.co.uk/') === 'google');
  check('lookalike host is other', ref('https://notinstagram.com/') === 'other' && ref('https://google.evil.com/') === 'other');
  check('own host and no referrer are direct', ref('https://dibbs.test/browse') === 'direct' && ref('https://www.dibbs.test/') === 'direct' && ref('') === 'direct');
  check('other external referrer', ref('https://somewhere.example/post') === 'other');

  await pglite?.close();
  console.log(`\n${passes} passed, ${failures} failed`);
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
