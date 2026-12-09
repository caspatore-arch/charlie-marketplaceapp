/**
 * App Review sign-in (backend/auth/app-review.ts): one account that signs in
 * with a fixed code so Apple's reviewer can get in. Checked against a
 * throwaway PGlite seeded with the demo data.
 *
 *   npx tsx scripts/app-review-check.ts
 *
 * Covers: off unless both settings are valid; when on, no code is issued or
 * emailed, the fixed code signs in, the account is not campus-verified (even
 * on a campus domain) but can post, an emailed-style code is not accepted for
 * that address, five wrong codes lock it for an hour, it is refused if listed
 * as staff or a moderator, and other addresses behave exactly as before.
 * Modules load with `await import(...)` after the env block (see save-check).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dibbs-appreview-'));
process.env.PGLITE_DIR = path.join(tempRoot, 'pg');
process.env.UPLOADS_DIR = path.join(tempRoot, 'uploads');
process.env.DATABASE_URL = '';
process.env.NODE_ENV = 'test';
process.env.EMAIL_MODE = 'simulated';
process.env.SMS_MODE = 'simulated';
process.env.MODERATOR_USER_IDS = '';
process.env.DIBBS_STAFF_USER_IDS = '';
process.env.DIBBS_STAFF_EMAILS = '';
delete process.env.APP_REVIEW_EMAIL;
delete process.env.APP_REVIEW_CODE;

let passes = 0;
let failures = 0;
function check(label: string, condition: boolean, detail = ''): void {
  if (condition) passes += 1;
  else failures += 1;
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`);
}
async function rejects(label: string, fn: () => Promise<unknown>, code: string, msg?: RegExp) {
  try {
    await fn();
    check(label, false, 'did not throw');
  } catch (e) {
    const err = e as { code?: string; message?: string };
    check(label, err.code === code && (!msg || msg.test(err.message ?? '')), `got ${err.code}: ${err.message}`);
  }
}

async function main() {
  const { seed } = await import('../backend/db/seed');
  await seed();
  const { and, desc, eq, isNull } = await import('drizzle-orm');
  const { db, pglite } = await import('../backend/db/client');
  const schema = await import('../backend/db/schema');
  const { appRouter } = await import('../backend/trpc/app-router');
  const { userFromAuthHeader } = await import('../backend/trpc/create-context');
  const { SimulatedEmailProvider, setEmailProviderForTests } = await import('../backend/email/provider');
  const { env } = await import('../backend/env');
  const { REVIEW_MAX_FAILURES, resetReviewLockForTests } = await import('../backend/auth/app-review');

  setEmailProviderForTests(new SimulatedEmailProvider());

  const anon = appRouter.createCaller({ db, user: null });
  const callerFor = async (token: string) =>
    appRouter.createCaller({ db, user: await userFromAuthHeader(`Bearer ${token}`) });
  const codesFor = (email: string) =>
    db.select().from(schema.emailCodes).where(eq(schema.emailCodes.email, email));
  const latestCode = async (email: string) => {
    const [row] = await db
      .select()
      .from(schema.emailCodes)
      .where(and(eq(schema.emailCodes.email, email), isNull(schema.emailCodes.consumedAt)))
      .orderBy(desc(schema.emailCodes.expiresAt))
      .limit(1);
    return row?.code ?? '';
  };

  // A campus domain on purpose: the review address must not become campus-verified.
  const REVIEW = 'app.review@demo.campus.test';
  const CODE = '480915';

  // --- off by default
  check('off when nothing is set', env.appReview === null);
  process.env.APP_REVIEW_EMAIL = REVIEW;
  check('off with an email but no code', env.appReview === null);
  process.env.APP_REVIEW_CODE = '12345';
  check('off when the code is not six digits', env.appReview === null);
  process.env.APP_REVIEW_CODE = 'abcdef';
  check('off when the code is not digits', env.appReview === null);
  process.env.APP_REVIEW_CODE = CODE;
  process.env.APP_REVIEW_EMAIL = 'not-an-email';
  check('off when the email is malformed', env.appReview === null);

  delete process.env.APP_REVIEW_EMAIL;
  await rejects(
    'while off, the fixed code does not sign that address in',
    () => anon.auth.verifyCode({ email: REVIEW, code: CODE }),
    'BAD_REQUEST',
  );

  // --- on
  process.env.APP_REVIEW_EMAIL = `  ${REVIEW.toUpperCase()}  `;
  check('on when both are valid (email trimmed and lowercased)', env.appReview?.email === REVIEW && env.appReview?.code === CODE);

  const sent = await anon.auth.requestCode({ email: REVIEW });
  check('requesting a code succeeds and reports a real send path', sent.ok === true && sent.simulated === false);
  check('no code is stored for the review address', (await codesFor(REVIEW)).length === 0);

  await rejects('a wrong code is refused', () => anon.auth.verifyCode({ email: REVIEW, code: '000000' }), 'BAD_REQUEST');

  const first = await anon.auth.verifyCode({ email: REVIEW, code: CODE, displayName: 'App Review' });
  check('the fixed code signs in and creates the account', !!first.token && first.isNewAccount === true);
  check('the review account is NOT campus-verified, even on a campus domain', first.user.campusEmailVerifiedAt == null);
  const me = await (await callerFor(first.token)).auth.me();
  check('the review account can post (email_verified, not campus_verified)', me.canPost === true && me.postingStatus === 'email_verified', `got ${me.postingStatus}`);

  const again = await anon.auth.verifyCode({ email: REVIEW, code: CODE });
  check('signing in again reuses the account', again.isNewAccount === false && again.user.id === first.user.id);
  check('still not campus-verified on a later sign-in', again.user.campusEmailVerifiedAt == null);

  // An emailed-style code must not work for this address.
  await db.insert(schema.emailCodes).values({ email: REVIEW, code: '111111', expiresAt: new Date(Date.now() + 600_000) });
  await rejects(
    'a stored emailed-style code is not accepted for the review address',
    () => anon.auth.verifyCode({ email: REVIEW, code: '111111' }),
    'BAD_REQUEST',
  );

  // --- other addresses are unaffected
  const other = 'someone.else@gmail.com';
  await rejects('the fixed code does not work for another address', () => anon.auth.verifyCode({ email: other, code: CODE }), 'BAD_REQUEST');
  const otherSent = await anon.auth.requestCode({ email: other });
  check('another address still gets an emailed code', otherSent.ok === true && (await codesFor(other)).length === 1);
  const otherIn = await anon.auth.verifyCode({ email: other, code: await latestCode(other) });
  check('another address still signs in with its emailed code', !!otherIn.token);

  // --- lock after repeated wrong codes
  resetReviewLockForTests();
  for (let i = 0; i < REVIEW_MAX_FAILURES; i += 1) {
    await rejects(`wrong code ${i + 1} is refused`, () => anon.auth.verifyCode({ email: REVIEW, code: '999999' }), 'BAD_REQUEST');
  }
  await rejects(
    'after five wrong codes even the right code is refused',
    () => anon.auth.verifyCode({ email: REVIEW, code: CODE }),
    'TOO_MANY_REQUESTS',
  );
  resetReviewLockForTests();
  const unlocked = await anon.auth.verifyCode({ email: REVIEW, code: CODE });
  check('once the lock clears the right code works again', !!unlocked.token);

  // --- never staff or a moderator
  process.env.DIBBS_STAFF_EMAILS = REVIEW;
  await rejects('refused if the address is in DIBBS_STAFF_EMAILS', () => anon.auth.verifyCode({ email: REVIEW, code: CODE }), 'FORBIDDEN');
  process.env.DIBBS_STAFF_EMAILS = '';
  process.env.DIBBS_STAFF_USER_IDS = first.user.id;
  await rejects('refused if the account is in DIBBS_STAFF_USER_IDS', () => anon.auth.verifyCode({ email: REVIEW, code: CODE }), 'FORBIDDEN');
  process.env.DIBBS_STAFF_USER_IDS = '';
  process.env.MODERATOR_USER_IDS = first.user.id;
  await rejects('refused if the account is in MODERATOR_USER_IDS', () => anon.auth.verifyCode({ email: REVIEW, code: CODE }), 'FORBIDDEN');
  process.env.MODERATOR_USER_IDS = '';
  resetReviewLockForTests();
  const cleared = await anon.auth.verifyCode({ email: REVIEW, code: CODE });
  check('works again once it is on no staff or moderator list', !!cleared.token);

  // --- turning it off again
  delete process.env.APP_REVIEW_CODE;
  await rejects('once the settings are removed the fixed code stops working', () => anon.auth.verifyCode({ email: REVIEW, code: CODE }), 'BAD_REQUEST');

  console.log(`\n${passes} passed, ${failures} failed`);
  await pglite?.close();
  fs.rmSync(tempRoot, { recursive: true, force: true });
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
