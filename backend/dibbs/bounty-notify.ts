/**
 * Team emails for bounty meetups: one when a student books, one when they
 * cancel. Each goes to DIBBS_OFFERS_EMAIL and to the staff member whose hours
 * were booked (once, if that is the same address).
 *
 * Same promises as the offer emails (./notify.ts), without a table of their
 * own. The queue is `bounty_claim_events` rows of kind `email_pending`, written
 * in the same transaction as the booking or cancellation: `to_status` says
 * which one to report and `message` holds delivery state as JSON. A finished
 * row is renamed email_sent, email_skipped, email_failed (five tries) or
 * email_no_recipient. The last two carry a plain sentence that staff see on the
 * booking; sellers never see any of these rows.
 *
 * A row is leased for five minutes before sending, so a second server leaves it
 * alone and a crash only delays it. The provider's idempotency key stops a
 * resend after a crash from arriving twice.
 */
import { asc, eq } from 'drizzle-orm';

import type { Db } from '../db/client';
import { bounties, bountyClaimEvents, bountyClaims, campuses, meetupSpots, staffShifts, users } from '../db/schema';
import { emailProvider, type EmailMessage } from '../email/provider';
import { env } from '../env';
import { CONDITION_LABEL } from './notify';
import { moneyLabel } from './rules';
import { unrefTimer } from '../unref';

type About = 'booked' | 'cancelled_by_seller';
type Role = 'inbox' | 'shift';
interface Delivery {
  tries: number;
  sent: Role[];
  retryAt?: string;
}

const PENDING = 'email_pending';
const LEASE_MS = 5 * 60_000;
const MAX_TRIES = 5;
const NO_RECIPIENT =
  'No email went to the team: DIBBS_OFFERS_EMAIL is not set and the staff member on these hours has no email address.';
const GAVE_UP = 'The email to the team could not be delivered after 5 tries.';

/** Call inside the transaction that booked or cancelled. */
export async function enqueueBountyEmail(tx: Db, claimId: string, about: About): Promise<void> {
  await tx.insert(bountyClaimEvents).values({ claimId, actorKind: 'system', kind: PENDING, toStatus: about });
}

/** Staff see the email problems on a booking; sellers see none of the email rows. */
export function showInTimeline(kind: string, viewer: 'seller' | 'staff'): boolean {
  if (!kind.startsWith('email_')) return true;
  return viewer === 'staff' && (kind === 'email_failed' || kind === 'email_no_recipient');
}

function readDelivery(message: string | null): Delivery {
  return { tries: 0, sent: [], ...(message ? (JSON.parse(message) as Partial<Delivery>) : {}) };
}

async function loadClaim(db: Db, claimId: string) {
  const [row] = await db
    .select({
      claim: bountyClaims,
      title: bounties.title,
      isDemo: bounties.isDemo,
      spot: meetupSpots,
      timezone: campuses.timezone,
      sellerName: users.displayName,
      staffId: staffShifts.staffId,
    })
    .from(bountyClaims)
    .innerJoin(bounties, eq(bounties.id, bountyClaims.bountyId))
    .innerJoin(meetupSpots, eq(meetupSpots.id, bountyClaims.spotId))
    .innerJoin(campuses, eq(campuses.id, bountyClaims.campusId))
    .innerJoin(users, eq(users.id, bountyClaims.sellerId))
    .innerJoin(staffShifts, eq(staffShifts.id, bountyClaims.shiftId))
    .where(eq(bountyClaims.id, claimId));
  return row;
}

async function recipientsFor(db: Db, staffId: string): Promise<{ role: Role; to: string }[]> {
  const [staff] = await db.select({ email: users.email, deletedAt: users.deletedAt }).from(users).where(eq(users.id, staffId));
  const inbox = env.dibbsOffersEmail;
  const onShift = staff && !staff.deletedAt ? staff.email : null;
  const list: { role: Role; to: string }[] = [];
  if (inbox) list.push({ role: 'inbox', to: inbox });
  if (onShift && onShift.toLowerCase() !== inbox?.toLowerCase()) list.push({ role: 'shift', to: onShift });
  return list;
}

