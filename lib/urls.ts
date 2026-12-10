/**
 * Pure URL helpers: listing slugs and Browse address state.
 * Imports only plain constants so it runs under tsx (no react-native).
 */
import { CATEGORIES, type Category } from '@/constants/campus';

export const SITE_ORIGIN: string = (
  process.env.EXPO_PUBLIC_WEB_BASE_URL || 'https://trydibbs.com'
).replace(/\/+$/, '');

type Param = string | string[] | undefined;
const first = (v: Param): string | undefined => (Array.isArray(v) ? v[0] : v);

export function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
}

export function listingPath(l: { id: string; title?: string | null }): string {
  const slug = l.title ? slugify(l.title) : '';
  return slug ? `/listing/${slug}-${l.id}` : `/listing/${l.id}`;
}

const UUID_TAIL = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

export function listingIdFromParam(param: Param): string | null {
  const v = first(param);
  if (!v) return null;
  const m = UUID_TAIL.exec(v);
  return m ? m[1].toLowerCase() : null;
}

export const BROWSE_SORTS = ['new', 'hot'] as const;
export type BrowseSort = (typeof BROWSE_SORTS)[number];

export type BrowseState = {
  category: Category | null;
  q: string;
  sort: BrowseSort;
  view: 'grid' | 'swipe';
  minCents: number | null;
  maxCents: number | null;
  size: string | null;
  pickupToday: boolean;
  archived: boolean;
};

export const DEFAULT_BROWSE: BrowseState = {
  category: null,
  q: '',
  sort: 'new',
  view: 'grid',
  minCents: null,
  maxCents: null,
  size: null,
  pickupToday: false,
  archived: false,
};

export function oneOf<T extends string>(value: Param, allowed: readonly T[], fallback: T): T {
  const v = first(value);
  return v !== undefined && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
}

function dollarsToCents(v: Param): number | null {
  const s = first(v);
  if (s === undefined || s.trim() === '') return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

export function parseBrowse(
  category: Param,
  query: Record<string, Param>,
): BrowseState {
  const cat = first(category);
  const size = first(query.size);
  return {
    category: cat && (CATEGORIES as string[]).includes(cat) ? (cat as Category) : null,
    q: first(query.q) ?? '',
    sort: oneOf(query.sort, BROWSE_SORTS, DEFAULT_BROWSE.sort),
    view: oneOf(query.view, ['grid', 'swipe'] as const, DEFAULT_BROWSE.view),
    minCents: dollarsToCents(query.min),
    maxCents: dollarsToCents(query.max),
    size: size ? size : null,
    pickupToday: first(query.pickup) === 'today',
    archived: first(query.archive) === '1',
  };
}

export function browseHref(s: BrowseState): string {
  const p = new URLSearchParams();
  if (s.q) p.set('q', s.q);
  if (s.minCents !== null) p.set('min', String(s.minCents / 100));
  if (s.maxCents !== null) p.set('max', String(s.maxCents / 100));
  if (s.size) p.set('size', s.size);
  if (s.pickupToday) p.set('pickup', 'today');
  if (s.sort !== DEFAULT_BROWSE.sort) p.set('sort', s.sort);
  if (s.view !== DEFAULT_BROWSE.view) p.set('view', s.view);
  if (s.archived) p.set('archive', '1');
  const qs = p.toString();
  return `/browse${s.category ? `/${s.category}` : ''}${qs ? `?${qs}` : ''}`;
}
