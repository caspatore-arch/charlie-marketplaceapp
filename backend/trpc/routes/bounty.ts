/**
 * Bounties (docs/CONTRACT.md "Bounties"): prices Dibbs will pay for specific items.
 *
 *   bounty.*       — anyone reads the list and open times; a campus-verified
 *                    student claims one and manages their own claims.
 *   bountyStaff.*  — the Dibbs buying team: bounties, staff hours, claims, demand.
 *
 * Money: the price is copied onto the claim when it is booked. The student is
 * paid in person, outside the app; staff record that by hand.
 *
 * Integrity: `claim` locks the bounty row (quantity cap), the seller row (one
 * person, one meetup at a time) and the covering shift rows (one booking per
 * shift slot). Partial unique indexes back the last two. Staff actions carry the
 * `version` they saw. Claims are private to the seller and staff; anyone else
 * gets NOT_FOUND so ids can't be probed.
 */
import { TRPCError } from '@trpc/server';
import { and, asc, desc, eq, gt, gte, ilike, inArray, isNull, lt, lte, or, sql } from 'drizzle-orm';
import { z } from 'zod';

import type { Db } from '../../db/client';
import {
  bounties,
  bountyClaimEvents,
  bountyClaims,
  bountyStatusEnum,
  campuses,
  categoryEnum,
  conditionEnum,
  listings,
  meetupSpots,
  staffShifts,
  users,
  type Bounty,
  type BountyClaim,
  type BountyClaimStatus,
  type MeetupSpot,
} from '../../db/schema';
import { enqueueBountyEmail, showInTimeline } from '../../dibbs/bounty-notify';
import { MAX_SHIFT_MS, QUANTITY_STATUSES, bountyFields, conditionMeets, slugFor } from '../../dibbs/bounty-rules';
import { DIBBS_MEETUP_HORIZON_MS, isDibbsStaff } from '../../dibbs/rules';
import {
  MEETUP_SLOT_MS,
  directionsUrlFor,
  isSlotAligned,
  isUniqueViolation,
  slotConflicts,
  slotStartsFor,
} from '../lib';
import { campusVerifiedProcedure, publicProcedure, router } from '../trpc';
import { staffProcedure } from './dibbsOffer';

/* -------------------------------------------------------------- helpers */

const DAY_MS = 24 * 60 * 60 * 1000;
const STALE_MESSAGE = 'This claim changed since you opened it. Reload to see the latest before acting.';
const SLOT_TAKEN_MESSAGE = 'Someone just took that time. Pick another one.';

function badRequest(message: string): never {
  throw new TRPCError({ code: 'BAD_REQUEST', message });
}
function conflict(message: string): never {
  throw new TRPCError({ code: 'CONFLICT', message });
}
function noBounty(): never {
  throw new TRPCError({ code: 'NOT_FOUND', message: 'We couldn’t find that bounty.' });
}
function noClaim(): never {
  throw new TRPCError({ code: 'NOT_FOUND', message: 'We couldn’t find that claim.' });
}

async function timezoneOf(db: Db, campusId: string): Promise<string> {
  const [campus] = await db.select({ timezone: campuses.timezone }).from(campuses).where(eq(campuses.id, campusId));
  return campus?.timezone ?? 'America/Phoenix';
}

async function loadBounty(db: Db, id: string): Promise<Bounty> {
  const [row] = await db.select().from(bounties).where(eq(bounties.id, id)).limit(1);
  if (!row) noBounty();
  return row;
}

/** How many of each bounty are spoken for (booked or already bought). */
async function takenCounts(db: Db, bountyIds: string[]): Promise<Map<string, number>> {
  if (!bountyIds.length) return new Map();
  const rows = await db
    .select({ bountyId: bountyClaims.bountyId, n: sql<number>`count(*)::int` })
    .from(bountyClaims)
    .where(and(inArray(bountyClaims.bountyId, bountyIds), inArray(bountyClaims.status, [...QUANTITY_STATUSES])))
    .groupBy(bountyClaims.bountyId);
  return new Map(rows.map((r) => [r.bountyId, r.n]));
}