function compose(info: NonNullable<Awaited<ReturnType<typeof loadClaim>>>, about: About): Omit<EmailMessage, 'to'> {
  const { claim, spot, sellerName, title } = info;
  const cancelled = about === 'cancelled_by_seller';
  const when = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
    timeZone: info.timezone,
  }).format(claim.meetupStartsAt);
  const text = [
    cancelled ? `${sellerName} cancelled their meetup.` : `${sellerName} booked a meetup to sell Dibbs an item.`,
    '',
    `Item: ${title}`,
    `Price: ${moneyLabel(claim.priceCents)}`,
    `Seller: ${sellerName}`,
    `Condition (seller's description): ${CONDITION_LABEL[claim.condition] ?? claim.condition}`,
    ...(claim.note ? [`Seller's note: ${claim.note}`] : []),
    `When: ${when}`,
    `Where: ${spot.name}`,
    ...(spot.description ? [`Directions: ${spot.description}`] : []),
    '',
    `Open it: ${env.webBaseUrl}/staff/bounties?claim=${claim.id}`,
    'You need to be signed in with a Dibbs staff account.',
    ...(info.isDemo ? ['', 'This is a demo bounty, not a real sale.'] : []),
  ].join('\n');
  return { subject: `Bounty meetup ${cancelled ? 'cancelled' : 'booked'}: ${title.slice(0, 60)}`, text };
}

async function deliver(db: Db, row: typeof bountyClaimEvents.$inferSelect, now: Date): Promise<void> {
  const finish = (kind: string, message: string | null) =>
    db.update(bountyClaimEvents).set({ kind, message }).where(eq(bountyClaimEvents.id, row.id));
  let state: Delivery = { tries: 0, sent: [] };
  try {
    state = readDelivery(row.message);
    const info = await loadClaim(db, row.claimId);
    // A booking cancelled before we got to it: the cancellation email says it all.
    if (!info || (row.toStatus === 'booked' && info.claim.status !== 'booked')) {
      await finish('email_skipped', null);
      return;
    }
    const recipients = await recipientsFor(db, info.staffId);
    if (!recipients.length) {
      console.warn('[bounty] nobody to email about a booking; set DIBBS_OFFERS_EMAIL', row.claimId);
      await finish('email_no_recipient', NO_RECIPIENT);
      return;
    }
    const email = compose(info, row.toStatus as About);
    let failed = false;
    for (const { role, to } of recipients) {
      if (state.sent.includes(role)) continue;
      try {
        await emailProvider().send({ ...email, to, idempotencyKey: `${row.id}:${role}` });
        state.sent.push(role);
      } catch {
        failed = true;
      }
    }
    if (failed) throw new Error('send failed');
    await finish('email_sent', null);
  } catch {
    // No addresses or provider details in logs.
    console.error('[bounty] email delivery failed', row.id);
    const tries = state.tries + 1;
    if (tries >= MAX_TRIES) {
      await finish('email_failed', GAVE_UP);
      return;
    }
    const retryAt = new Date(now.getTime() + 2 ** (tries - 1) * 60_000).toISOString();
    await finish(PENDING, JSON.stringify({ tries, sent: state.sent, retryAt } satisfies Delivery));
  }
}

export async function dispatchBountyEmails(db: Db, now = new Date()): Promise<void> {
  const due = await db.transaction(async (tx) => {
    const pending = await tx
      .select()
      .from(bountyClaimEvents)
      .where(eq(bountyClaimEvents.kind, PENDING))
      .orderBy(asc(bountyClaimEvents.createdAt))
      .for('update', { skipLocked: true });
    const ready = pending
      .filter((row) => {
        const { retryAt } = readDelivery(row.message);
        return !retryAt || Date.parse(retryAt) <= now.getTime();
      })
      .slice(0, 20);
    for (const row of ready) {
      const retryAt = new Date(now.getTime() + LEASE_MS).toISOString();
      await tx
        .update(bountyClaimEvents)
        .set({ message: JSON.stringify({ ...readDelivery(row.message), retryAt }) })
        .where(eq(bountyClaimEvents.id, row.id));
    }
    return ready;
  });
  for (const row of due) await deliver(db, row, now);
}

export function startBountyEmailDispatcher(db: Db): void {
  if (env.nodeEnv === 'test') return;
  const timer = setInterval(() => {
    void dispatchBountyEmails(db).catch(() => console.error('[bounty] email dispatcher failed'));
  }, 30_000);
  unrefTimer(timer);
}
