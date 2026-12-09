/**
 * The bounty catalog: `bounty-catalog.json` is the list of bounties as data, and
 * `npm run bounties:import` loads it. Adding items is editing that file.
 *
 * The import upserts by (campus, slug). It never deletes a bounty, never changes
 * a bounty's status (staff may have paused it) and never touches claims, which
 * keep the price they were booked at.
 */
import fs from 'node:fs';
import path from 'node:path';

import { eq } from 'drizzle-orm';
import { z } from 'zod';

import type { Db } from '../db/client';
import { bounties } from '../db/schema';
import { bountyFields } from './bounty-rules';

export const BOUNTY_CATALOG_PATH = 'backend/dibbs/bounty-catalog.json';

const catalogRow = z.strictObject({
  slug: z.string().max(60).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'slug must be lowercase words joined by hyphens'),
  title: bountyFields.title,
  category: bountyFields.category,
  description: bountyFields.description,
  accepts: bountyFields.accepts,
  minCondition: bountyFields.minCondition,
  priceCents: bountyFields.priceCents,
  quantityWanted: bountyFields.quantityWanted.optional(),
  /** Sample data. Demo bounties are labeled in the app. */
  isDemo: z.boolean().optional(),
});

export type CatalogRow = z.infer<typeof catalogRow>;

/** Validates every row before anything is written, naming the first bad one. */
function parseCatalog(raw: unknown): CatalogRow[] {
  if (!Array.isArray(raw)) throw new Error('The bounty catalog must be a JSON array.');
  const seen = new Set<string>();
  return raw.map((item, i) => {
    const parsed = catalogRow.safeParse(item);
    const name = (item as { slug?: unknown } | null)?.slug ?? `#${i + 1}`;
    if (!parsed.success) {
      const issue = parsed.error.issues[0]!;
      throw new Error(`Bounty catalog row "${String(name)}": ${issue.path.join('.') || 'row'}: ${issue.message}`);
    }
    if (seen.has(parsed.data.slug)) throw new Error(`Bounty catalog row "${parsed.data.slug}" appears twice.`);
    seen.add(parsed.data.slug);
    return parsed.data;
  });
}

export function readBountyCatalog(file: string = BOUNTY_CATALOG_PATH): CatalogRow[] {
  return parseCatalog(JSON.parse(fs.readFileSync(path.resolve(file), 'utf8')));
}

export async function importBountyCatalog(
  db: Db,
  campusId: string,
  rows: CatalogRow[],
): Promise<{ added: number; updated: number }> {
  const checked = parseCatalog(rows);
  return db.transaction(async (tx) => {
    const existing = new Set(
      (await tx.select({ slug: bounties.slug }).from(bounties).where(eq(bounties.campusId, campusId))).map((b) => b.slug),
    );
    for (const row of checked) {
      const data = {
        title: row.title,
        category: row.category,
        description: row.description,
        accepts: row.accepts,
        minCondition: row.minCondition,
        priceCents: row.priceCents,
        quantityWanted: row.quantityWanted ?? null,
        isDemo: row.isDemo ?? false,
      };
      await tx
        .insert(bounties)
        .values({ ...data, campusId, slug: row.slug })
        .onConflictDoUpdate({ target: [bounties.campusId, bounties.slug], set: { ...data, updatedAt: new Date() } });
    }
    const updated = checked.filter((r) => existing.has(r.slug)).length;
    return { added: checked.length - updated, updated };
  });
}