function publicBounty(b: Bounty, taken: number) {
  const remaining = b.quantityWanted == null ? null : Math.max(0, b.quantityWanted - taken);
  return {
    id: b.id,
    campusId: b.campusId,
    slug: b.slug,
    title: b.title,
    category: b.category,
    description: b.description,
    accepts: b.accepts,
    minCondition: b.minCondition,
    priceCents: b.priceCents,
    imageUrl: b.imageUrl,
    isDemo: b.isDemo,
    remaining,
    isFilled: remaining === 0,
    /** False when staff paused or retired it: no new claims. */
    isOpen: b.status === 'active',
  };
}

/**
 * Open 15-minute times from staff hours over the next 7 days: inside a shift, in
 * the future, not already booked. Two staff at one spot show a time once.
 */
async function openSlots(db: Db, campusId: string) {
  const now = new Date();
  const until = new Date(now.getTime() + DIBBS_MEETUP_HORIZON_MS);
  const shifts = await db
    .select({ shift: staffShifts, spot: meetupSpots })
    .from(staffShifts)
    .innerJoin(meetupSpots, eq(meetupSpots.id, staffShifts.spotId))
    .where(
      and(
        eq(staffShifts.campusId, campusId),
        isNull(staffShifts.removedAt),
        gt(staffShifts.endsAt, now),
        lt(staffShifts.startsAt, until),
        eq(meetupSpots.isActive, true),
      ),
    );
  const booked = shifts.length
    ? await db
        .select({ shiftId: bountyClaims.shiftId, at: bountyClaims.meetupStartsAt })
        .from(bountyClaims)
        .where(and(inArray(bountyClaims.shiftId, shifts.map((s) => s.shift.id)), eq(bountyClaims.status, 'booked')))
    : [];
  const taken = new Set(booked.map((b) => `${b.shiftId}|${b.at.getTime()}`));
  const slots = new Map<string, { spotId: string; startsAt: Date }>();
  const spots = new Map<string, MeetupSpot>();
  for (const { shift, spot } of shifts) {
    // Listed even when every time there is taken, so the app can say so.
    spots.set(spot.id, spot);
    for (const startsAt of slotStartsFor([shift], { now, until })) {
      if (taken.has(`${shift.id}|${startsAt.getTime()}`)) continue;
      slots.set(`${spot.id}|${startsAt.getTime()}`, { spotId: spot.id, startsAt });
    }
  }
  return {
    spots: [...spots.values()].sort((a, b) => a.name.localeCompare(b.name)),
    slots: [...slots.values()].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime()),
  };
}

type ClaimViewer = 'seller' | 'staff';

async function claimDetail(db: Db, row: BountyClaim, viewer: ClaimViewer, viewerId: string) {
  const bounty = await loadBounty(db, row.bountyId);
  const [spot] = await db.select().from(meetupSpots).where(eq(meetupSpots.id, row.spotId));
  const events = await db
    .select()
    .from(bountyClaimEvents)
    .where(eq(bountyClaimEvents.claimId, row.id))
    .orderBy(asc(bountyClaimEvents.createdAt));
  const peopleIds = [...new Set([row.sellerId, ...events.map((e) => e.actorId).filter((x): x is string => !!x)])];
  const people = viewer === 'staff' ? await db.select().from(users).where(inArray(users.id, peopleIds)) : [];
  const seller = people.find((p) => p.id === row.sellerId);
  return {
    id: row.id,
    status: row.status,
    version: row.version,
    priceCents: row.priceCents,
    paidCents: row.paidCents,
    condition: row.condition,
    note: row.note,
    meetupStartsAt: row.meetupStartsAt,
    paidRecordedAt: row.paidRecordedAt,
    createdAt: row.createdAt,
    timezone: await timezoneOf(db, row.campusId),
    bounty: {
      id: bounty.id,
      title: bounty.title,
      category: bounty.category,
      accepts: bounty.accepts,
      imageUrl: bounty.imageUrl,
      isDemo: bounty.isDemo,
    },
    spot: spot ?? null,
    directionsUrl: spot ? directionsUrlFor(spot) : null,
    /** True only for the person who booked; staff cancel through bountyStaff.act. */
    canCancel: row.status === 'booked' && row.sellerId === viewerId,
    /** Staff only. */
    seller: seller
      ? { id: seller.id, displayName: seller.displayName, campusEmailVerified: seller.campusEmailVerifiedAt != null }
      : null,
    timeline: events.filter((e) => showInTimeline(e.kind, viewer)).map((e) => ({
      id: e.id,
      kind: e.kind,
      actor: e.actorKind as 'seller' | 'staff' | 'system',
      /** Staff see who acted; sellers only see "Dibbs". */
      actorName: viewer === 'staff' ? (people.find((p) => p.id === e.actorId)?.displayName ?? null) : null,
      message: e.message,
      createdAt: e.createdAt,
    })),
  };
}

