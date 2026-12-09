/**
 * Bounties (prices Dibbs will pay for specific items), checked against a
 * throwaway PGlite.
 *
 *   npm run test:bounties
 *
 * Covers: the public list and open times, who may claim, the slot rules, the
 * database-level double-booking guards, price snapshots, quantity caps, claim
 * privacy, staff permissions and actions, staff hours, the demand report, the
 * catalog import, and the two places a bounty meetup touches the rest of the
 * app (busy times and account closure).
 * Modules load with `await import(...)` after the env block (see archive-check).
 */
import fs from 'node:fs';
import path from 'node:path';

process.env.PGLITE_DIR = 'backend/data/bounties-check-pg';
process.env.DATABASE_URL = ''; // never touch a hosted database
process.env.NODE_ENV = 'test';
delete process.env.EMAIL_MODE;
delete process.env.S3_BUCKET;
fs.rmSync(path.resolve(process.env.PGLITE_DIR), { recursive: true, force: true });

const CAMPUS_ID = '00000000-0000-4000-8000-0000000000aa';
const OTHER_CAMPUS_ID = '00000000-0000-4000-8000-0000000000ab';
const SPOT_A = '00000000-0000-4000-8000-0000000000b1';
const SPOT_B = '00000000-0000-4000-8000-0000000000b2';
const SPOT_INACTIVE = '00000000-0000-4000-8000-0000000000b3';
const SPOT_ELSEWHERE = '00000000-0000-4000-8000-0000000000b4';
const S1 = '00000000-0000-4000-8000-0000000000d1';
const S2 = '00000000-0000-4000-8000-0000000000d2';
const S3 = '00000000-0000-4000-8000-0000000000d3';
const S4 = '00000000-0000-4000-8000-0000000000d4';
const AWAY = '00000000-0000-4000-8000-0000000000d5'; // verified, other campus
const CLOSER = '00000000-0000-4000-8000-0000000000d6'; // closes their account
const STAFF_A = '00000000-0000-4000-8000-0000000000e1';
const STAFF_B = '00000000-0000-4000-8000-0000000000e2';
const NOPOST = '00000000-0000-4000-8000-0000000000f1'; // no email: not verified
process.env.DIBBS_STAFF_USER_IDS = `${STAFF_A},${STAFF_B}`;

