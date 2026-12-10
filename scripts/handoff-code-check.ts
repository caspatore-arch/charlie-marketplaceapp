/**
 * The 4-digit handoff code can't be found by guessing. Runs against a
 * throwaway PGlite seeded with the demo data.
 *
 *   npx tsx scripts/handoff-code-check.ts
 *
 * Covers: a wrong code is refused; the 5th wrong try gives the buyer a new
 * code and pauses entry (the old code stops working); entry stays paused even
 * with the new code until the pause ends; afterwards the new code works; 40
 * concurrent guesses count at most 5 tries; a right code after a few typos
 * still works and gives its try back.
 * Modules load with `await import(...)` after the env block (see save-check).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dibbs-handoff-'));
process.env.PGLITE_DIR = path.join(tempRoot, 'pg');
process.env.UPLOADS_DIR = path.join(tempRoot, 'uploads');
process.env.DATABASE_URL = '';
process.env.NODE_ENV = 'test';
process.env.EMAIL_MODE = 'simulated';
process.env.SMS_MODE = 'simulated';

let passes = 0;
let failures = 0;
function check(label: string, condition: boolean, detail = ''): void {
  if (condition) passes += 1;
  else failures += 1;
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`);
}
const outcome = (p: Promise<unknown>) =>
  p.then(
    () => 'OK',
    (e: { code?: string }) => e.code ?? 'ERROR',
  );

async function main() {
  const { seed } = await import('../backend/db/seed');
  await seed();
  const { and, eq, ne } = await import('drizzle-orm');
  const { db, pglite } = await import('../backend/db/client');
  const schema = await import('../backend/db/schema');
  const { appRouter } = await import('../backend/trpc/app-router');
  const { HANDOFF_MAX_ATTEMPTS } = await import('../backend/trpc/routes/reservation');

  const listings = await db.select().from(schema.listings).where(eq(schema.listings.status, 'active')).limit(4);
  const [spot] = await db.select().from(schema.meetupSpots).limit(1);
  const sellerOf = async (listingId: string) => {
    const [l] = await db.select().from(schema.listings).where(eq(schema.listings.id, listingId));
    const [seller] = await db.select().from(schema.users).where(eq(schema.users.id, l!.sellerId));
    const [buyer] = await db.select().from(schema.users).where(and(ne(schema.users.id, l!.sellerId))).limit(1);
    return { listing: l!, seller: seller!, buyer: buyer! };
  };
  const meetup = async (i: number, code: string) => {
    const { listing, seller, buyer } = await sellerOf(listings[i]!.id);
    const [res] = await db
      .insert(schema.reservations)
      .values({
        listingId: listing.id,
        buyerId: buyer.id,
        sellerId: seller.id,
        status: 'accepted',
        spotId: spot!.id,
        startsAt: new Date(Date.now() + 2 * 60 * 60_000),
        proposedById: seller.id,
        priceCents: listing.priceCents,
        handoffCode: code,
      })
      .returning();
    return { res: res!, sellerApi: appRouter.createCaller({ db, user: seller }) };
  };
  const row = async (id: string) => (await db.select().from(schema.reservations).where(eq(schema.reservations.id, id)))[0]!;
  const wrong = (code: string, n: number) => String((Number(code) + 1 + n) % 10_000).padStart(4, '0');

  // 1. Five wrong tries change the code and pause entry.
  {
    const { res, sellerApi } = await meetup(0, '4321');
    const first = await outcome(sellerApi.reservation.confirmHandoff({ id: res.id, code: wrong('4321', 0) }));
    check('a wrong code is refused', first === 'BAD_REQUEST', first);
    const rest: string[] = [];
    for (let n = 1; n < HANDOFF_MAX_ATTEMPTS; n++) {
      rest.push(await outcome(sellerApi.reservation.confirmHandoff({ id: res.id, code: wrong('4321', n) })));
    }
    check('the 5th wrong try pauses entry', rest.at(-1) === 'TOO_MANY_REQUESTS', rest.join(','));
    const after = await row(res.id);
    check('the buyer gets a new code', after.handoffCode !== '4321' && /^\d{4}$/.test(after.handoffCode ?? ''), `code=${after.handoffCode}`);
    check('the counter restarts for the new code', after.handoffAttempts === 0, `attempts=${after.handoffAttempts}`);
    const old = await outcome(sellerApi.reservation.confirmHandoff({ id: res.id, code: '4321' }));
    check('the old code no longer works', old !== 'OK', old);
    const early = await outcome(sellerApi.reservation.confirmHandoff({ id: res.id, code: after.handoffCode! }));
    check('even the new code waits for the pause to end', early === 'TOO_MANY_REQUESTS', early);
    await db.update(schema.reservations).set({ handoffLockedUntil: new Date(Date.now() - 1000) }).where(eq(schema.reservations.id, res.id));
    const later = await outcome(sellerApi.reservation.confirmHandoff({ id: res.id, code: after.handoffCode! }));
    check('after the pause, the new code works', later === 'OK', later);
  }

  // 2. Concurrent guesses can't share a count.
  {
    const { res, sellerApi } = await meetup(1, '8642');
    const guesses = Array.from({ length: 40 }, (_, n) => wrong('8642', n));
    const results = await Promise.all(guesses.map((code) => outcome(sellerApi.reservation.confirmHandoff({ id: res.id, code }))));
    const compared = results.filter((r) => r === 'BAD_REQUEST').length + (results.includes('TOO_MANY_REQUESTS') ? 1 : 0);
    check('40 concurrent guesses: at most 5 are checked', compared <= HANDOFF_MAX_ATTEMPTS, `${compared} checked`);
    check('none of them completes the handoff', !results.includes('OK'), results.filter((r) => r === 'OK').length + ' OK');
    const after = await row(res.id);
    check('the burst changes the code', after.handoffCode !== '8642', `code=${after.handoffCode}`);
  }

  // 3. A few typos, then the right code: it works and gives its try back.
  {
    const { res, sellerApi } = await meetup(2, '1357');
    for (let n = 0; n < 3; n++) await outcome(sellerApi.reservation.confirmHandoff({ id: res.id, code: wrong('1357', n) }));
    const right = await outcome(sellerApi.reservation.confirmHandoff({ id: res.id, code: '1357' }));
    check('after 3 typos the right code works', right === 'OK', right);
    const after = await row(res.id);
    check('the right code gives its try back', after.handoffAttempts === 3, `attempts=${after.handoffAttempts}`);
    check('the seller is marked confirmed', after.sellerConfirmedAt !== null);
  }

  await pglite?.close?.();
  fs.rmSync(tempRoot, { recursive: true, force: true });
  console.log(`\n${passes} passed, ${failures} failed`);
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
