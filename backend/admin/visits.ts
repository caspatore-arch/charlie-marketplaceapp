/**
 * Site visit counter for the founder dashboard. The app sends one
 * POST /api/visit when it opens (once per browser tab on the web, once per
 * launch on a phone). We only bump a per-day, per-platform, per-source
 * counter: no IP, account or device id is stored, and the source is one label
 * from a fixed list, never a raw referrer. New accounts get a second counter
 * (POST /api/visit/signup) keyed by day and source, tied to no user.
 */
import { gte, sql, sum } from 'drizzle-orm';

import { db } from '../db/client';
import { signupSources, siteVisits } from '../db/schema';

const TZ = 'America/Phoenix';
const PLATFORMS = ['web', 'ios', 'android'] as const;
export type VisitPlatform = (typeof PLATFORMS)[number];

/** Fixed source list. Mirrored on the client in lib/visitSource.ts. */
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
export type VisitSourceName = (typeof VISIT_SOURCES)[number];

const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const dayOf = (msAgo = 0) => dayFmt.format(new Date(Date.now() - msAgo));

export function parsePlatform(v: string | undefined): VisitPlatform | null {
  return (PLATFORMS as readonly string[]).includes(v ?? '') ? (v as VisitPlatform) : null;
}

const ALIASES: Record<string, VisitSourceName> = {
  ig: 'instagram',
  insta: 'instagram',
  tt: 'tiktok',
  fb: 'facebook',
  twitter: 'x',
  snap: 'snapchat',
  yt: 'youtube',
  newsletter: 'email',
};

/** Missing -> direct (old clients); not in the list -> other. Never stores the raw value. */
export function normaliseVisitSource(v: string | undefined | null): VisitSourceName {
  const s = (v ?? '').trim().toLowerCase();
  if (!s) return 'direct';
  const aliased = ALIASES[s] ?? s;
  return (VISIT_SOURCES as readonly string[]).includes(aliased) ? (aliased as VisitSourceName) : 'other';
}

const zeroBySource = (): Record<VisitSourceName, number> =>
  Object.fromEntries(VISIT_SOURCES.map((s) => [s, 0])) as Record<VisitSourceName, number>;

export async function recordVisit(platform: VisitPlatform, source: VisitSourceName = 'direct'): Promise<void> {
  await db
    .insert(siteVisits)
    .values({ day: dayOf(), platform, source, visits: 1 })
    .onConflictDoUpdate({
      target: [siteVisits.day, siteVisits.platform, siteVisits.source],
      set: { visits: sql`${siteVisits.visits} + 1` },
    });
}

export async function recordSignup(source: VisitSourceName = 'direct'): Promise<void> {
  await db
    .insert(signupSources)
    .values({ day: dayOf(), source, signups: 1 })
    .onConflictDoUpdate({
      target: [signupSources.day, signupSources.source],
      set: { signups: sql`${signupSources.signups} + 1` },
    });
}

/** Totals plus a gap-filled daily series for the last `days` days. */
export async function getVisitStats(days = 30) {
  const since = (n: number) => dayOf(n * 86_400_000);
  const [rows, [all]] = await Promise.all([
    db
      .select({
        day: siteVisits.day,
        platform: siteVisits.platform,
        source: siteVisits.source,
        visits: siteVisits.visits,
      })
      .from(siteVisits)
      .where(gte(siteVisits.day, since(days - 1))),
    db.select({ n: sum(siteVisits.visits) }).from(siteVisits),
  ]);

  const byDay = new Map<string, number>();
  const byPlatform: Record<VisitPlatform, number> = { web: 0, ios: 0, android: 0 };
  const bySource = zeroBySource();
  for (const r of rows) {
    byDay.set(r.day, (byDay.get(r.day) ?? 0) + r.visits);
    if (r.platform in byPlatform) byPlatform[r.platform as VisitPlatform] += r.visits;
    bySource[normaliseVisitSource(r.source)] += r.visits;
  }
  const series: { day: string; count: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = since(i);
    series.push({ day, count: byDay.get(day) ?? 0 });
  }
  const lastN = (n: number) => series.slice(-n).reduce((t, d) => t + d.count, 0);

  return {
    total: Number(all?.n ?? 0),
    today: lastN(1),
    last7Days: lastN(7),
    last30Days: lastN(days),
    last30ByPlatform: byPlatform,
    last30BySource: bySource,
    daily: series,
  };
}

/** New-account totals per source for the last `days` days (zeros included). */
export async function getSignupSourceStats(days = 30): Promise<Record<VisitSourceName, number>> {
  const rows = await db
    .select({ source: signupSources.source, signups: signupSources.signups })
    .from(signupSources)
    .where(gte(signupSources.day, dayOf((days - 1) * 86_400_000)));
  const out = zeroBySource();
  for (const r of rows) out[normaliseVisitSource(r.source)] += r.signups;
  return out;
}
