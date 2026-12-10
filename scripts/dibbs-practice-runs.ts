/**
 * Practice runs of "Get a Dibbs offer": three practice students and one staff
 * account sign up the way a real person does and each run the workflow end to
 * end, over HTTP through the real Hono app (tRPC + superjson, bearer tokens,
 * multipart uploads). Throwaway PGlite; never touches a hosted database.
 *
 *   npx tsx scripts/dibbs-practice-runs.ts
 *
 * Env first, then `await import(...)` for backend modules (see archive-check).
 * Only two things happen in-process: reading the sign-in code from the
 * email_codes table (standing in for the student reading their inbox) and a
 * few read-only DB lookups to confirm internal state (hold flag, queue rows).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

process.env.PGLITE_DIR = 'backend/data/dibbs-practice-pg';
process.env.DATABASE_URL = ''; // never touch a hosted database
process.env.NODE_ENV = 'test';
process.env.PRIVATE_UPLOADS_DIR = 'backend/data/dibbs-practice-private';
process.env.DIBBS_OFFERS_EMAIL = 'team@example.test';
process.env.EXPO_PUBLIC_WEB_BASE_URL = 'https://dibbs.example.test';
process.env.RATE_LIMIT_UPLOADS_PER_MIN = '1000';
const STAFF_EMAIL = 'dibbs.staff.practice@demo.campus.test';
process.env.DIBBS_STAFF_EMAILS = STAFF_EMAIL;
delete process.env.DIBBS_STAFF_USER_IDS;
delete process.env.EMAIL_MODE; // simulated email
delete process.env.S3_BUCKET;
delete process.env.S3_PRIVATE_BUCKET;
delete process.env.PRIVATE_MEDIA_SECRET;
fs.rmSync(path.resolve(process.env.PGLITE_DIR), { recursive: true, force: true });
fs.rmSync(path.resolve(process.env.PRIVATE_UPLOADS_DIR), { recursive: true, force: true });

const CAMPUS_ID = '00000000-0000-4000-8000-0000000001aa';
const SPOT_UNION = '00000000-0000-4000-8000-0000000001b1';
const SPOT_LIBRARY = '00000000-0000-4000-8000-0000000001b2';

let passes = 0;
let failures = 0;
const findings: string[] = [];
function check(label: string, ok: boolean, detail = ''): boolean {
  if (ok) passes += 1;
  else {
    failures += 1;
    findings.push(`${label}${detail ? ` — ${detail}` : ''}`);
  }
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}${detail && !ok ? ` — ${detail}` : ''}`);
  return ok;
}
function step(title: string) {
  console.log(`\n=== ${title}`);
}

/* ---------------------------------------------------------- media fixtures */
const jpeg = () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), crypto.randomBytes(64)]);
const png = () => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), crypto.randomBytes(64)]);
function box(type: string, body: Buffer): Buffer {
  const h = Buffer.alloc(8);
  h.writeUInt32BE(8 + body.length, 0);
  h.write(type, 4, 'latin1');
  return Buffer.concat([h, body]);
}
function mp4(durationMs: number): Buffer {
  const ftyp = box('ftyp', Buffer.concat([Buffer.from('isom'), Buffer.alloc(4), Buffer.from('isom')]));
  const body = Buffer.alloc(100);
  body.writeUInt32BE(1000, 12);
  body.writeUInt32BE(durationMs, 16);
  return Buffer.concat([ftyp, box('moov', box('mvhd', body))]);
}

type RpcResult<T = any> = { ok: true; data: T } | { ok: false; code: string; message: string; status: number };

