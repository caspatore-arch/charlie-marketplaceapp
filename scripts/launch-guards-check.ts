/**
 * Launch guards, checked against a throwaway PGlite seeded with the demo data.
 *
 *   npm run test:launch-guards
 *
 * Covers: DEV_LOGIN can't be used in production (the server refuses to start,
 * and the shortcut and the fake Stripe hooks stay closed even if the variable
 * slips in later); a listing photo has to be one this server stored; an upload
 * is judged by its bytes, gets a name we generate and is served with nosniff;
 * and the app's request timeout.
 * Modules load with `await import(...)` after the env block (see save-check).
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dibbs-guards-'));
process.env.PGLITE_DIR = path.join(tempRoot, 'pg');
process.env.UPLOADS_DIR = path.join(tempRoot, 'uploads');
process.env.DATABASE_URL = '';
process.env.NODE_ENV = 'development';
process.env.DEV_LOGIN = '1';
process.env.PAYMENTS_MODE = 'simulated';
process.env.EMAIL_MODE = 'simulated';
process.env.SMS_MODE = 'simulated';
process.env.LISTING_AI_MODE = 'simulated';
process.env.S3_BUCKET = '';
process.env.S3_PUBLIC_BASE_URL = '';

const MAYA_ID = '00000000-0000-4000-8000-000000000001';
const SPOT_UNION = '00000000-0000-4000-8000-000000000011';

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

/** Loads backend/env.ts in a fresh process, which is what server start does first. */
function startsWith(nodeEnv: 'development' | 'production', devLogin: string) {
  const run = spawnSync(process.execPath, ['--import', 'tsx', path.resolve('backend/env.ts')], {
    env: { ...process.env, NODE_ENV: nodeEnv, DEV_LOGIN: devLogin },
    encoding: 'utf8',
  });
  return { ok: run.status === 0, stderr: run.stderr };
}

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
const WEBP = Buffer.concat([Buffer.from('RIFF\0\0\0\0WEBP', 'latin1'), Buffer.alloc(32)]);
const HEIC = Buffer.concat([Buffer.from('\0\0\0\x18ftypheic', 'latin1'), Buffer.alloc(32)]);
const HTML = Buffer.from('<!doctype html><script>alert(1)</script>');
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