export type BountyClaimDetail = Awaited<ReturnType<typeof claimDetail>>;

async function lockClaim(tx: Db, id: string): Promise<BountyClaim> {
  const [row] = await tx.select().from(bountyClaims).where(eq(bountyClaims.id, id)).for('update').limit(1);
  if (!row) noClaim();
  return row;
}

/** Moves a booked claim to a final status and writes the audit row. */
async function finishClaim(
  tx: Db,
  row: BountyClaim,
  to: BountyClaimStatus,
  by: { actorKind: ClaimViewer; actorId: string; kind: string; message?: string | null },
  set: Partial<BountyClaim> = {},
): Promise<BountyClaim> {
  const [next] = await tx
    .update(bountyClaims)
    .set({ ...set, status: to, version: row.version + 1, updatedAt: new Date() })
    .where(and(eq(bountyClaims.id, row.id), eq(bountyClaims.version, row.version)))
    .returning();
  if (!next) conflict(STALE_MESSAGE);
  await tx.insert(bountyClaimEvents).values({
    claimId: row.id,
    actorKind: by.actorKind,
    actorId: by.actorId,
    kind: by.kind,
    fromStatus: row.status,
    toStatus: to,
    message: by.message ?? null,
  });
  return next;
}

/* --------------------------------------------------------------- public */

const claimInput = z.object({
  bountyId: z.uuid(),
  condition: z.enum(conditionEnum.enumValues),
  note: z
    .string()
    .trim()
    .max(300)
    .optional()
    .transform((v) => (v ? v : null)),
  spotId: z.uuid(),
  startsAt: z.coerce.date(),
  /** The price the student saw, so a price edit mid-booking is never accepted by accident. */
  expectedPriceCents: z.number().int(),
});