async function main() {
  const { eq } = await import('drizzle-orm');
  const superjson = (await import('superjson')).default;
  const { db } = await import('../backend/db/client');
  const { runMigrations } = await import('../backend/db/migrate');
  const schema = await import('../backend/db/schema');
  const { campuses, meetupSpots, emailCodes, dibbsOfferRequests, dibbsOfferNotifications, users } = schema;
  const { app } = await import('../backend/hono');
  const { dispatchDibbsEmails } = await import('../backend/dibbs/notify');
  const { SimulatedEmailProvider, setEmailProviderForTests } = await import('../backend/email/provider');

  await runMigrations();
  const provider = new SimulatedEmailProvider();
  setEmailProviderForTests(provider);

  /* ---------------------------------------------------- campus fixtures */
  await db.insert(campuses).values({
    id: CAMPUS_ID,
    name: 'Practice University',
    slug: 'practice-u',
    emailDomains: ['demo.campus.test'],
    timezone: 'America/Phoenix',
    isDemo: true,
  });
  for (const [id, name] of [
    [SPOT_UNION, 'Student Union fountain'],
    [SPOT_LIBRARY, 'Library front desk'],
  ] as const) {
    await db.insert(meetupSpots).values({ id, campusId: CAMPUS_ID, name, description: name, lat: 32.2, lng: -110.9, isActive: true, isDemo: true });
  }

  /* ------------------------------------------------------- HTTP helpers */
  const headers = (token: string | null, extra: Record<string, string> = {}) => ({
    ...(token ? { authorization: `Bearer ${token}` } : {}),
    ...extra,
  });
  async function parse(res: Response): Promise<RpcResult> {
    const body: any = await res.json().catch(() => null);
    if (body?.result) return { ok: true, data: superjson.deserialize(body.result.data) };
    const err = body?.error ? superjson.deserialize<any>(body.error) : null;
    return { ok: false, code: err?.data?.code ?? err?.code ?? 'UNKNOWN', message: err?.message ?? JSON.stringify(body)?.slice(0, 200), status: res.status };
  }
  async function query(token: string | null, proc: string, input?: unknown): Promise<RpcResult> {
    let url = `/api/trpc/${proc}`;
    if (input !== undefined) url += `?input=${encodeURIComponent(JSON.stringify(superjson.serialize(input)))}`;
    return parse(await app.request(url, { headers: headers(token) }));
  }
  async function mutate(token: string | null, proc: string, input?: unknown): Promise<RpcResult> {
    const res = await app.request(`/api/trpc/${proc}`, {
      method: 'POST',
      headers: headers(token, { 'content-type': 'application/json' }),
      body: input === undefined ? undefined : JSON.stringify(superjson.serialize(input)),
    });
    return parse(res);
  }
  /** Calls, requires success (a script bug or app bug otherwise). */
  async function ok<T = any>(label: string, r: Promise<RpcResult<T>>): Promise<T | null> {
    const res = await r;
    if (res.ok) {
      check(label, true);
      return res.data as T;
    }
    check(label, false, `${res.code} (${res.status}): ${res.message}`);
    return null;
  }
  async function expectErr(label: string, r: Promise<RpcResult>, code: string) {
    const res = await r;
    check(label, !res.ok && res.code === code, res.ok ? 'call succeeded' : `got ${res.code}: ${res.message}`);
  }
  async function upload(route: '/api/private-media' | '/api/uploads', token: string, bytes: Buffer, type: string, name: string) {
    const form = new FormData();
    form.set('file', new File([new Uint8Array(bytes)], name, { type }));
    const res = await app.request(route, { method: 'POST', headers: headers(token), body: form });
    return { status: res.status, json: (await res.json()) as any };
  }

  /* ------------------------------------------------------------- sign-up */
  type Acct = { name: string; email: string; token: string; id: string };
  async function signUp(name: string, email: string): Promise<Acct | null> {
    const req = await ok(`${name}: requestCode`, mutate(null, 'auth.requestCode', { email }));
    if (!req) return null;
    // Stands in for the student reading the code from their inbox.
    const [row] = await db.select().from(emailCodes).where(eq(emailCodes.email, email));
    if (!check(`${name}: a sign-in code exists for the address`, !!row)) return null;
    const v = await ok<any>(`${name}: verifyCode with display name`, mutate(null, 'auth.verifyCode', { email, code: row!.code, displayName: name }));
    if (!v) return null;
    check(`${name}: new account`, v.isNewAccount === true);
    const me = await ok<any>(`${name}: auth.me`, query(v.token, 'auth.me'));
    check(`${name}: campus-verified (campusEmailVerified)`, !!me && (me.campusEmailVerified === true || !!me.campusEmailVerifiedAt || me.canPost === true), JSON.stringify(me)?.slice(0, 200));
    return { name, email, token: v.token, id: v.user.id };
  }

  step('Sign-up (3 students + 1 staff)');
  const maya = await signUp('Maya Practice', 'maya.practice@demo.campus.test');
  const jordan = await signUp('Jordan Practice', 'jordan.practice@demo.campus.test');
  const sam = await signUp('Sam Practice', 'sam.practice@demo.campus.test');
  const staff = await signUp('Dibbs Staff Practice', STAFF_EMAIL);
  if (!maya || !jordan || !sam || !staff) {
    console.log('\nSign-up failed; cannot continue.');
    summarize([]);
    return;
  }
  const staffAcct: Acct = staff;
  for (const s of [maya, jordan, sam]) {
    const r = await ok<any>(`${s.name}: dibbsStaff.amI`, query(s.token, 'dibbsStaff.amI'));
    check(`${s.name}: amI.isStaff is false`, r?.isStaff === false);
  }
  const amStaff = await ok<any>('Staff: dibbsStaff.amI', query(staffAcct.token, 'dibbsStaff.amI'));
  check('Staff: amI.isStaff is true', amStaff?.isStaff === true);

  /* ---------------------------------------------------------- utilities */
  const HOUR = 3_600_000;
  const DAY = 24 * HOUR;
  /** Next 15-minute grid time at least `ms` from now, as an ISO string. */
  const slotIso = (ms: number) => new Date(Math.ceil((Date.now() + ms) / 900_000) * 900_000).toISOString();

  async function sellerView(a: Acct, id: string) {
    return ok<any>(`${a.name}: dibbsOffer.byId`, query(a.token, 'dibbsOffer.byId', { id }));
  }
  async function staffView(id: string) {
    return ok<any>('Staff: dibbsStaff.byId', query(staffAcct.token, 'dibbsStaff.byId', { id }));
  }
  /** Staff action carrying the current version, like the staff screen does. */
  async function act(id: string, action: Record<string, unknown>, label: string) {
    const cur = await staffView(id);
    if (!cur) return null;
    const out = await ok<any>(`Staff: ${label}`, mutate(staffAcct.token, 'dibbsStaff.act', { id, expectedVersion: cur.version, action }));
    // The background worker runs every 30 s in production; run it right away here.
    await dispatchDibbsEmails(db, new Date(Date.now() + 1000));
    return out;
  }
  const expectStatus = (label: string, d: any, status: string) => check(`${label}: status is ${status}`, d?.status === status, `got ${d?.status}`);
  const timelineKinds = (d: any): string[] => (d?.timeline ?? []).map((t: any) => t.kind);
  const dbRow = async (id: string) => (await db.select().from(dibbsOfferRequests).where(eq(dibbsOfferRequests.id, id)))[0]!;

  const feedHas = async (token: string | null, q: string | undefined, id: string, archived = false) => {
    const r = await query(token, 'listing.feed', { campusId: CAMPUS_ID, q, archived, limit: 50 });
    return r.ok ? (r.data.items as any[]).some((i) => i.id === id) : null;
  };

  /* ============================== RUN 1: MAYA ============================== */
  step('RUN 1 — Maya: private request, estimate, seller-proposed meetup, final offer, completed, payout, close');
  const mayaPhotos = [];
  for (const [i, [bytes, type, name]] of [[jpeg(), 'image/jpeg', 'front.jpg'], [png(), 'image/png', 'back.png']].entries() as any) {
    const up = await upload('/api/private-media', maya.token, bytes, type, name);
    check(`Maya: private photo ${i + 1} upload`, up.status === 200 && !!up.json.id, `${up.status} ${JSON.stringify(up.json)}`);
    mayaPhotos.push(up.json.id);
  }
  const mayaClientId = crypto.randomUUID();
  const mayaReq = await ok<any>('Maya: dibbsOffer.create', mutate(maya.token, 'dibbsOffer.create', {
    clientRequestId: mayaClientId,
    itemName: 'iPhone 14, 128GB',
    condition: 'good',
    specs: 'iPhone 14, 128GB, midnight, unlocked',
    description: 'Battery health 91%, small scratch on the back corner. Comes with the original box.',
    mediaIds: mayaPhotos,
  }));
  if (!mayaReq) return summarize([]);
  const M = mayaReq.id as string;
  expectStatus('Maya', mayaReq, 'submitted');
  check('Maya: request has 2 media items', mayaReq.media?.length === 2, String(mayaReq.media?.length));
  const retry = await ok<any>('Maya: retry with the same clientRequestId returns the same request', mutate(maya.token, 'dibbsOffer.create', {
    clientRequestId: mayaClientId, itemName: 'iPhone 14, 128GB', mediaIds: [],
  }));
  check('Maya: retry is idempotent (same id)', retry?.id === M);
  const mediaGet = await app.request(mayaReq.media[0].url);
  check('Maya: signed media link serves the photo', mediaGet.status === 200, String(mediaGet.status));
  check('Maya: the request is in her list', ((await ok<any[]>('Maya: dibbsOffer.mine', query(maya.token, 'dibbsOffer.mine'))) ?? []).some((r) => r.id === M));

  const q1 = await ok<any[]>('Staff: dibbsStaff.queue (open)', query(staffAcct.token, 'dibbsStaff.queue', { filter: 'open' }));
  check('Staff: Maya\'s request is waiting in the queue', !!q1?.some((r) => r.id === M));
  let st = await act(M, { type: 'start_review' }, 'start_review');
  expectStatus('Maya', st, 'in_review');
  st = await act(M, { type: 'send_estimate', lowCents: 45_000, highCents: 55_000, message: 'Looks good from the photos. Final price after we inspect it in person.' }, 'send_estimate $450-$550');
  expectStatus('Maya', st, 'offered');
  let mv = await sellerView(maya, M);
  check('Maya: sees the $450–$550 estimate', mv?.estimate?.lowCents === 45_000 && mv?.estimate?.highCents === 55_000 && mv?.estimate?.kind === 'range');
  check('Maya: sellerActionNeeded is true', mv?.sellerActionNeeded === true);

  // Seller agrees to meet: proposes a spot and time.
  const mayaStart = slotIso(2 * DAY);
  await expectErr('Maya: meetup at a stale estimateVersion is CONFLICT', mutate(maya.token, 'dibbsOffer.proposeMeetup', { id: M, estimateVersion: mv.estimate.version + 5, spotId: SPOT_UNION, startsAt: mayaStart }), 'CONFLICT');
  await expectErr('Maya: meetup at a non-15-minute time is rejected', mutate(maya.token, 'dibbsOffer.proposeMeetup', { id: M, estimateVersion: mv.estimate.version, spotId: SPOT_UNION, startsAt: new Date(new Date(mayaStart).getTime() + 5 * 60_000).toISOString() }), 'BAD_REQUEST');
  await expectErr('Maya: meetup 10 days out is rejected', mutate(maya.token, 'dibbsOffer.proposeMeetup', { id: M, estimateVersion: mv.estimate.version, spotId: SPOT_UNION, startsAt: slotIso(10 * DAY) }), 'BAD_REQUEST');
  const prop = await ok<any>('Maya: proposeMeetup (Union, in 2 days)', mutate(maya.token, 'dibbsOffer.proposeMeetup', { id: M, estimateVersion: mv.estimate.version, spotId: SPOT_UNION, startsAt: mayaStart }));
  expectStatus('Maya', prop, 'meetup_proposed');
  check('Maya: agreeing to meet did not accept any price', prop?.finalAcceptedCents == null && prop?.finalOffer == null);
  st = await act(M, { type: 'confirm_meetup' }, 'confirm_meetup');
  expectStatus('Maya', st, 'meetup_confirmed');
  await expectErr('Maya: final offer of 0 cents rejected by validation', mutate(staffAcct.token, 'dibbsStaff.act', { id: M, expectedVersion: (await staffView(M)).version, action: { type: 'send_final_offer', amountCents: 0 } }), 'BAD_REQUEST');
  const staleV = (await staffView(M)).version;
  st = await act(M, { type: 'send_final_offer', amountCents: 50_000, message: 'Inspected: matches the description.' }, 'send_final_offer $500');
  expectStatus('Maya', st, 'final_offer');
  await expectErr('Staff: stale expectedVersion is CONFLICT', mutate(staffAcct.token, 'dibbsStaff.act', { id: M, expectedVersion: staleV, action: { type: 'record_completed' } }), 'CONFLICT');
  mv = await sellerView(maya, M);
  check('Maya: sees a $500 final offer', mv?.finalOffer?.cents === 50_000);
  await expectErr('Maya: accepting with the wrong expectedCents is CONFLICT', mutate(maya.token, 'dibbsOffer.respondToFinalOffer', { id: M, finalOfferVersion: mv.finalOffer.version, expectedCents: 49_000, decision: 'accept' }), 'CONFLICT');
  const acc = await ok<any>('Maya: respondToFinalOffer accept $500', mutate(maya.token, 'dibbsOffer.respondToFinalOffer', { id: M, finalOfferVersion: mv.finalOffer.version, expectedCents: 50_000, decision: 'accept' }));
  expectStatus('Maya', acc, 'final_accepted');
  check('Maya: finalAcceptedCents is 50000', acc?.finalAcceptedCents === 50_000);
  st = await act(M, { type: 'record_completed' }, 'record_completed');
  expectStatus('Maya', st, 'completed');
  check('Maya: completing the handoff did not record a payout', st?.payoutStatus === 'not_recorded', st?.payoutStatus);
  st = await act(M, { type: 'record_payout', message: 'Paid $500 by Venmo outside the app (practice run).' }, 'record_payout (outside the app)');
  check('Maya: payoutStatus is recorded_outside_app', st?.payoutStatus === 'recorded_outside_app', st?.payoutStatus);
  // close on an already-completed request: record what the app does.
  const closeRes = await mutate(staffAcct.token, 'dibbsStaff.act', { id: M, expectedVersion: (await staffView(M)).version, action: { type: 'close', outcome: 'other', message: 'Practice run wrap-up' } });
  console.log(`  INFO  close on a completed request -> ${closeRes.ok ? `ok, status ${closeRes.data.status}` : `${closeRes.code}: ${closeRes.message}`}`);
  mv = await sellerView(maya, M);
  const mayaFinalStatus = mv?.status;
  check('Maya: final status is completed (terminal)', mayaFinalStatus === 'completed', `got ${mayaFinalStatus}`);
  const kinds = timelineKinds(mv);
  for (const k of ['estimate_sent', 'agreed_to_meet', 'meetup_confirmed', 'final_offer_sent', 'final_accepted', 'completed']) {
    // Event kind names are the app's; report which ones are missing without failing on naming alone.
    if (!kinds.includes(k)) console.log(`  INFO  timeline has no "${k}" event (kinds: ${kinds.join(', ')})`);
  }
  check('Maya: seller timeline has events from both sides', kinds.length >= 6, kinds.join(', '));
  check('Maya: seller never sees staff names', (mv?.timeline ?? []).every((t: any) => t.actorName == null) && !JSON.stringify(mv).includes(staffAcct.name));
  check('Maya: seller timeline hides internal staff notes', (mv?.timeline ?? []).every((t: any) => !t.internal));
  // Never in public feeds.
  for (const q of [undefined, 'iPhone']) {
    const feeds = [await feedHas(null, q, M), await feedHas(null, q, M, true)];
    check(`Browse feed (anon, q=${q ?? 'none'}, live+archive) never lists the request id`, feeds.every((f) => f === false));
  }
  const allPublic = await query(null, 'listing.feed', { campusId: CAMPUS_ID, q: 'iPhone', limit: 50 });
  check('Browse search "iPhone" finds nothing', allPublic.ok && allPublic.data.items.length === 0, allPublic.ok ? String(allPublic.data.items.length) : (allPublic as any).message);
  const bySeller = await query(null, 'listing.bySeller', { sellerId: maya.id, includeSold: true });
  check('Maya\'s public profile shows no listings from the request', bySeller.ok && (bySeller.data.items ?? bySeller.data).length === 0, JSON.stringify(bySeller).slice(0, 160));

  /* ============================== RUN 2: JORDAN ============================== */
  step('RUN 2 — Jordan: "Do both" (public listing + Dibbs offer), request_info, reply, estimate, declined');
  const pub = await upload('/api/uploads', jordan.token, jpeg(), 'image/jpeg', 'lamp.jpg');
  check('Jordan: public photo upload', pub.status === 200 && !!pub.json.url, `${pub.status}`);
  const listing = await ok<any>('Jordan: listing.create (public, $40)', mutate(jordan.token, 'listing.create', {
    title: 'Mini fridge, 3.2 cu ft',
    description: 'Works great, used one year in the dorm.',
    category: 'dorm',
    condition: 'good',
    priceCents: 4000,
    saleType: 'fixed',
    isSellToday: false,
    photoUrls: [pub.json.url],
    spotIds: [SPOT_UNION, SPOT_LIBRARY],
    windows: [{ startsAt: slotIso(30 * 60_000), endsAt: slotIso(10 * HOUR) }],
  }));
  if (!listing) return summarize([]);
  const L = listing.id as string;
  check('Jordan: listing is in the public feed', (await feedHas(null, undefined, L)) === true);
  const jordanReq = await ok<any>('Jordan: dibbsOffer.create with listingId (Also get a Dibbs offer)', mutate(jordan.token, 'dibbsOffer.create', {
    clientRequestId: crypto.randomUUID(), listingId: L, itemName: 'Mini fridge, 3.2 cu ft', condition: 'good', description: 'Works great, used one year in the dorm.', mediaIds: [],
  }));
  if (!jordanReq) return summarize([]);
  const J = jordanReq.id as string;
  expectStatus('Jordan', jordanReq, 'submitted');
  check('Jordan: request links to the listing', jordanReq.listing?.id === L);
  const fl = await ok<any>('Jordan: dibbsOffer.forListing', query(jordan.token, 'dibbsOffer.forListing', { listingId: L }));
  check('Jordan: forListing returns the request', fl?.id === J || fl?.request?.id === J || (Array.isArray(fl) && fl.some((r: any) => r.id === J)), JSON.stringify(fl)?.slice(0, 120));
  const samFl = await query(sam.token, 'dibbsOffer.forListing', { listingId: L });
  check('Sam: forListing on Jordan\'s listing returns null (owner only)', samFl.ok && samFl.data === null, JSON.stringify(samFl).slice(0, 120));
  const lv = await query(null, 'listing.byId', { id: L });
  check('Public listing detail does not expose the Dibbs request', lv.ok && !JSON.stringify(lv.data).includes(J) && !/dibbs[_ ]?offer/i.test(JSON.stringify(lv.data)));

  st = await act(J, { type: 'request_info', message: 'Does it have a freezer shelf, and how old is it?' }, 'request_info');
  expectStatus('Jordan', st, 'needs_info');
  await expectErr('Jordan: reply with nothing is rejected', mutate(jordan.token, 'dibbsOffer.reply', { id: J, message: '' }), 'BAD_REQUEST');
  const rep = await ok<any>('Jordan: reply with an answer', mutate(jordan.token, 'dibbsOffer.reply', { id: J, message: 'Yes, a small freezer shelf. Bought it in August 2025.' }));
  expectStatus('Jordan', rep, 'submitted');
  st = await act(J, { type: 'send_estimate', lowCents: 2000, highCents: 3000 }, 'send_estimate $20-$30');
  expectStatus('Jordan', st, 'offered');
  let ls = await query(null, 'reservation.slots', { listingId: L });
  check('Jordan: an estimate alone does not hold the listing (slots open)', ls.ok && ls.data.open === true, ls.ok ? String(ls.data.closedReason) : (ls as any).message);
  const jv = await sellerView(jordan, J);
  await expectErr('Jordan: decline with a stale estimateVersion is CONFLICT', mutate(jordan.token, 'dibbsOffer.declineEstimate', { id: J, estimateVersion: jv.estimate.version + 3 }), 'CONFLICT');
  const dec = await ok<any>('Jordan: declineEstimate', mutate(jordan.token, 'dibbsOffer.declineEstimate', { id: J, estimateVersion: jv.estimate.version }));
  expectStatus('Jordan', dec, 'seller_declined');
  check('Jordan: request holds no listing', (await dbRow(J)).holdsListing === false);
  ls = await query(null, 'reservation.slots', { listingId: L });
  check('Jordan: listing still bookable (slots open)', ls.ok && ls.data.open === true && (ls.data.slots as any[]).some((s) => s.available), ls.ok ? `open=${ls.data.open}` : (ls as any).message);
  check('Jordan: listing still in the public feed', (await feedHas(null, undefined, L)) === true);
  const lv2 = await query(null, 'listing.byId', { id: L });
  check('Jordan: listing status is active', lv2.ok && lv2.data.status === 'active', lv2.ok ? lv2.data.status : (lv2 as any).message);
  // A real buyer (Maya) books it.
  const slot = ls.ok ? (ls.data.slots as any[]).find((s) => s.available) : null;
  if (slot) {
    const booked = await ok<any>('Maya (as buyer): reservation.book the listing', mutate(maya.token, 'reservation.book', { listingId: L, spotId: SPOT_UNION, startsAt: new Date(slot.startsAt).toISOString() }));
    check('Maya (as buyer): booking succeeded', !!booked);
  } else check('Jordan: an available slot exists to book', false);

  /* ============================== RUN 3: SAM ============================== */
  step('RUN 3 — Sam: private request with photo + video, estimate, Dibbs-proposed meetup, lower final offer, declined');
  const samPhoto = await upload('/api/private-media', sam.token, jpeg(), 'image/jpeg', 'desk.jpg');
  const samVideo = await upload('/api/private-media', sam.token, mp4(8_000), 'video/mp4', 'demo.mp4');
  check('Sam: photo upload', samPhoto.status === 200 && samPhoto.json.kind === 'image', String(samPhoto.status));
  check('Sam: 8 s video upload reads its length', samVideo.status === 200 && samVideo.json.kind === 'video' && Math.abs((samVideo.json.durationMs ?? 0) - 8000) <= 500, `${samVideo.status} ${samVideo.json.durationMs}`);
  const samReq = await ok<any>('Sam: dibbsOffer.create (photo + video)', mutate(sam.token, 'dibbsOffer.create', {
    clientRequestId: crypto.randomUUID(), itemName: 'Nintendo Switch OLED', condition: 'like_new', specs: 'OLED, white, with dock and 2 Joy-Cons', mediaIds: [samPhoto.json.id, samVideo.json.id],
  }));
  if (!samReq) return summarize([]);
  const S = samReq.id as string;
  check('Sam: request has a photo and a video', samReq.media?.length === 2 && samReq.media.some((m: any) => m.kind === 'video'));
  const vget = await app.request(samReq.media.find((m: any) => m.kind === 'video').url, { headers: { range: 'bytes=0-3' } });
  check('Sam: video link supports Range (206)', vget.status === 206, String(vget.status));
  st = await act(S, { type: 'send_estimate', lowCents: 20_000, highCents: 25_000 }, 'send_estimate $200-$250 (straight from submitted)');
  expectStatus('Sam', st, 'offered');
  // Staff proposes the meetup; Sam accepts.
  const samStart = slotIso(3 * DAY);
  st = await act(S, { type: 'propose_meetup', spotId: SPOT_LIBRARY, startsAt: samStart }, 'propose_meetup (Library, in 3 days)');
  expectStatus('Sam', st, 'meetup_proposed');
  let sv = await sellerView(sam, S);
  check('Sam: sees the Dibbs-proposed meetup and it needs his answer', sv?.meetup?.proposedBy === 'dibbs' && sv?.sellerActionNeeded === true);
  await expectErr('Sam: acceptMeetup with a stale version is CONFLICT', mutate(sam.token, 'dibbsOffer.acceptMeetup', { id: S, expectedVersion: sv.version + 4 }), 'CONFLICT');
  const sAcc = await ok<any>('Sam: acceptMeetup', mutate(sam.token, 'dibbsOffer.acceptMeetup', { id: S, expectedVersion: sv.version }));
  expectStatus('Sam', sAcc, 'meetup_confirmed');
  st = await act(S, { type: 'send_final_offer', amountCents: 17_500, message: 'Joy-Con drift on the left stick; adjusting the price.' }, 'send_final_offer $175 (lower than estimate)');
  expectStatus('Sam', st, 'final_offer');
  sv = await sellerView(sam, S);
  check('Sam: final offer $175 is below the $200 estimate floor and shown as such', sv?.finalOffer?.cents === 17_500 && sv.finalOffer.cents < sv.estimate.lowCents);
  const sDec = await ok<any>('Sam: respondToFinalOffer decline', mutate(sam.token, 'dibbsOffer.respondToFinalOffer', { id: S, finalOfferVersion: sv.finalOffer.version, expectedCents: 17_500, decision: 'decline' }));
  expectStatus('Sam', sDec, 'final_declined');
  check('Sam: no accepted price recorded', sDec?.finalAcceptedCents == null && sDec?.finalAcceptedAt == null);
  check('Sam: no hold flag left', (await dbRow(S)).holdsListing === false);
  const finalSam = await sellerView(sam, S);
  const samMeetupLeft = finalSam?.meetup ? `meetup still shown (confirmed=${finalSam.meetup.confirmed})` : 'meetup cleared';
  console.log(`  INFO  Sam after declining the final offer: ${samMeetupLeft}`);
  await expectErr('Sam: cannot answer the final offer twice', mutate(sam.token, 'dibbsOffer.respondToFinalOffer', { id: S, finalOfferVersion: sv.finalOffer.version, expectedCents: 17_500, decision: 'accept' }), 'CONFLICT');

  /* ----------------------------------------------------- access control */
  step('Access control');
  await expectErr('Sam: byId on Maya\'s request is NOT_FOUND', query(sam.token, 'dibbsOffer.byId', { id: M }), 'NOT_FOUND');
  await expectErr('Sam: withdraw Maya\'s request is NOT_FOUND', mutate(sam.token, 'dibbsOffer.withdraw', { id: M }), 'NOT_FOUND');
  const samMine = await ok<any[]>('Sam: dibbsOffer.mine', query(sam.token, 'dibbsOffer.mine'));
  check('Sam: mine lists only his own request', samMine?.length === 1 && samMine[0].id === S);
  await expectErr('Sam: dibbsStaff.queue is FORBIDDEN', query(sam.token, 'dibbsStaff.queue', { filter: 'all' }), 'FORBIDDEN');
  await expectErr('Sam: dibbsStaff.byId is FORBIDDEN', query(sam.token, 'dibbsStaff.byId', { id: S }), 'FORBIDDEN');
  await expectErr('Sam: dibbsStaff.act is FORBIDDEN', mutate(sam.token, 'dibbsStaff.act', { id: S, expectedVersion: 1, action: { type: 'start_review' } }), 'FORBIDDEN');
  await expectErr('Anonymous: dibbsOffer.mine is UNAUTHORIZED', query(null, 'dibbsOffer.mine'), 'UNAUTHORIZED');
  const noMedia = await app.request(mayaReq.media[0].url.replace(/s=[^&]+/, 's=bad'));
  check('Tampered private-media signature is 403', noMedia.status === 403, String(noMedia.status));

  /* ------------------------------------------------------- email queue */
  step('Team alert email queue');
  for (let i = 0; i < 10; i += 1) await dispatchDibbsEmails(db, new Date(Date.now() + 1000));
  for (const [name, item, id] of [['Maya', 'iPhone 14, 128GB', M], ['Jordan', 'Mini fridge', J], ['Sam', 'Nintendo Switch OLED', S]] as const) {
    const rows = await db.select().from(dibbsOfferNotifications).where(eq(dibbsOfferNotifications.requestId, id));
    const newReq = rows.filter((r) => r.audience === 'team' && r.kind === 'new_request');
    check(`${name}: exactly one team new_request row`, newReq.length === 1, String(newReq.length));
    const sent = provider.sent.filter((m) => m.to === 'team@example.test' && (m.subject.includes(item) || m.text.includes(item)) && m.text.includes(`/staff/dibbs-offers/${id}`));
    const newReqMail = sent.filter((m) => /new/i.test(m.subject) || true);
    check(`${name}: team inbox received mail linking to the staff page`, sent.length >= 1, String(sent.length));
    console.log(`  INFO  ${name}: ${rows.map((r) => `${r.audience}/${r.kind}:${r.status}`).join(', ')}; team mails for this request: ${newReqMail.length}`);
  }
  const mayaSellerMails = provider.sent.filter((m) => m.to === maya.email && m.text.includes(`/dibbs-offer/${M}`));
  check('Maya: received the estimate email at her own address', mayaSellerMails.some((m) => /estimate/i.test(m.text) && m.text.includes('$450')), String(mayaSellerMails.length));
  const samMails = provider.sent.filter((m) => m.to === sam.email && m.text.includes(`/dibbs-offer/${S}`));
  check('Sam: received estimate and Dibbs-proposed meetup emails', samMails.length >= 2, String(samMails.length));
  const jordanMails = provider.sent.filter((m) => m.to === jordan.email && m.text.includes(`/dibbs-offer/${J}`));
  check('Jordan: received the question email and the estimate email', jordanMails.length >= 2, String(jordanMails.length));

  /* ------------------------------------------------------------ summary */
  const [mFinal, jFinal, sFinal] = await Promise.all([M, J, S].map((id) => dbRow(id)));
  summarize([
    ['Maya Practice', maya.email, 'iPhone 14, 128GB', mFinal!.status],
    ['Jordan Practice', jordan.email, 'Mini fridge (listing + Dibbs)', jFinal!.status],
    ['Sam Practice', sam.email, 'Nintendo Switch OLED', sFinal!.status],
  ], staffAcct.email);
  void users;
}

function summarize(rows: string[][], staffEmail?: string) {
  console.log('\n================ SUMMARY ================');
  for (const r of rows) console.log(`${r[0]} <${r[1]}> — ${r[2]} — final status: ${r[3]}`);
  if (staffEmail) console.log(`Staff: Dibbs Staff Practice <${staffEmail}>`);
  console.log(`PASS: ${passes}   FAIL: ${failures}`);
  if (failures) {
    console.log('\nFailures:');
    for (const f of findings) console.log(` - ${f}`);
  }
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error('Script crashed:', e);
  process.exit(1);
});
