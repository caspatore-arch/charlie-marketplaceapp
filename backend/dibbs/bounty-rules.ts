/**
 * Shared rules for bounties (docs/CONTRACT.md "Bounties"): the field limits the
 * staff screens and the catalog import both obey, and the condition ordering.
 */
import { z } from 'zod';

import { categoryEnum, conditionEnum } from '../db/schema';
import { DIBBS_MAX_CENTS } from './rules';

/** One block of staff hours can't be longer than this (guards a mistyped date). */
export const MAX_SHIFT_MS = 12 * 60 * 60 * 1000;
/** Claim statuses that use up a bounty's "we want N" quantity. */
export const QUANTITY_STATUSES = ['booked', 'completed'] as const;

export const bountyFields = {
  title: z.string().trim().min(2, 'Add the item’s name.').max(80),
  category: z.enum(categoryEnum.enumValues),
  description: z.string().trim().min(1, 'Describe the item.').max(600),
  accepts: z.string().trim().min(1, 'Say what you accept.').max(600),
  minCondition: z.enum(conditionEnum.enumValues),
  priceCents: z.number().int().min(1, 'Set a price above $0.').max(DIBBS_MAX_CENTS),
  quantityWanted: z.number().int().min(1).max(10_000),
};

type Condition = (typeof conditionEnum.enumValues)[number];

/** The enum is ordered best first, so "at least `min`" means an index no later than its. */
export function conditionMeets(condition: Condition, min: Condition): boolean {
  return conditionEnum.enumValues.indexOf(condition) <= conditionEnum.enumValues.indexOf(min);
}

export function slugFor(title: string): string {
  const slug = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
    .replace(/-+$/, '');
  return slug || 'bounty';
}
