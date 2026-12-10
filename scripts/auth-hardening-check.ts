/**
 * Sign-in codes can't be guessed: regression checks for the 2026-12-09
 * security audit. Runs against a throwaway PGlite seeded with the demo data.
 *
 *   npx tsx scripts/auth-hardening-check.ts
 *
 * Covers: an emailed code burns after 5 wrong tries, also when the tries
 * arrive at the same moment (the old read-then-write counter let concurrent
 * guesses share one count); the right code works once and only once; a phone
 * code's counter holds under concurrent guesses; and the HTTP API refuses a
 * batched tRPC request (`/api/trpc/a,b?batch=1`), which used to run many
 * guesses under one request and past the per-procedure limiters.
 * Modules load with `await import(...)` after the env block (see save-check).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dibbs-authhard-'));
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
async function codeOf(fn: () => Promise<unknown>): Promise<string> {
  try {
    await fn();
    return 'OK';
  } catch (e) {
    return (e as { code?: string }).code ?? 'ERROR';
  }
}

async function main() {
  const { seed } = await import('../backend/db/seed');
  await seed();
  const { and, desc, eq, isNull } = await import('drizzle-orm');
  const { db, pglite } = await import('../backend/db/client');
  const schema = await import('../backend/db/schema');
  const { appRouter } = await import('../backend/trpc/app-router');
  const { hashPhoneCode } = await import('../backend/auth/accounts');
  const { SimulatedEmailProvider, setEmailProviderForTests } = await import('../backend/email/provider');
  setEmailProviderForTests(new SimulatedEmailProvider());

  const anon = appRouter.createCaller({ db, user: null });
  const liveCode = async (email: string) => {
    const [row] = await db
      .select()
      .from(schema.emailCodes)
      .where(and(eq(schema.emailCodes.email, email), isNull(schema.emailCodes.consumedAt)))
      .orderBy(desc(schema.emailCodes.expiresAt))
      .limit(1);
    return row;
  };
  const wrongFor = (code: string) => (code === '000000' ? '111111' : '000000');

  // 1. Sequential wrong guesses burn the emailed code.
  {
    const email = 'guess-seq@arizona.edu';
    await anon.auth.requestCode({ email });
    const row = await liveCode(email);
    const good = row!.code;
    for (let i = 0; i < 5; i++) await codeOf(() => anon.auth.verifyCode({ email, code: wrongFor(good) }));
    const after = await codeOf(() => anon.auth.verifyCode({ email, code: good }));
    check('email: the right code is refused after 5 wrong tries', after === 'BAD_REQUEST', `got ${after}`);
    const [stored] = await db.select().from(schema.emailCodes).where(eq(schema.emailCodes.id, row!.id));
    check('email: the code is burned (consumed) after 5 wrong tries', stored!.consumedAt !== null);
  }

  // 2. Concurrent wrong guesses can't share one count.
  {
    const email = 'guess-par@arizona.edu';
    await anon.auth.requestCode({ email });
    const row = await liveCode(email);
    const good = row!.code;
    const guesses = Array.from({ length: 40 }, (_, i) => String(i).padStart(6, '0')).filter((c) => c !== good);
    await Promise.all(guesses.map((code) => codeOf(() => anon.auth.verifyCode({ email, code }))));
    const [stored] = await db.select().from(schema.emailCodes).where(eq(schema.emailCodes.id, row!.id));
    check('email: 40 concurrent guesses count at most 5 tries', stored!.attempts <= 5, `attempts=${stored!.attempts}`);
    const after = await codeOf(() => anon.auth.verifyCode({ email, code: good }));
    check('email: the right code is refused after a concurrent burst', after === 'BAD_REQUEST', `got ${after}`);
  }

  // 3. The right code signs in once, and only once.
  {
    const email = 'right-once@arizona.edu';
    await anon.auth.requestCode({ email });
    const good = (await liveCode(email))!.code;
    await codeOf(() => anon.auth.verifyCode({ email, code: wrongFor(good) }));
    const first = await anon.auth.verifyCode({ email, code: good }).then(
      (r) => ('token' in r && r.token ? 'OK' : 'NO_TOKEN'),
      (e: { code?: string }) => e.code ?? 'ERROR',
    );
    check('email: the right code still works after one wrong try', first === 'OK', `got ${first}`);
    const again = await codeOf(() => anon.auth.verifyCode({ email, code: good }));
    check('email: a used code can not be used again', again === 'BAD_REQUEST', `got ${again}`);
  }

  // 4. Phone code counter under concurrent guesses.
  {
    const phone = '+15205550199';
    const good = '424242';
    const [row] = await db
      .insert(schema.phoneCodes)
      .values({
        phone,
        codeHash: hashPhoneCode(phone, good),
        purpose: 'sign_in',
        expiresAt: new Date(Date.now() + 10 * 60_000),
      })
      .returning();
    const guesses = Array.from({ length: 40 }, (_, i) => String(i).padStart(6, '0'));
    await Promise.all(guesses.map((code) => codeOf(() => anon.auth.verifyPhoneCode({ phone, code }))));
    const [stored] = await db.select().from(schema.phoneCodes).where(eq(schema.phoneCodes.id, row!.id));
    check('phone: 40 concurrent guesses count at most 5 tries', stored!.attempts <= 5, `attempts=${stored!.attempts}`);
    check('phone: the code is burned after the burst', stored!.consumedAt !== null);
    const after = await codeOf(() => anon.auth.verifyPhoneCode({ phone, code: good }));
    check('phone: the right code is refused after the burst', after === 'BAD_REQUEST', `got ${after}`);
  }

  // 5. The HTTP API refuses batched tRPC calls.
  {
    const { default: app } = await import('../backend/hono');
    const body = JSON.stringify({
      0: { email: 'batch@arizona.edu', code: '000000' },
      1: { email: 'batch@arizona.edu', code: '000001' },
    });
    const res = await app.request('/api/trpc/auth.verifyCode,auth.verifyCode?batch=1', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.9' },
      body,
    });
    const text = await res.text();
    check('http: a batched request is refused', res.status >= 400 && !/"result"/.test(text), `status ${res.status}`);
  }

  const { userFromAuthHeader } = await import('../backend/trpc/create-context');
  const [campus] = await db.select().from(schema.campuses).limit(1);
  const insertPhoneCode = async (phone: string, good: string) => {
    const [row] = await db
      .insert(schema.phoneCodes)
      .values({ phone, codeHash: hashPhoneCode(phone, good), purpose: 'sign_in', expiresAt: new Date(Date.now() + 10 * 60_000) })
      .returning();
    return row!;
  };
  const outcome = (p: Promise<unknown>) =>
    p.then(
      () => 'OK',
      (e: { code?: string }) => e.code ?? 'ERROR',
    );

  // 6. A new phone user who mistyped 4 times still gets in. New accounts send
  //    the right code twice (needs_profile, then with the profile).
  {
    const phone = '+15205550177';
    const good = '135791';
    await insertPhoneCode(phone, good);
    for (let i = 0; i < 4; i++) await codeOf(() => anon.auth.verifyPhoneCode({ phone, code: '000000' }));
    const first = await anon.auth.verifyPhoneCode({ phone, code: good }).then(
      (r) => r.status,
      (e: { code?: string }) => e.code ?? 'ERROR',
    );
    check('phone: after 4 wrong tries the right code asks for a profile', first === 'needs_profile', `got ${first}`);
    const second = await anon.auth
      .verifyPhoneCode({ phone, code: good, displayName: 'Typo Tester', campusId: campus!.id })
      .then(
        (r) => r.status,
        (e: { code?: string }) => e.code ?? 'ERROR',
      );
    check('phone: ...and the profile step then signs in', second === 'signed_in', `got ${second}`);
  }

  // 7. A double-submitted right phone code signs in once, with no server error.
  {
    const phone = '+15205550166';
    const good = '246802';
    await insertPhoneCode(phone, good);
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        outcome(anon.auth.verifyPhoneCode({ phone, code: good, displayName: 'Double Tap', campusId: campus!.id })),
      ),
    );
    const ok = results.filter((r) => r === 'OK').length;
    check('phone: 5 simultaneous right codes give exactly one sign-in', ok === 1, results.join(','));
    check('phone: none of them is a server error', !results.includes('INTERNAL_SERVER_ERROR') && !results.includes('ERROR'), results.join(','));
  }

  // 8. A double-submitted email link merges an empty account only once.
  {
    const email = 'merge-once@arizona.edu';
    await anon.auth.requestCode({ email });
    await anon.auth.verifyCode({ email, code: (await liveCode(email))!.code }); // empty email account exists
    const phone = '+15205550155';
    await insertPhoneCode(phone, '112233');
    const signed = await anon.auth.verifyPhoneCode({ phone, code: '112233', displayName: 'Phone Person', campusId: campus!.id });
    const token = signed.status === 'signed_in' ? signed.token : '';
    const me = appRouter.createCaller({ db, user: await userFromAuthHeader(`Bearer ${token}`) });
    // Written directly: requestEmailLinkCode would hit the 30-second resend wait.
    const good = '975310';
    await db.insert(schema.emailCodes).values({ email, code: good, expiresAt: new Date(Date.now() + 10 * 60_000) });
    const results = await Promise.all(Array.from({ length: 5 }, () => outcome(me.auth.confirmEmailLink({ email, code: good }))));
    const ok = results.filter((r) => r === 'OK').length;
    check('email link: 5 simultaneous submits succeed exactly once', ok === 1, results.join(','));
    check('email link: none of them is a server error', !results.includes('INTERNAL_SERVER_ERROR') && !results.includes('ERROR'), results.join(','));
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