export const bountyRouter = router({
  /** A campus's active bounties. Filled ones stay listed, marked, at the bottom. */
  list: publicProcedure
    .input(
      z.object({
        campusId: z.uuid(),
        category: z.enum(categoryEnum.enumValues).optional(),
        search: z.string().trim().max(80).optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const like = input.search ? `%${input.search.replace(/[\\%_]/g, '\\$&')}%` : null;
      const rows = await ctx.db
        .select()
        .from(bounties)
        .where(
          and(
            eq(bounties.campusId, input.campusId),
            eq(bounties.status, 'active'),
            input.category ? eq(bounties.category, input.category) : undefined,
            like ? or(ilike(bounties.title, like), ilike(bounties.description, like)) : undefined,
          ),
        )
        .orderBy(desc(bounties.priceCents), asc(bounties.title))
        .limit(500);
      const taken = await takenCounts(ctx.db, rows.map((r) => r.id));
      return rows
        .map((r) => publicBounty(r, taken.get(r.id) ?? 0))
        .sort((a, b) => Number(a.isFilled) - Number(b.isFilled));
    }),

  byId: publicProcedure.input(z.object({ id: z.uuid() })).query(async ({ ctx, input }) => {
    const row = await loadBounty(ctx.db, input.id);
    const taken = await takenCounts(ctx.db, [row.id]);
    return { ...publicBounty(row, taken.get(row.id) ?? 0), timezone: await timezoneOf(ctx.db, row.campusId) };
  }),

  /** Empty when the bounty isn't buying, or no staff hours are posted. */
  slots: publicProcedure.input(z.object({ bountyId: z.uuid() })).query(async ({ ctx, input }) => {
    const row = await loadBounty(ctx.db, input.bountyId);
    const view = publicBounty(row, (await takenCounts(ctx.db, [row.id])).get(row.id) ?? 0);
    const open = view.isOpen && !view.isFilled ? await openSlots(ctx.db, row.campusId) : { spots: [], slots: [] };
    return { ...open, timezone: await timezoneOf(ctx.db, row.campusId) };
  }),

  claim: campusVerifiedProcedure.input(claimInput).mutation(async ({ ctx, input }) => {
    const userId = ctx.user.id;
    const startsAt = input.startsAt;
    let created: BountyClaim;
    try {
      created = await ctx.db.transaction(async (tx) => {
        const [bounty] = await tx.select().from(bounties).where(eq(bounties.id, input.bountyId)).for('update').limit(1);
        if (!bounty) noBounty();
        if (bounty.campusId !== ctx.user.campusId) {
          throw new TRPCError({ code: 'FORBIDDEN', message: 'This bounty is for another campus.' });
        }
        if (bounty.status !== 'active') conflict('Dibbs isn’t buying this right now.');
        const [mine] = await tx
          .select({ id: bountyClaims.id })
          .from(bountyClaims)
          .where(
            and(eq(bountyClaims.bountyId, bounty.id), eq(bountyClaims.sellerId, userId), eq(bountyClaims.status, 'booked')),
          )
          .limit(1);
        if (mine) conflict('You already have a meetup booked for this bounty.');
        if (bounty.priceCents !== input.expectedPriceCents) {
          conflict('The price changed. Check the new price before you book.');
        }
        if (!conditionMeets(input.condition, bounty.minCondition)) {
          badRequest('Dibbs needs this item in better condition than that.');
        }
        const taken = (await takenCounts(tx, [bounty.id])).get(bounty.id) ?? 0;
        if (bounty.quantityWanted != null && taken >= bounty.quantityWanted) {
          conflict('Dibbs has all of these it needs for now.');
        }

        const now = Date.now();
        if (!isSlotAligned(startsAt)) badRequest('Pick a time on the quarter hour (:00, :15, :30 or :45).');
        if (startsAt.getTime() <= now) badRequest('That time has already passed. Pick a later one.');
        if (startsAt.getTime() > now + DIBBS_MEETUP_HORIZON_MS) badRequest('Pick a time within the next 7 days.');
        const [spot] = await tx
          .select({ id: meetupSpots.id })
          .from(meetupSpots)
          .where(
            and(eq(meetupSpots.id, input.spotId), eq(meetupSpots.campusId, bounty.campusId), eq(meetupSpots.isActive, true)),
          )
          .limit(1);
        if (!spot) badRequest('Pick one of the campus meetup spots.');

        // Serialize with this person's other bookings (reservation.book locks the same row).
        await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('update');
        const covering = await tx
          .select({ id: staffShifts.id })
          .from(staffShifts)
          .where(
            and(
              eq(staffShifts.campusId, bounty.campusId),
              eq(staffShifts.spotId, spot.id),
              isNull(staffShifts.removedAt),
              lte(staffShifts.startsAt, startsAt),
              gte(staffShifts.endsAt, new Date(startsAt.getTime() + MEETUP_SLOT_MS)),
            ),
          )
          .orderBy(asc(staffShifts.createdAt), asc(staffShifts.id))
          .for('update');
        if (!covering.length) badRequest('Dibbs staff aren’t there at that time. Pick one of the open times.');
        const booked = await tx
          .select({ shiftId: bountyClaims.shiftId })
          .from(bountyClaims)
          .where(
            and(
              inArray(bountyClaims.shiftId, covering.map((s) => s.id)),
              eq(bountyClaims.meetupStartsAt, startsAt),
              eq(bountyClaims.status, 'booked'),
            ),
          );
        const shift = covering.find((s) => !booked.some((b) => b.shiftId === s.id));
        if (!shift) conflict(SLOT_TAKEN_MESSAGE);
        const busy = await slotConflicts(tx, { sellerId: userId, buyerId: userId, startsAt });
        if (busy.seller) conflict('You already have a meetup at that time. Pick another one.');

        const [claim] = await tx
          .insert(bountyClaims)
          .values({
            bountyId: bounty.id,
            sellerId: userId,
            campusId: bounty.campusId,
            priceCents: bounty.priceCents,
            condition: input.condition,
            note: input.note,
            shiftId: shift.id,
            spotId: spot.id,
            meetupStartsAt: startsAt,
          })
          .returning();
        await tx
          .insert(bountyClaimEvents)
          .values({ claimId: claim!.id, actorKind: 'seller', actorId: userId, kind: 'booked', toStatus: 'booked' });
        await enqueueBountyEmail(tx, claim!.id, 'booked');
        return claim!;
      });
    } catch (err) {
      // The unique indexes are the last line of defence against a double booking.
      if (isUniqueViolation(err)) conflict(SLOT_TAKEN_MESSAGE);
      throw err;
    }
    return claimDetail(ctx.db, created, 'seller', ctx.user.id);
  }),

  myClaims: campusVerifiedProcedure.query(async ({ ctx }) => {
    const rows = await ctx.db
      .select({ claim: bountyClaims, title: bounties.title, spotName: meetupSpots.name, timezone: campuses.timezone })
      .from(bountyClaims)
      .innerJoin(bounties, eq(bounties.id, bountyClaims.bountyId))
      .innerJoin(meetupSpots, eq(meetupSpots.id, bountyClaims.spotId))
      .innerJoin(campuses, eq(campuses.id, bountyClaims.campusId))
      .where(eq(bountyClaims.sellerId, ctx.user.id))
      .orderBy(desc(bountyClaims.createdAt))
      .limit(50);
    return rows.map((r) => ({
      id: r.claim.id,
      bountyId: r.claim.bountyId,
      title: r.title,
      status: r.claim.status,
      priceCents: r.claim.priceCents,
      meetupStartsAt: r.claim.meetupStartsAt,
      spotName: r.spotName,
      timezone: r.timezone,
    }));
  }),

  /** The seller's own claim, or any claim for staff. Everyone else: NOT_FOUND. */
  claimById: campusVerifiedProcedure.input(z.object({ id: z.uuid() })).query(async ({ ctx, input }) => {
    const [row] = await ctx.db.select().from(bountyClaims).where(eq(bountyClaims.id, input.id)).limit(1);
    const staff = isDibbsStaff(ctx.user);
    if (!row || (row.sellerId !== ctx.user.id && !staff)) noClaim();
    return claimDetail(ctx.db, row, staff ? 'staff' : 'seller', ctx.user.id);
  }),

  cancelClaim: campusVerifiedProcedure.input(z.object({ id: z.uuid() })).mutation(async ({ ctx, input }) => {
    const row = await ctx.db.transaction(async (tx) => {
      const cur = await lockClaim(tx, input.id);
      if (cur.sellerId !== ctx.user.id) noClaim();
      if (cur.status !== 'booked') conflict('This claim is already closed.');
      const closed = await finishClaim(tx, cur, 'cancelled_by_seller', { actorKind: 'seller', actorId: ctx.user.id, kind: 'cancelled' });
      await enqueueBountyEmail(tx, closed.id, 'cancelled_by_seller');
      return closed;
    });
    return claimDetail(ctx.db, row, 'seller', ctx.user.id);
  }),
});

/* ---------------------------------------------------------------- staff */

const campusInput = z.object({ campusId: z.uuid().optional() }).optional();

const optionalQuantity = bountyFields.quantityWanted.nullable().optional();
const optionalImage = z
  .string()
  .trim()
  .max(500)
  .regex(/^(\/|https:\/\/)/, 'Use an uploaded image or an https link.')
  .nullable()
  .optional();

const createBountyInput = z.object({
  campusId: z.uuid().optional(),
  title: bountyFields.title,
  category: bountyFields.category,
  description: bountyFields.description,
  accepts: bountyFields.accepts,
  minCondition: bountyFields.minCondition,
  priceCents: bountyFields.priceCents,
  quantityWanted: optionalQuantity,
  imageUrl: optionalImage,
});

const updateBountyInput = z.object({
  id: z.uuid(),
  title: bountyFields.title.optional(),
  category: bountyFields.category.optional(),
  description: bountyFields.description.optional(),
  accepts: bountyFields.accepts.optional(),
  minCondition: bountyFields.minCondition.optional(),
  priceCents: bountyFields.priceCents.optional(),
  quantityWanted: optionalQuantity,
  imageUrl: optionalImage,
});

const reason = z.string().trim().min(1, 'Say why, so the seller knows.').max(500);

const staffAction = z.discriminatedUnion('type', [
  /**
   * Staff took the item and paid the seller, outside the app. `paidCents` is
   * set only when staff lowered the price after inspecting the item; it can't
   * be above the booked price, and a lowered price needs a reason.
   */
  z.object({
    type: z.literal('complete_paid'),
    paidCents: z.number().int().min(1).optional(),
    message: z.string().trim().max(500).optional(),
  }),
  z.object({ type: z.literal('decline_at_inspection'), message: reason }),
  z.object({ type: z.literal('no_show'), message: z.string().trim().max(500).optional() }),
  z.object({ type: z.literal('cancel'), message: reason }),
]);

const staffBountiesRouter = router({
  list: staffProcedure.input(campusInput).query(async ({ ctx, input }) => {
    const rows = await ctx.db
      .select()
      .from(bounties)
      .where(eq(bounties.campusId, input?.campusId ?? ctx.user.campusId))
      .orderBy(asc(bounties.status), asc(bounties.title));
    const taken = await takenCounts(ctx.db, rows.map((r) => r.id));
    return rows.map((r) => ({ ...r, taken: taken.get(r.id) ?? 0 }));
  }),

  create: staffProcedure.input(createBountyInput).mutation(async ({ ctx, input }) => {
    const { campusId: wanted, ...fields } = input;
    const campusId = wanted ?? ctx.user.campusId;
    const used = new Set(
      (await ctx.db.select({ slug: bounties.slug }).from(bounties).where(eq(bounties.campusId, campusId))).map((b) => b.slug),
    );
    const base = slugFor(fields.title);
    let slug = base;
    for (let n = 2; used.has(slug); n++) slug = `${base}-${n}`;
    try {
      const [row] = await ctx.db
        .insert(bounties)
        .values({ ...fields, campusId, slug, createdById: ctx.user.id })
        .returning();
      return row!;
    } catch (err) {
      if (isUniqueViolation(err)) conflict('Someone just added a bounty with that name. Try again.');
      throw err;
    }
  }),

  /** A price change applies to new claims only; booked claims keep theirs. */
  update: staffProcedure.input(updateBountyInput).mutation(async ({ ctx, input }) => {
    const { id, ...fields } = input;
    const [row] = await ctx.db
      .update(bounties)
      .set({ ...fields, updatedAt: new Date() })
      .where(eq(bounties.id, id))
      .returning();
    if (!row) noBounty();
    return row;
  }),

  setStatus: staffProcedure
    .input(z.object({ id: z.uuid(), status: z.enum(bountyStatusEnum.enumValues) }))
    .mutation(async ({ ctx, input }) => {
      const [row] = await ctx.db
        .update(bounties)
        .set({ status: input.status, updatedAt: new Date() })
        .where(eq(bounties.id, input.id))
        .returning();
      if (!row) noBounty();
      return row;
    }),
});

const staffShiftsRouter = router({
  /** Hours that haven't ended yet, soonest first. */
  list: staffProcedure.input(campusInput).query(async ({ ctx, input }) => {
    const campusId = input?.campusId ?? ctx.user.campusId;
    const rows = await ctx.db
      .select({ shift: staffShifts, spotName: meetupSpots.name, staffName: users.displayName })
      .from(staffShifts)
      .innerJoin(meetupSpots, eq(meetupSpots.id, staffShifts.spotId))
      .innerJoin(users, eq(users.id, staffShifts.staffId))
      .where(and(eq(staffShifts.campusId, campusId), isNull(staffShifts.removedAt), gt(staffShifts.endsAt, new Date())))
      .orderBy(asc(staffShifts.startsAt));
    const booked = rows.length
      ? await ctx.db
          .select({ shiftId: bountyClaims.shiftId, n: sql<number>`count(*)::int` })
          .from(bountyClaims)
          .where(and(inArray(bountyClaims.shiftId, rows.map((r) => r.shift.id)), eq(bountyClaims.status, 'booked')))
          .groupBy(bountyClaims.shiftId)
      : [];
    const timezone = await timezoneOf(ctx.db, campusId);
    return rows.map((r) => ({
      id: r.shift.id,
      spotId: r.shift.spotId,
      spotName: r.spotName,
      staffName: r.staffName,
      startsAt: r.shift.startsAt,
      endsAt: r.shift.endsAt,
      bookedCount: booked.find((b) => b.shiftId === r.shift.id)?.n ?? 0,
      timezone,
    }));
  }),

  /** The signed-in staff member says where they'll be. */
  create: staffProcedure
    .input(z.object({ campusId: z.uuid().optional(), spotId: z.uuid(), startsAt: z.coerce.date(), endsAt: z.coerce.date() }))
    .mutation(async ({ ctx, input }) => {
      const campusId = input.campusId ?? ctx.user.campusId;
      const { startsAt, endsAt } = input;
      if (!isSlotAligned(startsAt) || !isSlotAligned(endsAt)) {
        badRequest('Start and end on the quarter hour (:00, :15, :30 or :45).');
      }
      if (endsAt.getTime() <= startsAt.getTime()) badRequest('The end time must be after the start time.');
      if (endsAt.getTime() <= Date.now()) badRequest('Those hours are already over.');
      if (endsAt.getTime() - startsAt.getTime() > MAX_SHIFT_MS) badRequest('One block of hours can be up to 12 hours.');
      return ctx.db.transaction(async (tx) => {
        const [spot] = await tx
          .select({ id: meetupSpots.id })
          .from(meetupSpots)
          .where(and(eq(meetupSpots.id, input.spotId), eq(meetupSpots.campusId, campusId), eq(meetupSpots.isActive, true)))
          .limit(1);
        if (!spot) badRequest('Pick one of the campus meetup spots.');
        await tx.select({ id: users.id }).from(users).where(eq(users.id, ctx.user.id)).for('update');
        const [overlap] = await tx
          .select({ id: staffShifts.id })
          .from(staffShifts)
          .where(
            and(
              eq(staffShifts.staffId, ctx.user.id),
              isNull(staffShifts.removedAt),
              lt(staffShifts.startsAt, endsAt),
              gt(staffShifts.endsAt, startsAt),
            ),
          )
          .limit(1);
        if (overlap) conflict('You already have hours posted during that time.');
        const [row] = await tx
          .insert(staffShifts)
          .values({ campusId, staffId: ctx.user.id, spotId: spot.id, startsAt, endsAt })
          .returning();
        return row!;
      });
    }),

  /** Refused while anyone is booked in these hours. */
  remove: staffProcedure.input(z.object({ id: z.uuid() })).mutation(async ({ ctx, input }) => {
    await ctx.db.transaction(async (tx) => {
      const [row] = await tx.select().from(staffShifts).where(eq(staffShifts.id, input.id)).for('update').limit(1);
      if (!row || row.removedAt) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Those hours are already gone.' });
      }
      const [booked] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(bountyClaims)
        .where(and(eq(bountyClaims.shiftId, row.id), eq(bountyClaims.status, 'booked')));
      if ((booked?.n ?? 0) > 0) {
        conflict('Students are booked during these hours. Cancel or finish those meetups first.');
      }
      await tx.update(staffShifts).set({ removedAt: new Date() }).where(eq(staffShifts.id, row.id));
    });
    return { ok: true as const };
  }),
});

