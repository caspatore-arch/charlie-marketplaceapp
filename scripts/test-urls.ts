import assert from 'node:assert/strict';
import browseMeta from '../lib/browse-meta.json';
import { CATEGORIES } from '../constants/campus';
import { appRoutes } from '../scripts/seo/pages.mjs';
import {
  slugify,
  listingPath,
  listingIdFromParam,
  parseBrowse,
  browseHref,
  oneOf,
  DEFAULT_BROWSE,
  type BrowseState,
} from '../lib/urls';

const U = '3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c';

assert.equal(slugify('Blue Nike Hoodie (M)!'), 'blue-nike-hoodie-m');
assert.equal(slugify('🔥🔥'), '');
assert.equal(slugify('日本語'), '');
const long = slugify('word '.repeat(40));
assert.ok(long.length <= 60 && long.length > 0 && !long.endsWith('-') && !long.startsWith('-'));

assert.equal(listingPath({ id: U, title: 'Mini Fridge' }), '/listing/mini-fridge-' + U);
for (const t of ['', null, '🔥', undefined]) assert.equal(listingPath({ id: U, title: t }), '/listing/' + U);

assert.equal(listingIdFromParam(U), U);
assert.equal(listingIdFromParam('mini-fridge-' + U), U);
assert.equal(listingIdFromParam(U.toUpperCase()), U);
assert.equal(listingIdFromParam('abc'), null);
assert.equal(listingIdFromParam(undefined), null);
assert.equal(listingIdFromParam(['x-' + U]), U);

const p = parseBrowse('tech', { q: 'airpods', max: '50', sort: 'zzz', view: 'swipe' });
assert.equal(p.category, 'tech');
assert.equal(p.q, 'airpods');
assert.equal(p.maxCents, 5000);
assert.equal(p.sort, DEFAULT_BROWSE.sort);
assert.equal(p.view, 'swipe');

assert.deepEqual(parseBrowse('xyz', {}), DEFAULT_BROWSE);
const bad = parseBrowse(undefined, { min: '-3', max: 'abc' });
assert.equal(bad.minCents, null);
assert.equal(bad.maxCents, null);

assert.equal(browseHref(DEFAULT_BROWSE), '/browse');
assert.equal(
  browseHref({ ...DEFAULT_BROWSE, category: 'tech', q: 'air pods', maxCents: 5000 }),
  '/browse/tech?q=air+pods&max=50',
);

const full: BrowseState = {
  category: 'shoes',
  q: 'air force',
  sort: 'hot',
  view: 'swipe',
  minCents: 1000,
  maxCents: 7500,
  size: '10',
  pickupToday: true,
  archived: true,
};
const href = browseHref(full);
assert.equal(href, '/browse/shoes?q=air+force&min=10&max=75&size=10&pickup=today&sort=hot&view=swipe&archive=1');
const [path, qs = ''] = href.split('?');
const query: Record<string, string> = {};
new URLSearchParams(qs).forEach((v, k) => (query[k] = v));
assert.deepEqual(parseBrowse(path.split('/')[2], query), full);

const opts = ['meetups', 'offers', 'messages'] as const;
assert.equal(oneOf('offers', opts, 'meetups'), 'offers');
assert.equal(oneOf('foo', opts, 'meetups'), 'meetups');
assert.equal(oneOf(['offers', 'x'], opts, 'meetups'), 'offers');

// The live app (components/browse/BrowseScreen.tsx) and the pre-rendered pages
// (scripts/seo/pages.mjs) read the same lib/browse-meta.json; pin that every
// /browse page uses it word for word.
for (const key of ['all', ...CATEGORIES]) {
  const route = appRoutes.find((r: { path: string }) => r.path === (key === 'all' ? '/browse' : `/browse/${key}`));
  const meta = (browseMeta as Record<string, { title: string; description: string }>)[key];
  assert.ok(route && meta, `browse page for ${key}`);
  assert.equal(route.title, meta.title);
  assert.equal(route.description, meta.description);
}

console.log('urls: all checks passed');