async function main() {
  const { seed } = await import('../backend/db/seed');
  await seed();
  const { eq } = await import('drizzle-orm');
  const { db, pglite } = await import('../backend/db/client');
  const schema = await import('../backend/db/schema');
  const { appRouter } = await import('../backend/trpc/app-router');
  const { app } = await import('../backend/hono');
  const { simulateHookAllowed, processSimulatedEvent } = await import('../backend/stripe/webhook');

  const anon = appRouter.createCaller({ db, user: null });
  const [mayaRow] = await db.select().from(schema.users).where(eq(schema.users.id, MAYA_ID));
  const maya = appRouter.createCaller({ db, user: mayaRow! });
  const { token } = await anon.auth.devSignIn({ userId: MAYA_ID });

  /* ----------------------------------------------------- production guards */

  const prodDev = startsWith('production', '1');
  check('the server refuses to start with DEV_LOGIN=1 in production', !prodDev.ok && /DEV_LOGIN/.test(prodDev.stderr));
  check('it starts in production with DEV_LOGIN off', startsWith('production', '0').ok);
  check('it starts in development with DEV_LOGIN=1', startsWith('development', '1').ok);

  const post = (route: string, headers: Record<string, string> = {}) =>
    app.request(route, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: '{}' });
  const signed = { 'stripe-signature': 'sig_simulated' };

  check('development: the fake payment hook is reachable', (await post('/api/stripe/simulated-test-event')).status !== 404);
  check('development: the simulated webhook is reachable', (await post('/api/stripe/webhook', signed)).status !== 404);

  process.env.NODE_ENV = 'production'; // DEV_LOGIN is still 1
  const devSignIn = await codeOf(() => anon.auth.devSignIn({ userId: MAYA_ID }));
  check('production: dev sign-in is refused even with DEV_LOGIN=1', devSignIn === 'FORBIDDEN', `got ${devSignIn}`);
  check('production: simulateHookAllowed() is false', simulateHookAllowed() === false);
  const hook = await post('/api/stripe/simulated-test-event');
  check('production: the fake payment hook returns 404', hook.status === 404, String(hook.status));
  const webhook = await post('/api/stripe/webhook', signed);
  check('production: the simulated webhook returns 404', webhook.status === 404, String(webhook.status));
  const direct = await processSimulatedEvent(db, { type: 'account.updated', accountId: 'acct_x' });
  check('production: calling the hook directly is refused', direct.status === 403, String(direct.status));
  process.env.NODE_ENV = 'development';

  /* ------------------------------------------------------ listing photos */

  const HOUR = 3_600_000;
  const createWith = (photoUrl: string) =>
    maya.listing.create({
      title: 'Guard check lamp',
      category: 'dorm',
      condition: 'good',
      priceCents: 2500,
      saleType: 'fixed',
      isSellToday: false,
      photoUrls: [photoUrl],
      spotIds: [SPOT_UNION],
      windows: [{ startsAt: new Date(Date.now() + HOUR), endsAt: new Date(Date.now() + 3 * HOUR) }],
    });

  const listing = await createWith('/api/uploads/demo-lamp.svg');
  check('a photo this server stored is accepted', listing.photos[0]?.url === '/api/uploads/demo-lamp.svg');

  const foreign = [
    'https://evil.example/pixel.png',
    'https://api.trydibbs.com/api/uploads/x.jpg',
    '//evil.example/api/uploads/x.jpg',
    'data:image/png;base64,AAAA',
    'javascript:alert(1)',
    '/api/uploads/../health',
    '/api/uploads/%2e%2e',
    '/api/uploads/a/b.jpg',
    '/api/uploads/x.jpg?next=https://evil.example',
    '/api/uploads/x.jpg\n',
    '/api/uploads/',
    '/api/private-media/x.jpg',
  ];
  for (const url of foreign) {
    const got = await codeOf(() => createWith(url));
    check(`create refuses ${JSON.stringify(url)}`, got === 'BAD_REQUEST', `got ${got}`);
  }
  const onUpdate = await codeOf(() => maya.listing.update({ id: listing.id, photoUrls: [foreign[0]!] }));
  check('update refuses a foreign photo', onUpdate === 'BAD_REQUEST', `got ${onUpdate}`);
  const onDraft = await codeOf(() => maya.listing.draftFromPhotos({ photoUrls: [foreign[0]!] }));
  check('autofill refuses a foreign photo', onDraft === 'BAD_REQUEST', `got ${onDraft}`);

  process.env.S3_PUBLIC_BASE_URL = 'https://img.dibbs.test';
  const fromBucket = await codeOf(() => createWith('https://img.dibbs.test/abc-123.jpg'));
  check('a photo under S3_PUBLIC_BASE_URL is accepted', fromBucket === 'OK', `got ${fromBucket}`);
  for (const url of [
    'https://img.dibbs.test.evil.example/abc.jpg',
    'https://img.dibbs.test@evil.example/abc.jpg',
    'https://img.dibbs.test/../abc.jpg',
    'https://img.dibbs.test/nested/abc.jpg',
  ]) {
    const got = await codeOf(() => createWith(url));
    check(`create refuses the look-alike ${url}`, got === 'BAD_REQUEST', `got ${got}`);
  }
  process.env.S3_PUBLIC_BASE_URL = '';

  /* ------------------------------------------------------------- uploads */

  const upload = async (bytes: Buffer, type: string, name: string) => {
    const form = new FormData();
    form.append('file', new File([new Uint8Array(bytes)], name, { type }));
    const res = await app.request('/api/uploads', {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      body: form,
    });
    const body = (await res.json()) as { url?: string; error?: string };
    return { status: res.status, url: body.url ?? '' };
  };

  const html = await upload(HTML, 'image/jpeg', 'page.jpg');
  check('HTML declared as a JPEG is refused', html.status === 415, String(html.status));
  const svg = await upload(SVG, 'image/png', 'art.png');
  check('SVG declared as a PNG is refused', svg.status === 415, String(svg.status));

  for (const [bytes, type, ext] of [
    [JPEG, 'image/jpeg', '.jpg'],
    [PNG, 'image/png', '.png'],
    [WEBP, 'image/webp', '.webp'],
    [HEIC, 'image/heic', '.heic'],
  ] as const) {
    const res = await upload(bytes, type, `photo${ext}`);
    check(`a real ${type} is accepted`, res.status === 200 && res.url.endsWith(ext), `${res.status} ${res.url}`);
  }

  // The app guesses the type from the file name, so an honest photo can arrive
  // mislabeled (an Android .webp is declared image/jpeg).
  const mislabeled = await upload(WEBP, 'image/jpeg', 'photo.webp');
  check(
    'a mislabeled photo is stored as what its bytes say',
    mislabeled.status === 200 && mislabeled.url.endsWith('.webp'),
    `${mislabeled.status} ${mislabeled.url}`,
  );

  const named = await upload(JPEG, 'image/jpeg', 'demo-lamp.jpg');
  check(
    'an upload can not choose its stored name',
    named.status === 200 && !named.url.includes('demo-lamp'),
    named.url,
  );
  const ownUpload = await codeOf(() => createWith(named.url));
  check('a freshly uploaded photo can be listed', ownUpload === 'OK', `got ${ownUpload}`);

  for (const url of [named.url, '/api/uploads/demo-lamp.svg']) {
    const res = await app.request(url);
    check(`${path.extname(url)} is served with nosniff`, res.headers.get('x-content-type-options') === 'nosniff');
    check(
      `${path.extname(url)} is sandboxed if opened directly`,
      (res.headers.get('content-security-policy') ?? '').includes('sandbox'),
    );
  }

  /* ----------------------------------------------------- request timeout */

  const { fetchWithTimeout, RequestTimeoutError } = await import('../lib/fetch-with-timeout');
  /** A server that never answers; settles only when the request is aborted. */
  const hangs: typeof fetch = (_input, init) =>
    new Promise((_resolve, reject) => {
      const abort = () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      if (init?.signal?.aborted) abort();
      else init?.signal?.addEventListener('abort', abort);
    });
  const nameOf = (p: Promise<unknown>) =>
    p.then(
      () => 'resolved',
      (e: Error) => (e instanceof RequestTimeoutError ? 'timeout' : e.name),
    );

  const timedOut = await nameOf(fetchWithTimeout('http://x', undefined, 20, hangs));
  check('a request that never answers times out', timedOut === 'timeout', timedOut);
  const caller = new AbortController();
  const pending = nameOf(fetchWithTimeout('http://x', { signal: caller.signal }, 5_000, hangs));
  caller.abort();
  const cancelled = await pending;
  check('a request the caller cancels stays a cancel', cancelled === 'AbortError', cancelled);
  const already = await nameOf(fetchWithTimeout('http://x', { signal: caller.signal }, 5_000, hangs));
  check('an already cancelled request is not sent on', already === 'AbortError', already);
  const answered = await fetchWithTimeout('http://x', undefined, 5_000, async () => new Response('ok'));
  check('a request that answers comes back untouched', (await answered.text()) === 'ok');

  await pglite?.close();
  fs.rmSync(tempRoot, { recursive: true, force: true });
  console.log(`\n${passes} passed, ${failures} failed`);
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