export const bountyStaffRouter = router({
  bounties: staffBountiesRouter,
  shifts: staffShiftsRouter,

  /** `upcoming` is every booked claim, soonest first; `closed` is the history. */
  claims: staffProcedure
    .input(z.object({ filter: z.enum(['upcoming', 'closed']).default('upcoming'), campusId: z.uuid().optional() }))
    .query(async ({ ctx, input }) => {
      const upcoming = input.filter === 'upcoming';
      const rows = await ctx.db
        .select({
          claim: bountyClaims,
          title: bounties.title,
          spotName: meetupSpots.name,
          sellerName: users.displayName,
          timezone: campuses.timezone,
        })
        .from(bountyClaims)
        .innerJoin(bounties, eq(bounties.id, bountyClaims.bountyId))
        .innerJoin(meetupSpots, eq(meetupSpots.id, bountyClaims.spotId))
        .innerJoin(users, eq(users.id, bountyClaims.sellerId))
        .innerJoin(campuses, eq(campuses.id, bountyClaims.campusId))
        .where(
          and(
            eq(bountyClaims.campusId, input.campusId ?? ctx.user.campusId),
            upcoming ? eq(bountyClaims.status, 'booked') : sql`${bountyClaims.status} <> 'booked'`,
          ),
        )
        .orderBy(upcoming ? asc(bountyClaims.meetupStartsAt) : desc(bountyClaims.updatedAt))
        .limit(100);
      return rows.map((r) => ({
        id: r.claim.id,
        status: r.claim.status,
        version: r.claim.version,
        title: r.title,
        sellerName: r.sellerName,
        spotName: r.spotName,
        priceCents: r.claim.priceCents,
        paidCents: r.claim.paidCents,
        condition: r.claim.condition,
        note: r.claim.note,
        meetupStartsAt: r.claim.meetupStartsAt,
        paidRecordedAt: r.claim.paidRecordedAt,
        timezone: r.timezone,
      }));
    }),

  /** Every staff change to a claim, with the version the staff member saw. */
  act: staffProcedure
    .input(z.object({ claimId: z.uuid(), expectedVersion: z.number().int(), action: staffAction }))
    .mutation(async ({ ctx, input }) => {
      const { action } = input;
      const staffId = ctx.user.id;
      const row = await ctx.db.transaction(async (tx) => {
        const cur = await lockClaim(tx, input.claimId);
        if (cur.version !== input.expectedVersion) conflict(STALE_MESSAGE);
        if (cur.status !== 'booked') conflict('This claim is already closed.');
        const by = (kind: string, message?: string | null) => ({ actorKind: 'staff' as const, actorId: staffId, kind, message });
        switch (action.type) {
          case 'complete_paid': {
            const paidCents = action.paidCents ?? cur.priceCents;
            if (paidCents > cur.priceCents) {
              badRequest('You can lower the price, but not pay more than the bounty.');
            }
            const lowered = paidCents < cur.priceCents;
            if (lowered && !action.message) {
              badRequest('Say why the price was lowered.');
            }
            return finishClaim(tx, cur, 'completed', by(lowered ? 'completed_lowered_and_paid' : 'completed_and_paid', action.message || null), {
              paidRecordedAt: new Date(),
              paidRecordedBy: staffId,
              paidCents,
            });
          }
          case 'decline_at_inspection':
            return finishClaim(tx, cur, 'declined_at_inspection', by('declined_at_inspection', action.message));
          case 'no_show':
            return finishClaim(tx, cur, 'no_show', by('no_show', action.message || null));
          case 'cancel':
            return finishClaim(tx, cur, 'cancelled_by_staff', by('cancelled', action.message));
        }
      });
      return claimDetail(ctx.db, row, 'staff', ctx.user.id);
    }),

  /**
   * What students want to sell: claims and completed buys per bounty and per
   * category over 7 and 30 days, next to marketplace sales per category.
   */
  demand: staffProcedure.input(campusInput).query(async ({ ctx, input }) => {
    const campusId = input?.campusId ?? ctx.user.campusId;
    const since7 = Date.now() - 7 * DAY_MS;
    const since30 = new Date(Date.now() - 30 * DAY_MS);
    const all = await ctx.db.select().from(bounties).where(eq(bounties.campusId, campusId));
    const claims = await ctx.db
      .select({
        bountyId: bountyClaims.bountyId,
        status: bountyClaims.status,
        createdAt: bountyClaims.createdAt,
        paidAt: bountyClaims.paidRecordedAt,
      })
      .from(bountyClaims)
      .where(
        and(
          eq(bountyClaims.campusId, campusId),
          or(gte(bountyClaims.createdAt, since30), gte(bountyClaims.paidRecordedAt, since30)),
        ),
      );
    const sold = await ctx.db
      .select({ category: listings.category, soldAt: listings.soldAt })
      .from(listings)
      .where(and(eq(listings.campusId, campusId), eq(listings.status, 'sold'), gte(listings.soldAt, since30)));

    const within = (at: Date | null, since: number) => !!at && at.getTime() >= since;
    const tally = (rows: typeof claims) => ({
      claims7: rows.filter((c) => within(c.createdAt, since7)).length,
      claims30: rows.filter((c) => within(c.createdAt, since30.getTime())).length,
      completed7: rows.filter((c) => c.status === 'completed' && within(c.paidAt, since7)).length,
      completed30: rows.filter((c) => c.status === 'completed' && within(c.paidAt, since30.getTime())).length,
    });
    return {
      bounties: all
        .map((b) => ({
          bountyId: b.id,
          title: b.title,
          category: b.category,
          ...tally(claims.filter((c) => c.bountyId === b.id)),
        }))
        .sort((a, b) => b.claims30 - a.claims30 || a.title.localeCompare(b.title)),
      categories: categoryEnum.enumValues.map((category) => {
        const ids = new Set(all.filter((b) => b.category === category).map((b) => b.id));
        const sales = sold.filter((s) => s.category === category);
        return {
          category,
          ...tally(claims.filter((c) => ids.has(c.bountyId))),
          listingsSold7: sales.filter((s) => within(s.soldAt, since7)).length,
          listingsSold30: sales.length,
        };
      }),
    };
  }),
});