let passes = 0;
let failures = 0;
function check(label: string, condition: boolean, detail = ''): void {
  if (condition) passes += 1;
  else failures += 1;
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`);
}
async function rejects(label: string, fn: () => Promise<unknown>, code: string) {
  try {
    await fn();
    check(label, false, 'did not throw');
  } catch (e) {
    const got = (e as { code?: string }).code;
    check(label, got === code, `got ${got}${got === code ? '' : ` (${(e as Error).message?.slice(0, 160)})`}`);
  }
}

async function main() {
  const { and, eq } = await import('drizzle-orm');
  const { db, pglite } = await import('../backend/db/client');
  const { runMigrations } = await import('../backend/db/migrate');
  const schema = await import('../backend/db/schema');
  const { bounties, bountyClaimEvents, bountyClaims, campuses, listings, meetupSpots, staffShifts, users } = schema;
  const { appRouter } = await import('../backend/trpc/app-router');
  const { isUniqueViolation, slotConflicts } = await import('../backend/trpc/lib');
  const { importBountyCatalog, readBountyCatalog } = await import('../backend/dibbs/catalog');

  await runMigrations();

  /* ---------------------------------------------------------- fixtures */

  await db.insert(campuses).values([
    { id: CAMPUS_ID, name: 'University of Arizona', slug: 'arizona', emailDomains: ['arizona.edu', 'demo.campus.test'], timezone: 'America/Phoenix', isDemo: true },
    { id: OTHER_CAMPUS_ID, name: 'Other U', slug: 'other-u', emailDomains: ['other.test'], timezone: 'America/Phoenix', isDemo: true },
  ]);
  for (const [id, campusId, name, isActive] of [
    [SPOT_A, CAMPUS_ID, 'Union', true],
    [SPOT_B, CAMPUS_ID, 'Library', true],
    [SPOT_INACTIVE, CAMPUS_ID, 'Closed gate', false],
    [SPOT_ELSEWHERE, OTHER_CAMPUS_ID, 'Far away', true],
  ] as const) {
    await db.insert(meetupSpots).values({ id, campusId, name, description: name, lat: 32.2, lng: -110.9, isActive, isDemo: true });
  }
  for (const [id, name, campusId] of [
    [S1, 'Seller One', CAMPUS_ID],
    [S2, 'Seller Two', CAMPUS_ID],
    [S3, 'Seller Three', CAMPUS_ID],
    [S4, 'Seller Four', CAMPUS_ID],
    [AWAY, 'Away Student', OTHER_CAMPUS_ID],
    [CLOSER, 'Closer', CAMPUS_ID],
    [STAFF_A, 'Staff Ann', CAMPUS_ID],
    [STAFF_B, 'Staff Ben', CAMPUS_ID],
  ] as const) {
    await db.insert(users).values({
      id,
      email: `bounty-${id.slice(-4)}@demo.campus.test`,
      displayName: name,
      campusId,
      campusEmailVerifiedAt: new Date(),
      isDemo: true,
    });
  }
  await db.insert(users).values({ id: NOPOST, email: null, displayName: 'No Email', campusId: CAMPUS_ID, isDemo: true });

  const as = async (id: string) => {
    const [u] = await db.select().from(users).where(eq(users.id, id));
    return appRouter.createCaller({ db, user: u! });
  };
  const anon = appRouter.createCaller({ db, user: null });
  const s1 = await as(S1);
  const s2 = await as(S2);
  const s3 = await as(S3);
  const s4 = await as(S4);
  const away = await as(AWAY);
  const closer = await as(CLOSER);
  const staffA = await as(STAFF_A);
  const staffB = await as(STAFF_B);
  const nopost = await as(NOPOST);

  const MIN = 60_000;
  const SLOT = 15 * MIN;
  const HOUR = 60 * MIN;
  const DAY = 24 * HOUR;
  /** The first quarter hour at least `ms` from now. */
  const slotAt = (ms: number) => new Date(Math.ceil((Date.now() + ms) / SLOT) * SLOT);
  const plus = (d: Date, ms: number) => new Date(d.getTime() + ms);

  type NewBounty = Parameters<typeof staffA.bountyStaff.bounties.create>[0];
  const mkBounty = (title: string, patch: Partial<NewBounty> = {}) =>
    staffA.bountyStaff.bounties.create({
      title,
      category: 'dorm',
      description: `${title} that Dibbs wants to buy.`,
      accepts: 'Clean, works, nothing missing.',
      minCondition: 'good',
      priceCents: 4000,
      ...patch,
    });
  const claim = (who: typeof s1, bountyId: string, startsAt: Date, patch: Record<string, unknown> = {}) =>
    who.bounty.claim({ bountyId, condition: 'good', spotId: SPOT_A, startsAt, expectedPriceCents: 4000, ...patch });
  /** Staff action with the latest version (unless one is given). */
  type Act = Parameters<typeof staffA.bountyStaff.act>[0]['action'];
  const act = async (claimId: string, action: Act, version?: number) => {
    const v = version ?? (await staffA.bounty.claimById({ id: claimId })).version;
    return staffA.bountyStaff.act({ claimId, expectedVersion: v, action });
  };
  const claimRow = async (id: string) => (await db.select().from(bountyClaims).where(eq(bountyClaims.id, id)))[0]!;

  /* ================================ NO STAFF HOURS YET ================================ */
  console.log('\n# bounties and the public list');

  const fridge = await mkBounty('Mini fridge');
  const lamp = await mkBounty('Desk lamp', { category: 'tech', priceCents: 800 });
  await staffA.bountyStaff.bounties.create({
    campusId: OTHER_CAMPUS_ID,
    title: 'Elsewhere kettle',
    category: 'dorm',
    description: 'Other campus.',
    accepts: 'Works.',
    minCondition: 'fair',
    priceCents: 500,
  });
  check('staff can create a bounty; it starts active with a slug from its title', fridge.status === 'active' && fridge.slug === 'mini-fridge', fridge.slug);
  const twin = await mkBounty('Mini fridge');
  check('a second bounty with the same title gets its own slug', twin.slug !== fridge.slug, twin.slug);
  await staffA.bountyStaff.bounties.setStatus({ id: twin.id, status: 'retired' });

  const publicList = await anon.bounty.list({ campusId: CAMPUS_ID });
  const titles = publicList.map((b) => b.title);
  check('anyone can list a campus’s active bounties with prices', titles.includes('Mini fridge') && titles.includes('Desk lamp') && publicList.find((b) => b.id === fridge.id)?.priceCents === 4000, titles.join(', '));
  check('the list leaves out other campuses and retired bounties', !titles.includes('Elsewhere kettle') && !publicList.some((b) => b.id === twin.id));
  const tech = await anon.bounty.list({ campusId: CAMPUS_ID, category: 'tech' });
  check('the list filters by category', tech.length === 1 && tech[0]!.id === lamp.id);
  const searched = await anon.bounty.list({ campusId: CAMPUS_ID, search: 'FRIDGE' });
  check('the list searches titles, ignoring case', searched.length === 1 && searched[0]!.id === fridge.id);
  check('a search with a % in it is treated as text, not a wildcard', (await anon.bounty.list({ campusId: CAMPUS_ID, search: '%' })).length === 0);
  const publicOne = await anon.bounty.byId({ id: fridge.id });
  check('anyone can open one bounty and read what Dibbs accepts', publicOne.accepts.includes('nothing missing') && publicOne.isOpen === true);

  const noHours = await anon.bounty.slots({ bountyId: fridge.id });
  check('with no staff hours posted there are no times to book', noHours.slots.length === 0 && noHours.spots.length === 0);
  await rejects('claiming with no staff hours posted is refused', () => claim(s1, fridge.id, slotAt(3 * HOUR)), 'BAD_REQUEST');

  /* ==================================== STAFF HOURS ==================================== */
  console.log('\n# staff hours');

  const T0 = slotAt(3 * HOUR);
  const T1 = plus(T0, SLOT);
  const T2 = plus(T0, 2 * SLOT);
  const T3 = plus(T0, 3 * SLOT);
  const T4 = plus(T0, 4 * SLOT);
  const T5 = plus(T0, 5 * SLOT);
  const shiftEnd = plus(T0, 8 * SLOT);
  const shift = await staffA.bountyStaff.shifts.create({ spotId: SPOT_A, startsAt: T0, endsAt: shiftEnd });
  check('staff can post hours at a campus spot', shift.spotId === SPOT_A && shift.staffId === STAFF_A);
  await rejects('hours must start on the quarter hour', () => staffA.bountyStaff.shifts.create({ spotId: SPOT_B, startsAt: plus(slotAt(30 * HOUR), 5 * MIN), endsAt: slotAt(32 * HOUR) }), 'BAD_REQUEST');
  await rejects('hours must end after they start', () => staffA.bountyStaff.shifts.create({ spotId: SPOT_B, startsAt: slotAt(31 * HOUR), endsAt: slotAt(30 * HOUR) }), 'BAD_REQUEST');
  await rejects('hours cannot already be over', () => staffA.bountyStaff.shifts.create({ spotId: SPOT_B, startsAt: slotAt(-3 * HOUR), endsAt: slotAt(-2 * HOUR) }), 'BAD_REQUEST');
  await rejects('one block of hours is capped at 12 hours', () => staffA.bountyStaff.shifts.create({ spotId: SPOT_B, startsAt: slotAt(40 * HOUR), endsAt: slotAt(53 * HOUR) }), 'BAD_REQUEST');
  await rejects('hours need an active spot', () => staffA.bountyStaff.shifts.create({ spotId: SPOT_INACTIVE, startsAt: slotAt(30 * HOUR), endsAt: slotAt(31 * HOUR) }), 'BAD_REQUEST');
  await rejects('hours need a spot on the same campus', () => staffA.bountyStaff.shifts.create({ spotId: SPOT_ELSEWHERE, startsAt: slotAt(30 * HOUR), endsAt: slotAt(31 * HOUR) }), 'BAD_REQUEST');
  await rejects('one person cannot be on two overlapping shifts', () => staffA.bountyStaff.shifts.create({ spotId: SPOT_B, startsAt: T2, endsAt: plus(shiftEnd, HOUR) }), 'CONFLICT');

  const open = await anon.bounty.slots({ bountyId: fridge.id });
  check('open times are the 15-minute slots inside posted hours', open.slots.length === 8 && open.slots[0]!.startsAt.getTime() === T0.getTime() && open.slots.every((s) => s.spotId === SPOT_A), `${open.slots.length} slots`);
  check('open times come with the spot and the campus time zone', open.spots.length === 1 && open.spots[0]!.name === 'Union' && open.timezone === 'America/Phoenix');

  /* ===================================== CLAIMING ===================================== */
  console.log('\n# claiming');

  await rejects('a signed-out visitor cannot claim', () => claim(anon, fridge.id, T0), 'UNAUTHORIZED');
  await rejects('an unverified account cannot claim', () => claim(nopost, fridge.id, T0), 'FORBIDDEN');
  await rejects('a student on another campus cannot claim', () => claim(away, fridge.id, T0), 'FORBIDDEN');
  await rejects('a time before the hours start is refused', () => claim(s1, fridge.id, plus(T0, -SLOT)), 'BAD_REQUEST');
  await rejects('a time at the end of the hours (no room for the slot) is refused', () => claim(s1, fridge.id, shiftEnd), 'BAD_REQUEST');
  await rejects('a time off the 15-minute grid is refused', () => claim(s1, fridge.id, plus(T0, 5 * MIN)), 'BAD_REQUEST');
  await rejects('a spot with no staff at that time is refused', () => claim(s1, fridge.id, T0, { spotId: SPOT_B }), 'BAD_REQUEST');

  // Hours that already happened: inside a shift, but in the past.
  const pastStart = slotAt(-HOUR);
  await db.insert(staffShifts).values({ campusId: CAMPUS_ID, staffId: STAFF_B, spotId: SPOT_B, startsAt: pastStart, endsAt: plus(pastStart, 30 * MIN) });
  await rejects('a time in the past is refused even inside posted hours', () => claim(s1, fridge.id, pastStart, { spotId: SPOT_B }), 'BAD_REQUEST');
  const farStart = slotAt(8 * DAY);
  await staffB.bountyStaff.shifts.create({ spotId: SPOT_B, startsAt: farStart, endsAt: plus(farStart, HOUR) });
  await rejects('a time more than 7 days out is refused even inside posted hours', () => claim(s1, fridge.id, farStart, { spotId: SPOT_B }), 'BAD_REQUEST');
  const afterFar = await anon.bounty.slots({ bountyId: fridge.id });
  check('past and beyond-7-day times are never offered', afterFar.slots.length === 8 && afterFar.slots.every((s) => s.spotId === SPOT_A), `${afterFar.slots.length}`);

  await rejects('a condition below the bounty minimum is refused', () => claim(s1, fridge.id, T0, { condition: 'fair' }), 'BAD_REQUEST');
  await rejects('a price the seller did not see is refused', () => claim(s1, fridge.id, T0, { expectedPriceCents: 3900 }), 'CONFLICT');

  const c1 = await claim(s1, fridge.id, T0, { note: 'Has the shelf' });
  check('a verified student can claim a bounty at an open time', c1.status === 'booked' && c1.priceCents === 4000 && c1.note === 'Has the shelf');
  check('the claim carries the time, place and bounty', c1.meetupStartsAt.getTime() === T0.getTime() && c1.spot?.name === 'Union' && c1.bounty.title === 'Mini fridge');
  const allEvents = await db.select().from(bountyClaimEvents).where(eq(bountyClaimEvents.claimId, c1.id));
  const events = allEvents.filter((e) => !e.kind.startsWith('email_'));
  check('claiming queues one team email in the same write', allEvents.filter((e) => e.kind === 'email_pending').length === 1);
  check('claiming writes an audit event', events.length === 1 && events[0]!.kind === 'booked' && events[0]!.actorId === S1);
  const afterClaim = await anon.bounty.slots({ bountyId: fridge.id });
  check('a booked time is no longer offered', afterClaim.slots.length === 7 && !afterClaim.slots.some((s) => s.startsAt.getTime() === T0.getTime()));
  check('a booked time is gone for every bounty, since staff are busy', !(await anon.bounty.slots({ bountyId: lamp.id })).slots.some((s) => s.startsAt.getTime() === T0.getTime()));
  await rejects('another student cannot book the same time', () => claim(s2, fridge.id, T0), 'CONFLICT');
  await rejects('a second open claim on the same bounty is refused', () => claim(s1, fridge.id, T1), 'CONFLICT');
  await rejects('a student cannot book two bounties at the same time', () => claim(s1, lamp.id, T0, { expectedPriceCents: 800 }), 'CONFLICT');

  const race = await Promise.allSettled([claim(s2, fridge.id, T1), claim(s3, fridge.id, T1)]);
  const won = race.filter((r) => r.status === 'fulfilled').length;
  const lostCode = race.map((r) => (r.status === 'rejected' ? (r.reason as { code?: string }).code : null)).find(Boolean);
  check('two students racing for one time: exactly one wins', won === 1 && lostCode === 'CONFLICT', `${won} won, loser got ${lostCode}`);

  /* ============================== DATABASE-LEVEL GUARDS ============================== */
  console.log('\n# database guards');

  const rawClaim = async (patch: Partial<typeof bountyClaims.$inferInsert>) => {
    const base = await claimRow(c1.id);
    const { id: _id, ...rest } = base;
    try {
      await db.insert(bountyClaims).values({ ...rest, ...patch });
      return 'inserted';
    } catch (e) {
      return isUniqueViolation(e) ? 'unique' : (e as Error).message.slice(0, 120);
    }
  };
  const slotDup = await rawClaim({ sellerId: S4, bountyId: lamp.id });
  check('the database refuses two booked claims on one shift slot', slotDup === 'unique', slotDup);
  const sellerDup = await rawClaim({ meetupStartsAt: T5 });
  check('the database refuses two booked claims by one seller on one bounty', sellerDup === 'unique', sellerDup);

  /* ====================================== PRIVACY ====================================== */
  console.log('\n# privacy');

  check('the seller can open their claim', (await s1.bounty.claimById({ id: c1.id })).id === c1.id);
  const staffView = await staffA.bounty.claimById({ id: c1.id });
  check('staff can open any claim and see who the seller is', staffView.seller?.displayName === 'Seller One');
  check('the seller view does not include staff-only details', (await s1.bounty.claimById({ id: c1.id })).seller === null);
  check('only the person who booked is offered the seller cancel', (await s1.bounty.claimById({ id: c1.id })).canCancel === true && staffView.canCancel === false);
  await rejects('another student gets NOT_FOUND on a claim', () => s4.bounty.claimById({ id: c1.id }), 'NOT_FOUND');
  await rejects('another student gets NOT_FOUND cancelling a claim', () => s4.bounty.cancelClaim({ id: c1.id }), 'NOT_FOUND');
  await rejects('a signed-out visitor cannot open a claim', () => anon.bounty.claimById({ id: c1.id }), 'UNAUTHORIZED');
  check('my claims lists only my own', (await s1.bounty.myClaims()).map((c) => c.id).join() === c1.id && (await s4.bounty.myClaims()).length === 0);

  /* ================================ STAFF PERMISSIONS ================================ */
  console.log('\n# staff permissions');

  const staffCalls: [string, (c: typeof s1) => Promise<unknown>][] = [
    ['bounties.list', (c) => c.bountyStaff.bounties.list()],
    ['bounties.create', (c) => c.bountyStaff.bounties.create({ title: 'Nope', category: 'dorm', description: 'x', accepts: 'x', minCondition: 'good', priceCents: 100 })],
    ['bounties.update', (c) => c.bountyStaff.bounties.update({ id: fridge.id, priceCents: 1 })],
    ['bounties.setStatus', (c) => c.bountyStaff.bounties.setStatus({ id: fridge.id, status: 'paused' })],
    ['shifts.list', (c) => c.bountyStaff.shifts.list()],
    ['shifts.create', (c) => c.bountyStaff.shifts.create({ spotId: SPOT_A, startsAt: slotAt(50 * HOUR), endsAt: slotAt(51 * HOUR) })],
    ['shifts.remove', (c) => c.bountyStaff.shifts.remove({ id: shift.id })],
    ['claims', (c) => c.bountyStaff.claims({ filter: 'upcoming' })],
    ['act', (c) => c.bountyStaff.act({ claimId: c1.id, expectedVersion: 1, action: { type: 'complete_paid' } })],
    ['demand', (c) => c.bountyStaff.demand()],
  ];
  for (const [name, call] of staffCalls) {
    await rejects(`a student gets FORBIDDEN on bountyStaff.${name}`, () => call(s1), 'FORBIDDEN');
    await rejects(`a signed-out visitor gets UNAUTHORIZED on bountyStaff.${name}`, () => call(anon), 'UNAUTHORIZED');
  }

  /* ================================= PRICE SNAPSHOT ================================= */
  console.log('\n# price snapshot, pause and quantity');

  await staffA.bountyStaff.bounties.update({ id: fridge.id, priceCents: 2500 });
  check('a price change shows on the bounty', (await anon.bounty.byId({ id: fridge.id })).priceCents === 2500);
  check('a booked claim keeps the price it was claimed at', (await s1.bounty.claimById({ id: c1.id })).priceCents === 4000);

  await staffA.bountyStaff.bounties.setStatus({ id: fridge.id, status: 'paused' });
  await rejects('a paused bounty cannot be claimed', () => claim(s4, fridge.id, T2, { expectedPriceCents: 2500 }), 'CONFLICT');
  check('a paused bounty leaves the public list', !(await anon.bounty.list({ campusId: CAMPUS_ID })).some((b) => b.id === fridge.id));
  check('a paused bounty still opens, marked as not buying', (await anon.bounty.byId({ id: fridge.id })).isOpen === false);
  check('a paused bounty offers no times', (await anon.bounty.slots({ bountyId: fridge.id })).slots.length === 0);
  await rejects('a bounty price must be positive', () => staffA.bountyStaff.bounties.update({ id: fridge.id, priceCents: 0 }), 'BAD_REQUEST');

  const chair = await mkBounty('Desk chair', { quantityWanted: 1 });
  const chairClaim = await claim(s2, chair.id, T2);
  await rejects('once the wanted quantity is booked, more claims are refused', () => claim(s3, chair.id, T3), 'CONFLICT');
  check('a filled bounty is marked filled in the list', (await anon.bounty.list({ campusId: CAMPUS_ID })).find((b) => b.id === chair.id)?.isFilled === true);
  check('a filled bounty offers no times', (await anon.bounty.slots({ bountyId: chair.id })).slots.length === 0);

  /* ====================================== CANCEL ====================================== */
  console.log('\n# cancelling frees the time');

  const cancelled = await s2.bounty.cancelClaim({ id: chairClaim.id });
  check('the seller can cancel a booked claim', cancelled.status === 'cancelled_by_seller' && cancelled.canCancel === false);
  check('cancelling frees the time', (await anon.bounty.slots({ bountyId: chair.id })).slots.some((s) => s.startsAt.getTime() === T2.getTime()));
  check('cancelling frees the quantity', (await anon.bounty.byId({ id: chair.id })).isFilled === false);
  await rejects('a cancelled claim cannot be cancelled again', () => s2.bounty.cancelClaim({ id: chairClaim.id }), 'CONFLICT');
  const rebooked = await claim(s3, chair.id, T2);
  check('someone else can book the freed time', rebooked.status === 'booked');

  /* =================================== STAFF ACTIONS =================================== */
  console.log('\n# staff actions');

  await rejects('a stale version is refused', () => act(c1.id, { type: 'complete_paid' }, 99), 'CONFLICT');
  const done = await act(c1.id, { type: 'complete_paid' });
  const doneRow = await claimRow(c1.id);
  check('staff can complete a claim and record that the seller was paid', done.status === 'completed' && !!doneRow.paidRecordedAt && doneRow.paidRecordedBy === STAFF_A && doneRow.version === 2);
  check('paying without changing the amount records the full bounty price', doneRow.paidCents === doneRow.priceCents && done.paidCents === doneRow.priceCents);
  await rejects('a finished claim takes no more actions', () => act(c1.id, { type: 'no_show' }), 'CONFLICT');
  await rejects('the seller cannot cancel a completed claim', () => s1.bounty.cancelClaim({ id: c1.id }), 'CONFLICT');

  const noShow = await act(rebooked.id, { type: 'no_show' });
  check('staff can record a no-show', noShow.status === 'no_show' && noShow.paidRecordedAt === null);
  check('a no-show frees the time', (await anon.bounty.slots({ bountyId: chair.id })).slots.some((s) => s.startsAt.getTime() === T2.getTime()));

  const c3 = await claim(s4, lamp.id, T3, { expectedPriceCents: 800 });
  const declined = await act(c3.id, { type: 'decline_at_inspection', message: 'Cord is frayed.' });
  check('staff can turn an item down at inspection, with the reason shown to the seller', declined.status === 'declined_at_inspection' && (await s4.bounty.claimById({ id: c3.id })).timeline.some((e) => e.message === 'Cord is frayed.'));
  await rejects('turning an item down needs a reason', () => staffA.bountyStaff.act({ claimId: c3.id, expectedVersion: 2, action: { type: 'decline_at_inspection', message: ' ' } }), 'BAD_REQUEST');

  const c4 = await claim(s4, lamp.id, T4, { expectedPriceCents: 800 });
  const staffCancel = await act(c4.id, { type: 'cancel', message: 'Staff are out sick.' });
  check('staff can cancel a claim', staffCancel.status === 'cancelled_by_staff');

  // Price lowered after inspection (owner decision, 2026-12-09).
  const c5 = await claim(s4, lamp.id, T4, { expectedPriceCents: 800 });
  await rejects('staff cannot pay more than the bounty price', () => act(c5.id, { type: 'complete_paid', paidCents: 900, message: 'Extra' }), 'BAD_REQUEST');
  await rejects('a lowered price needs a reason', () => act(c5.id, { type: 'complete_paid', paidCents: 500 }), 'BAD_REQUEST');
  const lowered = await act(c5.id, { type: 'complete_paid', paidCents: 500, message: 'Scratched base.' });
  const loweredRow = await claimRow(c5.id);
  check('staff can lower the price after inspection and record what they paid', lowered.status === 'completed' && loweredRow.paidCents === 500 && loweredRow.priceCents === 800);
  check('the seller sees the lowered amount and the reason', (await s4.bounty.claimById({ id: c5.id })).paidCents === 500 && lowered.timeline.some((e) => e.message === 'Scratched base.'));

  const upcoming = await staffA.bountyStaff.claims({ filter: 'upcoming' });
  const closed = await staffA.bountyStaff.claims({ filter: 'closed' });
  check('the staff queue splits booked claims from finished ones', upcoming.every((c) => c.status === 'booked') && closed.some((c) => c.id === c1.id) && !closed.some((c) => c.status === 'booked'), `${upcoming.length} upcoming, ${closed.length} closed`);
  check('the staff queue names the seller, item, place and price', closed.find((c) => c.id === c1.id)?.sellerName === 'Seller One' && closed.find((c) => c.id === c1.id)?.spotName === 'Union' && closed.find((c) => c.id === c1.id)?.priceCents === 4000);

  /* ================================= REMOVING HOURS ================================= */
  console.log('\n# removing hours');

  const booked = await claim(s4, lamp.id, T5, { expectedPriceCents: 800 });
  await rejects('hours with a booked claim cannot be removed', () => staffA.bountyStaff.shifts.remove({ id: shift.id }), 'CONFLICT');
  check('the hours list counts bookings', (await staffA.bountyStaff.shifts.list()).find((s) => s.id === shift.id)!.bookedCount >= 1);
  const free = await staffA.bountyStaff.shifts.create({ spotId: SPOT_B, startsAt: slotAt(60 * HOUR), endsAt: slotAt(61 * HOUR) });
  const offersFree = async () =>
    (await anon.bounty.slots({ bountyId: lamp.id })).slots.some((s) => s.spotId === SPOT_B && s.startsAt.getTime() === free.startsAt.getTime());
  check('hours staff post show up as times a student can book', await offersFree());
  await staffA.bountyStaff.shifts.remove({ id: free.id });
  check('removing hours takes their unbooked times off the list', !(await offersFree()));
  check('hours with no bookings can be removed', !(await staffA.bountyStaff.shifts.list()).some((s) => s.id === free.id));
  await rejects('removed hours cannot be booked', () => claim(s3, lamp.id, free.startsAt, { spotId: SPOT_B, expectedPriceCents: 800 }), 'BAD_REQUEST');

  /* =========================== TWO STAFF AT THE SAME TIME =========================== */
  await staffB.bountyStaff.shifts.create({ spotId: SPOT_A, startsAt: T0, endsAt: shiftEnd });
  const both = await anon.bounty.slots({ bountyId: lamp.id });
  check('two staff at one spot show each time once', new Set(both.slots.map((s) => `${s.spotId}|${s.startsAt.getTime()}`)).size === both.slots.length);
  const second = await claim(s3, lamp.id, T5, { expectedPriceCents: 800 });
  check('with two staff there, a second student can take the same time', second.status === 'booked' && (await claimRow(second.id)).shiftId !== (await claimRow(booked.id)).shiftId);

  /* =============================== A FULLY BOOKED SPOT =============================== */
  const fan = await mkBounty('Box fan');
  const onlyTime = slotAt(90 * HOUR);
  await staffA.bountyStaff.shifts.create({ spotId: SPOT_B, startsAt: onlyTime, endsAt: plus(onlyTime, SLOT) });
  await claim(s2, fan.id, onlyTime, { spotId: SPOT_B });
  const allTaken = await anon.bounty.slots({ bountyId: lamp.id });
  check('a spot with staff hours stays listed when every time there is taken', allTaken.spots.some((s) => s.id === SPOT_B) && !allTaken.slots.some((s) => s.spotId === SPOT_B), allTaken.spots.map((s) => s.name).join(', '));

  /* ==================================== REST OF APP ==================================== */
  console.log('\n# busy times and account closure');

  const busy = await slotConflicts(db, { sellerId: S4, buyerId: S4, startsAt: T5 });
  check('a booked bounty meetup counts as busy for other meetups', busy.seller === true);

  const closerClaim = await claim(closer, lamp.id, T1 /* free at staff B */, { expectedPriceCents: 800 });
  await rejects('an account with a booked bounty meetup cannot be closed', () => closer.user.deleteAccount({ confirmText: 'DELETE' }), 'CONFLICT');
  await closer.bounty.cancelClaim({ id: closerClaim.id });
  await closer.user.deleteAccount({ confirmText: 'DELETE' });
  check('after cancelling, the account can be closed', !!(await db.select().from(users).where(eq(users.id, CLOSER)))[0]!.deletedAt);

  /* ====================================== DEMAND ====================================== */
  console.log('\n# demand report');

  await db.insert(listings).values({ sellerId: S1, campusId: CAMPUS_ID, title: 'Sold toaster', category: 'dorm', condition: 'good', priceCents: 900, status: 'sold', soldAt: new Date() });
  await db.insert(listings).values({ sellerId: S1, campusId: CAMPUS_ID, title: 'Old sale', category: 'dorm', condition: 'good', priceCents: 900, status: 'sold', soldAt: new Date(Date.now() - 20 * DAY) });
  const demand = await staffA.bountyStaff.demand();
  const fridgeDemand = demand.bounties.find((b) => b.bountyId === fridge.id)!;
  check('demand counts claims and completions per bounty', fridgeDemand.claims7 === 2 && fridgeDemand.completed7 === 1 && fridgeDemand.claims30 === 2, JSON.stringify(fridgeDemand));
  const dorm = demand.categories.find((c) => c.category === 'dorm')!;
  check('demand counts marketplace sales per category over 7 and 30 days', dorm.listingsSold7 === 1 && dorm.listingsSold30 === 2, JSON.stringify(dorm));

  /* =================================== CATALOG IMPORT =================================== */
  console.log('\n# catalog import');

  const sample = readBountyCatalog();
  check('the shipped catalog has researched prices (no demo rows) and unique slugs', sample.length >= 10 && sample.every((r) => !r.isDemo) && new Set(sample.map((r) => r.slug)).size === sample.length, `${sample.length} rows`);
  const before = (await db.select().from(bounties)).length;
  // Into the second campus, so shipped slugs can't collide with the fixtures above.
  const first = await importBountyCatalog(db, OTHER_CAMPUS_ID, sample);
  check('importing the catalog adds every row', first.added === sample.length && first.updated === 0 && (await db.select().from(bounties)).length === before + sample.length);
  const imported = await anon.bounty.list({ campusId: OTHER_CAMPUS_ID });
  check('imported rows carry the demo label exactly as the file sets it', sample.every((r) => imported.find((b) => b.slug === r.slug)?.isDemo === (r.isDemo ?? false)));

  const target = (await db.select().from(bounties).where(and(eq(bounties.campusId, OTHER_CAMPUS_ID), eq(bounties.slug, sample[0]!.slug))))[0]!;
  const importedClaimShift = slotAt(70 * HOUR);
  await staffA.bountyStaff.shifts.create({ campusId: OTHER_CAMPUS_ID, spotId: SPOT_ELSEWHERE, startsAt: importedClaimShift, endsAt: plus(importedClaimShift, HOUR) });
  const kept = await claim(away, target.id, importedClaimShift, { spotId: SPOT_ELSEWHERE, condition: 'new', expectedPriceCents: target.priceCents });
  await staffA.bountyStaff.bounties.setStatus({ id: target.id, status: 'paused' });
  const changed = [{ ...sample[0]!, priceCents: sample[0]!.priceCents + 500 }];
  const again = await importBountyCatalog(db, OTHER_CAMPUS_ID, changed);
  const afterImport = (await db.select().from(bounties).where(eq(bounties.id, target.id)))[0]!;
  check('importing again updates by slug instead of adding', again.added === 0 && again.updated === 1 && afterImport.priceCents === target.priceCents + 500);
  check('importing never deletes rows missing from the file', (await db.select().from(bounties)).length === before + sample.length);
  check('importing keeps the status staff set', afterImport.status === 'paused');
  check('importing never touches claims', (await claimRow(kept.id)).priceCents === target.priceCents && (await claimRow(kept.id)).status === 'booked');
  let badImport = '';
  try {
    await importBountyCatalog(db, OTHER_CAMPUS_ID, [{ ...sample[1]!, priceCents: -1 }]);
  } catch (e) {
    badImport = (e as Error).message;
  }
  check('a bad catalog row stops the import and names the row', badImport.includes(sample[1]!.slug), badImport.slice(0, 120));

  /* ==================================== TEAM EMAILS ==================================== */
  console.log('\n# team emails');

  const { dispatchBountyEmails } = await import('../backend/dibbs/bounty-notify');
  const { SimulatedEmailProvider, setEmailProviderForTests } = await import('../backend/email/provider');
  const mail = new SimulatedEmailProvider();
  setEmailProviderForTests(mail);
  const INBOX = 'team@example.test';
  const STAFF_A_EMAIL = `bounty-${STAFF_A.slice(-4)}@demo.campus.test`;
  process.env.DIBBS_OFFERS_EMAIL = INBOX;
  // Everything booked by the checks above is queued too; set it aside.
  await db.update(bountyClaimEvents).set({ kind: 'email_skipped' }).where(eq(bountyClaimEvents.kind, 'email_pending'));

  const mailStart = slotAt(100 * HOUR);
  await staffA.bountyStaff.shifts.create({ spotId: SPOT_A, startsAt: mailStart, endsAt: plus(mailStart, 3 * HOUR) });
  let slotNo = 0;
  const bookFresh = async (who: typeof s1, title: string, patch: Record<string, unknown> = {}) => {
    const b = await mkBounty(title);
    return claim(who, b.id, plus(mailStart, slotNo++ * SLOT), patch);
  };
  /** One dispatcher run, `later` ms from now; returns what it sent. */
  const send = async (later = 0) => {
    const before = mail.sent.length;
    await dispatchBountyEmails(db, new Date(Date.now() + later));
    return mail.sent.slice(before);
  };
  const toList = (sent: { to: string }[]) => sent.map((m) => m.to).sort().join();
  const pair = [INBOX, STAFF_A_EMAIL].sort().join();
  const subjects = (sent: { subject: string }[]) => sent.map((m) => m.subject).join(' | ');

  const booking = await bookFresh(s1, 'Toaster oven', { note: 'Has the tray' });
  check('booking does not send email while the student waits', mail.sent.length === 0);
  const bookedMail = await send();
  check('a booking emails the team inbox and the staff member on that shift', toList(bookedMail) === pair, toList(bookedMail));
  const body = bookedMail[0]?.text ?? '';
  const wanted = ['Toaster oven', '$40', 'Seller One', 'Good', 'Has the tray', 'MST', 'Union', booking.spot!.description, `/staff/bounties?claim=${booking.id}`];
  const missing = wanted.filter((w) => !body.includes(w));
  check('the email says what, how much, who, when, where, and links the booking', bookedMail.length > 0 && missing.length === 0, missing.join(', '));
  check('the email promises no payment protection', bookedMail.length > 0 && !/protect|guarantee|escrow|secure payment/i.test(`${bookedMail[0]!.subject} ${body}`));
  check('a booking is emailed once', bookedMail.length === 2 && (await send(HOUR)).length === 0);

  await s1.bounty.cancelClaim({ id: booking.id });
  const cancelMail = await send();
  check('a seller cancelling emails the same two people', toList(cancelMail) === pair && cancelMail.every((m) => /cancelled/i.test(m.subject)), subjects(cancelMail));
  check('a cancellation is emailed once', cancelMail.length === 2 && (await send(HOUR)).length === 0);

  const byStaff = await bookFresh(s2, 'Rice cooker');
  await send();
  await act(byStaff.id, { type: 'cancel', message: 'Shift changed' });
  const sentBefore = mail.sent.length;
  await send();
  check('a cancellation by staff sends nothing', sentBefore > 0 && mail.sent.length === sentBefore);

  const quick = await bookFresh(s2, 'Kettle');
  await s2.bounty.cancelClaim({ id: quick.id });
  const quickMail = await send();
  check('cancelled before the booking email went out: only the cancellation is sent', quickMail.length === 2 && quickMail.every((m) => /cancelled/i.test(m.subject)), subjects(quickMail));

  await bookFresh(s3, 'Blender');
  mail.failNext = 1;
  const partly = await send();
  check('one failed send does not stop the other', partly.length === 1);
  check('a failed send waits before retrying', partly.length === 1 && (await send(30_000)).length === 0);
  const retried = await send(2 * MIN);
  check('the retry reaches only the person who missed it', retried.length === 1 && retried[0]!.to !== partly[0]?.to);
  check('after the retry nothing more is sent', retried.length === 1 && (await send(HOUR)).length === 0);

  await bookFresh(s4, 'Fan heater');
  const beforeRace = mail.sent.length;
  await Promise.all([dispatchBountyEmails(db), dispatchBountyEmails(db)]);
  check('two servers sending at once do not double up', mail.sent.length - beforeRace === 2, `${mail.sent.length - beforeRace}`);

  setEmailProviderForTests({ mode: 'simulated', send: async () => { throw new Error('provider down'); } });
  const outage = await bookFresh(s1, 'Air purifier');
  check('a booking succeeds while email is down', outage.status === 'booked');
  for (let i = 1; i <= 5; i += 1) await dispatchBountyEmails(db, new Date(Date.now() + i * HOUR));
  setEmailProviderForTests(mail);
  check('after five failed tries it stops', (await send(10 * HOUR)).length === 0);
  const outageForStaff = await staffA.bounty.claimById({ id: outage.id });
  check('staff can see on the booking that the email never went out', outageForStaff.timeline.some((e) => e.kind === 'email_failed' && !!e.message));
  const outageForSeller = await s1.bounty.claimById({ id: outage.id });
  check('the seller sees nothing about team email', outageForSeller.timeline.length === 1 && outageForSeller.timeline[0]!.kind === 'booked', outageForSeller.timeline.map((e) => e.kind).join());

  delete process.env.DIBBS_OFFERS_EMAIL;
  await bookFresh(s2, 'Space heater');
  const noInbox = await send();
  check('with no team inbox set, the shift’s staff member is still emailed', toList(noInbox) === STAFF_A_EMAIL, toList(noInbox));

  process.env.DIBBS_OFFERS_EMAIL = STAFF_A_EMAIL.toUpperCase();
  await bookFresh(s3, 'Coffee maker');
  const sameAddress = await send();
  check('when the inbox is the staff member’s address, they get one email', sameAddress.length === 1, toList(sameAddress));

  delete process.env.DIBBS_OFFERS_EMAIL;
  await db.update(users).set({ email: null }).where(eq(users.id, STAFF_A));
  const nobody = await bookFresh(s4, 'Hot plate');
  check('with nobody to email, the booking still succeeds', nobody.status === 'booked');
  check('and nothing is sent', (await send()).length === 0);
  const nobodyForStaff = await staffB.bounty.claimById({ id: nobody.id });
  check('the booking records that nobody was emailed, and what to set', nobodyForStaff.timeline.some((e) => e.kind === 'email_no_recipient' && /DIBBS_OFFERS_EMAIL/.test(e.message ?? '')));
  await db.update(users).set({ email: STAFF_A_EMAIL }).where(eq(users.id, STAFF_A));

  await pglite?.close();
  console.log(`\n${passes} passed, ${failures} failed`);
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
