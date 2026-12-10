/**
 * Where a visit came from, as one of a fixed list of labels. Pure functions
 * only (no react-native, no window access) so they can be tested in Node.
 * The list mirrors VISIT_SOURCES in backend/admin/visits.ts; the server maps
 * anything outside it to `other`. A raw referrer or query value never leaves
 * the device, only the label.
 */
export const VISIT_SOURCES = [
  'instagram',
  'tiktok',
  'facebook',
  'x',
  'snapchat',
  'linkedin',
  'youtube',
  'reddit',
  'google',
  'email',
  'direct',
  'other',
] as const;
export type VisitSource = (typeof VISIT_SOURCES)[number];

const ALIASES: Record<string, VisitSource> = {
  ig: 'instagram',
  insta: 'instagram',
  tt: 'tiktok',
  fb: 'facebook',
  twitter: 'x',
  snap: 'snapchat',
  yt: 'youtube',
  newsletter: 'email',
};

/** A `?src=` / `utm_source` value to a list label; null when empty. */
export function normaliseSource(raw: string | null | undefined): VisitSource | null {
  const v = (raw ?? '').trim().toLowerCase();
  if (!v) return null;
  const aliased = ALIASES[v] ?? v;
  return (VISIT_SOURCES as readonly string[]).includes(aliased) ? (aliased as VisitSource) : 'other';
}

const HOSTS: [VisitSource, string[]][] = [
  ['instagram', ['instagram.com']],
  ['tiktok', ['tiktok.com']],
  ['facebook', ['facebook.com', 'fb.com']],
  ['x', ['t.co', 'x.com', 'twitter.com']],
  ['snapchat', ['snapchat.com']],
  ['linkedin', ['linkedin.com', 'lnkd.in']],
  ['youtube', ['youtube.com', 'youtu.be']],
  ['reddit', ['reddit.com']],
];

const stripWww = (h: string) => h.replace(/^www\./, '');

/** A referrer URL to a list label. `ownHost` is the site's own host. */
export function sourceFromReferrer(referrer: string | null | undefined, ownHost?: string): VisitSource {
  if (!referrer) return 'direct';
  let host: string;
  try {
    host = stripWww(new URL(referrer).hostname.toLowerCase());
  } catch {
    return 'direct';
  }
  if (!host) return 'direct';
  if (ownHost && host === stripWww(ownHost.toLowerCase())) return 'direct';
  for (const [source, domains] of HOSTS) {
    if (domains.some((d) => host === d || host.endsWith(`.${d}`))) return source;
  }
  if (/(^|\.)google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(host)) return 'google';
  return 'other';
}

/** Order: ?src=, then utm_source, then the referrer. */
export function detectSource(input: { search?: string; referrer?: string; ownHost?: string }): VisitSource {
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(input.search ?? '');
  } catch {
    params = new URLSearchParams();
  }
  return (
    normaliseSource(params.get('src')) ??
    normaliseSource(params.get('utm_source')) ??
    sourceFromReferrer(input.referrer, input.ownHost)
  );
}
