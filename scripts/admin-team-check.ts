/**
 * Team sign-in for /admin (emailed code, analytics only), checked against a
 * throwaway PGlite through the Hono app.
 *
 *   npm run test:admin-team
 *
 * Covers: no enumeration of the team list, codes (wrong, single use, expiry,
 * replaced by a newer one, request limits), app sign-in codes and team codes
 * never cross over (and team codes don't touch the app's hourly cap), the
 * team cookie (owner-only routes refused, tampering, owner/team cookie
 * confusion, expiry, removal from the list), attempt limits, the owner
 * password flow, /admin off without ADMIN_PASSWORD, the team stats allowlist,
 * cross-site POSTs, and team keys: from ADMIN_TEAM_SECRET (or a per-process
 * random key), never from ADMIN_PASSWORD.
 * Modules load with `await import(...)` after the env block (see archive-check).
 */
import { createHmac } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

process.env.PGLITE_DIR = 'backend/data/admin-team-check-pg';
process.env.DATABASE_URL = ''; // never touch a hosted database
process.env.NODE_ENV = 'test';
const PASSWORD = 'admin-team-check-password-0123456789';
process.env.ADMIN_PASSWORD = PASSWORD;
const SECRET_A = 'team-secret-a-0123456789-0123456789-abcdef';
const SECRET_B = 'team-secret-b-0123456789-0123456789-abcdef';
process.env.ADMIN_TEAM_SECRET = SECRET_A;
const TEAM = ' ana@team.test, Ben@Team.test ,not-an-email';
process.env.DIBBS_TEAM_EMAILS = TEAM;
delete process.env.EMAIL_MODE;
fs.rmSync(path.resolve(process.env.PGLITE_DIR), { recursive: true, force: true });

const ANA = 'ana@team.test';
const BEN = 'ben@team.test';
const EVE = 'eve@outside.test';
const CAMPUS_ID = '00000000-0000-4000-8000-0000000000aa';

let passes = 0;
let failures = 0;
function check(label: string, condition: boolean, detail = ''): void {
  if (condition) passes += 1;
  else failures += 1;
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`);
}

async function main() {
  const { eq, sql } = await import('drizzle-orm');
  const { Hono } = await import('hono');
  const { db, pglite } = await import('../backend/db/client');
  const { runMigrations } = await import('../backend/db/migrate');
  const { campuses, emailCodes, users } = await import('../backend/db/schema');
  const { appRouter } = await import('../backend/trpc/app-router');
  const { SimulatedEmailProvider, setEmailProviderForTests } = await import('../backend/email/provider');
  const { __resetRateLimitsForTests } = await import('../backend/ratelimit');
  const { adminApp } = await import('../backend/admin/routes');
  const team = await import('../backend/admin/team');

  await runMigrations();
  await db.insert(campuses).values({
    id: CAMPUS_ID,
    name: 'University of Arizona',
    slug: 'arizona',
    emailDomains: ['arizona.edu'],
    timezone: 'America/Phoenix',
    isDemo: true,
  });
  // A real-looking account, so a leak of names or emails would show up in the team payload.
  await db.insert(users).values({ email: 'secret.person@arizona.edu', displayName: 'Secret Person', campusId: CAMPUS_ID });

  const mail = new SimulatedEmailProvider();
  setEmailProviderForTests(mail);
  const anon = appRouter.createCaller({ db, user: null });

  const app = new Hono();
  app.route('/admin', adminApp);
  const BASE = 'http://admin.test';
  let ipSeq = 0;
  const freshIp = () => `198.51.100.${(ipSeq = (ipSeq % 250) + 1)}`;
  const reset = () => {
    __resetRateLimitsForTests();
    team.__resetTeamAuthForTests();
  };

  type Opts = { cookie?: string; headers?: Record<string, string>; ip?: string };
  const get = (p: string, o: Opts = {}) =>
    app.request(BASE + p, {
      headers: { 'cf-connecting-ip': o.ip ?? freshIp(), ...(o.cookie ? { cookie: o.cookie } : {}), ...o.headers },
    });
  const post = (p: string, form: Record<string, string>, o: Opts = {}) =>
    app.request(BASE + p, {
      method: 'POST',
      headers: {
        origin: BASE,
        'content-type': 'application/x-www-form-urlencoded',
        'cf-connecting-ip': o.ip ?? freshIp(),
        ...(o.cookie ? { cookie: o.cookie } : {}),
        ...o.headers,
      },
      body: new URLSearchParams(form).toString(),
    });
  const cookieFrom = (res: Response, name: string): string | null => {
    const all = res.headers.getSetCookie?.() ?? [res.headers.get('set-cookie') ?? ''];
    for (const line of all) {
      const m = line.match(new RegExp(`(?:^|,\\s*)${name}=([^;]*)`));
      if (m) return m[1]!;
    }
    return null;
  };
  const teamMails = (to: string) => mail.sent.filter((m) => m.to === to && m.subject === 'Your Dibbs team dashboard code');
  const lastCode = (to: string) => teamMails(to).at(-1)?.text.match(/\b(\d{6})\b/)?.[1] ?? null;
  const requestCode = async (email: string, o: Opts = {}) => {
    const res = await post('/admin/team/code', { email }, o);
    await team.__teamMailSettledForTests();
    return res;
  };
  /** Pretend earlier team codes were issued `ms` earlier (dodges the 1/minute limit). */
  const ageTeamCodes = (email: string, ms: number) =>
    db
      .update(emailCodes)
      .set({ expiresAt: sql`${emailCodes.expiresAt} - make_interval(secs => ${ms / 1000})` })
      .where(eq(emailCodes.email, `admin-team:${email}`));
  const verify = (email: string, code: string, o: Opts = {}) => post('/admin/team/verify', { email, code }, o);

  /* ---------------------------------------------- off without a password */
  delete process.env.ADMIN_PASSWORD;
  check('/admin is 404 with no ADMIN_PASSWORD', (await get('/admin')).status === 404);
  check('/admin/team/code is 404 with no ADMIN_PASSWORD', (await post('/admin/team/code', { email: ANA })).status === 404);
  process.env.ADMIN_PASSWORD = 'short';
  check('/admin is 404 with a short ADMIN_PASSWORD', (await get('/admin')).status === 404);
  process.env.ADMIN_PASSWORD = PASSWORD;

  /* ------------------------------------------------------- login page */
  {
    const html = await (await get('/admin')).text();
    check('login page offers both ways in', html.includes('Team member: email me a code') && html.includes('Owner: password'));
    process.env.DIBBS_TEAM_EMAILS = '';
    const plain = await (await get('/admin')).text();
    check('team form hidden when the list is empty', !plain.includes('/admin/team/code') && plain.includes('/admin/login'));
    check('team code route is 404 when the list is empty', (await post('/admin/team/code', { email: ANA })).status === 404);
    check('team verify route is 404 when the list is empty', (await verify(ANA, '123456')).status === 404);
    process.env.DIBBS_TEAM_EMAILS = TEAM;
  }

  /* ------------------------------------------------------ enumeration */
  reset();
  let anaCookie = '';
  {
    const before = mail.sent.length;
    const outsider = await requestCode(EVE);
    const outsiderHtml = await outsider.text();
    check('unlisted email: no email sent', mail.sent.length === before);
    const listed = await requestCode(ANA);
    const listedHtml = await listed.text();
    check('listed email: one code email sent', teamMails(ANA).length === 1 && !!lastCode(ANA));
    check('same status listed or not', outsider.status === listed.status && listed.status === 200, `${outsider.status}/${listed.status}`);
    check(
      'same page listed or not (apart from the echoed address)',
      outsiderHtml.replaceAll(EVE, 'X') === listedHtml.replaceAll(ANA, 'X'),
    );
    check('page says the neutral line', listedHtml.includes('If that email is on the team list, a code is on its way.'));
    check('no team cookie from requesting a code', !cookieFrom(listed, 'dibbs_team'));
    const rows = await db.select().from(emailCodes).where(eq(emailCodes.email, `admin-team:${ANA}`));
    check(
      'stored code is a keyed hash, never the digits',
      rows.length === 1 && rows[0]!.code.startsWith('team:') && !rows[0]!.code.includes(lastCode(ANA)!),
    );

    const code = lastCode(ANA)!;
    const wrong = code === '000000' ? '111111' : '000000';
    const bad = await verify(ANA, wrong);
    check('wrong code refused', bad.status === 401 && !cookieFrom(bad, 'dibbs_team'));
    check('unlisted email + any code refused the same way', (await verify(EVE, code)).status === 401);
    const ok = await verify(ANA, code);
    anaCookie = cookieFrom(ok, 'dibbs_team') ?? '';
    check('right code signs in and redirects to /admin', ok.status === 303 && ok.headers.get('location') === '/admin' && !!anaCookie);
    const setCookie = ok.headers.get('set-cookie') ?? '';
    check('team cookie flags: HttpOnly, SameSite=Strict, Path=/admin, 30 days', /HttpOnly/i.test(setCookie) && /SameSite=Strict/i.test(setCookie) && /Path=\/admin/.test(setCookie) && setCookie.includes(`Max-Age=${30 * 24 * 60 * 60}`));
    check('a code works once only', (await verify(ANA, code)).status === 401);
  }

  /* --------------------------------------------- request limits, expiry */
  reset();
  {
    const n = teamMails(ANA).length;
    await requestCode(ANA);
    check('second request within a minute sends nothing', teamMails(ANA).length === n);

    await ageTeamCodes(ANA, 61_000);
    await requestCode(ANA);
    const first = lastCode(ANA)!;
    await ageTeamCodes(ANA, 61_000);
    await requestCode(ANA);
    const second = lastCode(ANA)!;
    check('a newer code was sent', teamMails(ANA).length === n + 2);
    if (first !== second) check('a newer code voids the earlier unused one', (await verify(ANA, first)).status === 401);
    await db
      .update(emailCodes)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(emailCodes.email, `admin-team:${ANA}`));
    check('expired code refused', (await verify(ANA, second)).status === 401);

    // ana has issued 3 codes this hour. Two more are allowed, then none.
    for (let i = 0; i < 2; i++) {
      await ageTeamCodes(ANA, 61_000);
      await requestCode(ANA);
    }
    const fifth = teamMails(ANA).length;
    await ageTeamCodes(ANA, 61_000);
    await requestCode(ANA);
    check('five codes an hour per email, then no more', fifth === n + 4 && teamMails(ANA).length === fifth, `${n}→${fifth}→${teamMails(ANA).length}`);
  }

  /* ---------------------------------- app codes and team codes stay apart */
  reset();
  {
    // ana has 5 team codes this hour; the app's own cap (5/hour, 30s cooldown) must not see them.
    let appOk = true;
    try {
      await anon.auth.requestCode({ email: ANA });
    } catch {
      appOk = false;
    }
    check('team codes do not count against the app sign-in cap or cooldown', appOk);
    const appCode = mail.sent.filter((m) => m.to === ANA && m.subject.endsWith('is your Dibbs code')).at(-1)?.text.match(/\b(\d{6})\b/)?.[1];
    check('app code was emailed', !!appCode);
    check('an app sign-in code is refused by team sign-in', (await verify(BEN, appCode!)).status === 401 && (await verify(ANA, appCode!)).status === 401);

    await requestCode(BEN);
    const benCode = lastCode(BEN)!;
    let refused = false;
    try {
      await anon.auth.verifyCode({ email: BEN, code: benCode });
    } catch (e) {
      refused = (e as { code?: string }).code === 'BAD_REQUEST';
    }
    check('a team code is refused by auth.verifyCode', refused);
    const benOk = await verify(BEN, benCode);
    check('...and still works for team sign-in', benOk.status === 303);
    // The app code ana got still works in the app.
    const signedIn = await anon.auth.verifyCode({ email: ANA, code: appCode! }).catch(() => null);
    check('the app code still signs in to the app', !!signedIn);
  }

  /* ------------------------------------------------ what a team cookie can do */
  reset();
  const teamCk = `dibbs_team=${anaCookie}`;
  {
    const page = await get('/admin', { cookie: teamCk });
    const html = await page.text();
    check('team cookie: /admin shows the team page, not the owner dashboard', page.status === 200 && !html.includes('Posting access') && !html.includes('/admin/users.json'));
    check('team page shows the signed-in email', html.includes(ANA));
    check('team page has a sign-out form posting to /admin/logout', /<form[^>]*action="\/admin\/logout"/.test(html));
    check('team page fetches /admin/team/stats.json', html.includes('/admin/team/stats.json') && !html.includes("'/admin/stats.json'"));
    const stats = await get('/admin/team/stats.json', { cookie: teamCk });
    check('team cookie reads /admin/team/stats.json', stats.status === 200);
    const body = await stats.text();
    const json = JSON.parse(body) as Record<string, unknown>;
    check('team stats contain no "@"', !body.includes('@'));
    const keys = new Set<string>();
    const walk = (v: unknown) => {
      if (!v || typeof v !== 'object') return;
      for (const [k, x] of Object.entries(v)) {
        keys.add(k);
        walk(x);
      }
    };
    walk(json);
    const forbidden = ['recent', 'displayName', 'email', 'storage', 'database', 'host', 'photos', 'postingAccess', 'dibbsOffers', 'reviewUrl', 'avatarUrl', 'id'];
    check('team stats have none of the forbidden fields', forbidden.every((k) => !keys.has(k)), [...keys].filter((k) => forbidden.includes(k)).join(','));
    check('team stats have no names', !body.includes('Secret Person'));
    check(
      'team stats have visits, accounts and activity totals',
      typeof (json.visits as { total?: unknown })?.total === 'number' &&
        Array.isArray((json.visits as { daily?: unknown })?.daily) &&
        typeof (json.accounts as { total?: unknown })?.total === 'number' &&
        typeof (json.activity as { listings?: unknown })?.listings === 'number',
    );
    const sources = json.sources as unknown;
    check(
      'team stats have a sources array of { name, visits, signups } only',
      Array.isArray(sources) &&
        sources.every(
          (e) =>
            !!e &&
            typeof e === 'object' &&
            Object.keys(e).sort().join(',') === 'name,signups,visits' &&
            typeof (e as { name: unknown }).name === 'string' &&
            typeof (e as { visits: unknown }).visits === 'number' &&
            typeof (e as { signups: unknown }).signups === 'number',
        ),
      JSON.stringify(sources)?.slice(0, 200),
    );

    check('team cookie gets 403 on /admin/stats.json', (await get('/admin/stats.json', { cookie: teamCk })).status === 403);
    check('team cookie gets 403 on /admin/users.json', (await get('/admin/users.json', { cookie: teamCk })).status === 403);
    const access = await app.request(`${BASE}/admin/users/access`, {
      method: 'POST',
      headers: { origin: BASE, 'content-type': 'application/json', cookie: teamCk, 'cf-connecting-ip': freshIp() },
      body: JSON.stringify({ userId: '00000000-0000-4000-8000-000000000000', access: 'blocked' }),
    });
    check('team cookie gets 403 on POST /admin/users/access', access.status === 403);
    check('no cookie gets 401 on /admin/team/stats.json', (await get('/admin/team/stats.json')).status === 401);
  }

  /* ------------------------------------------------------- forged cookies */
  {
    const [payload, sig] = anaCookie.split('.') as [string, string];
    const flip = (s: string) => s.slice(0, -1) + (s.at(-1) === 'A' ? 'B' : 'A');
    check('tampered payload refused', (await get('/admin/team/stats.json', { cookie: `dibbs_team=${flip(payload)}.${sig}` })).status === 401);
    check('tampered signature refused', (await get('/admin/team/stats.json', { cookie: `dibbs_team=${payload}.${flip(sig)}` })).status === 401);
    process.env.ADMIN_TEAM_SECRET = SECRET_B;
    const otherKey = team.teamCookieValue(ANA);
    process.env.ADMIN_TEAM_SECRET = SECRET_A;
    check('cookie signed with another key refused', (await get('/admin/team/stats.json', { cookie: `dibbs_team=${otherKey}` })).status === 401);
    // The old design: session key derived from ADMIN_PASSWORD. Must never be accepted.
    const oldKey = createHmac('sha256', PASSWORD).update('dibbs-team-session-key-v1').digest();
    const oldPayload = Buffer.from(JSON.stringify({ v: 1, e: ANA, x: Date.now() + 60_000 })).toString('base64url');
    const oldSig = createHmac('sha256', oldKey).update(`dibbs-team-session.${oldPayload}`).digest('base64url');
    check('cookie signed with a key derived from ADMIN_PASSWORD refused', (await get('/admin/team/stats.json', { cookie: `dibbs_team=${oldPayload}.${oldSig}` })).status === 401);
    const swapped = Buffer.from(JSON.stringify({ v: 1, e: BEN, x: Date.now() + 60_000 })).toString('base64url');
    check('payload swapped to another member refused', (await get('/admin/team/stats.json', { cookie: `dibbs_team=${swapped}.${sig}` })).status === 401);
    const expired = team.teamCookieValue(ANA, Date.now() - 1000);
    check('expired team cookie refused', (await get('/admin/team/stats.json', { cookie: `dibbs_team=${expired}` })).status === 401);
    const outsider = team.teamCookieValue(EVE);
    check('validly signed cookie for an unlisted email refused', (await get('/admin/team/stats.json', { cookie: `dibbs_team=${outsider}` })).status === 401);

    process.env.DIBBS_TEAM_EMAILS = BEN;
    check('removing the email locks out an existing cookie', (await get('/admin/team/stats.json', { cookie: teamCk })).status === 401);
    check('...and /admin shows the login page again', (await (await get('/admin', { cookie: teamCk })).text()).includes('/admin/login'));
    process.env.DIBBS_TEAM_EMAILS = TEAM;
    check('restoring the email lets the cookie in again', (await get('/admin/team/stats.json', { cookie: teamCk })).status === 200);

    process.env.ADMIN_PASSWORD = PASSWORD + '-rotated';
    check('changing ADMIN_PASSWORD does not sign out the team', (await get('/admin/team/stats.json', { cookie: teamCk })).status === 200);
    process.env.ADMIN_PASSWORD = PASSWORD;

    process.env.ADMIN_TEAM_SECRET = SECRET_B;
    check('rotating ADMIN_TEAM_SECRET signs out the team', (await get('/admin/team/stats.json', { cookie: teamCk })).status === 401);
    process.env.ADMIN_TEAM_SECRET = SECRET_A;
    check('...and the old secret lets the cookie in again', (await get('/admin/team/stats.json', { cookie: teamCk })).status === 200);
  }

  /* ---------------------------------------- pending codes and the team secret */
  reset();
  {
    await ageTeamCodes(BEN, 61_000);
    await requestCode(BEN);
    const pending = lastCode(BEN)!;
    process.env.ADMIN_TEAM_SECRET = SECRET_B;
    check('rotating ADMIN_TEAM_SECRET voids a pending code', (await verify(BEN, pending)).status === 401);
    process.env.ADMIN_TEAM_SECRET = SECRET_A;

    // Unset: a random key, stable for this process. The whole flow still works.
    delete process.env.ADMIN_TEAM_SECRET;
    await ageTeamCodes(BEN, 61_000);
    await requestCode(BEN);
    const fresh = lastCode(BEN)!;
    const ok = await verify(BEN, fresh);
    const ck = cookieFrom(ok, 'dibbs_team');
    check('ADMIN_TEAM_SECRET unset: a code signs in', ok.status === 303 && !!ck);
    check('ADMIN_TEAM_SECRET unset: the cookie works within the process', (await get('/admin/team/stats.json', { cookie: `dibbs_team=${ck}` })).status === 200);
    check('ADMIN_TEAM_SECRET unset: the cookie still works on the next request', (await get('/admin/team/stats.json', { cookie: `dibbs_team=${ck}` })).status === 200);
    check('ADMIN_TEAM_SECRET unset: a cookie made under SECRET_A is refused', (await get('/admin/team/stats.json', { cookie: teamCk })).status === 401);
    process.env.ADMIN_TEAM_SECRET = SECRET_A;
    check('setting ADMIN_TEAM_SECRET ends sessions made under the random key', (await get('/admin/team/stats.json', { cookie: `dibbs_team=${ck}` })).status === 401);
  }

  /* ----------------------------------------------------- owner password */
  reset();
  let ownerValue = '';
  {
    const bad = await post('/admin/login', { password: 'wrong-password-0123456789' });
    check('owner: wrong password refused', bad.status === 401);
    const ok = await post('/admin/login', { password: PASSWORD });
    ownerValue = cookieFrom(ok, 'dibbs_admin') ?? '';
    check('owner: password signs in', ok.status === 303 && !!ownerValue);
    const ownerCk = `dibbs_admin=${ownerValue}`;
    const dash = await (await get('/admin', { cookie: ownerCk })).text();
    check('owner: /admin shows the full dashboard', dash.includes('Posting access') && dash.includes('/admin/stats.json'));
    check('owner: /admin/stats.json works', (await get('/admin/stats.json', { cookie: ownerCk })).status === 200);
    check('owner: /admin/users.json works', (await get('/admin/users.json', { cookie: ownerCk })).status === 200);
    check('owner: /admin/team/stats.json works', (await get('/admin/team/stats.json', { cookie: ownerCk })).status === 200);

    check('owner cookie value used as a team cookie is refused', (await get('/admin/team/stats.json', { cookie: `dibbs_team=${ownerValue}` })).status === 401);
    check('team cookie value used as the owner cookie is refused', (await get('/admin/stats.json', { cookie: `dibbs_admin=${anaCookie}` })).status === 401);
    check('...and gets no team access either', (await get('/admin/team/stats.json', { cookie: `dibbs_admin=${anaCookie}` })).status === 401);

    const out = await post('/admin/logout', {}, { cookie: `${ownerCk}; ${teamCk}` });
    const lines = (out.headers.getSetCookie?.() ?? []).join('\n');
    check('logout clears both cookies', /dibbs_admin=;.*Max-Age=0/i.test(lines) && /dibbs_team=;.*Max-Age=0/i.test(lines), lines.replace(/\n/g, ' | '));
  }

  /* ------------------------------------------------------- attempt limits */
  reset();
  {
    await ageTeamCodes(BEN, 61_000);
    await requestCode(BEN);
    const code = lastCode(BEN)!;
    const wrong = code === '000000' ? '111111' : '000000';
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) statuses.push((await verify(BEN, wrong)).status);
    check('5 wrong codes per email: the 5th is refused as locked', statuses.slice(0, 4).every((s) => s === 401) && statuses[4] === 429, statuses.join(','));
    check('locked: even the right code is refused', (await verify(BEN, code)).status === 429);
    team.__resetTeamAuthForTests(); // the 15-minute window passes
    check('the pending code was consumed at the limit', (await verify(BEN, code)).status === 401);

    reset();
    const unlisted: number[] = [];
    for (let i = 0; i < 5; i++) unlisted.push((await verify(EVE, wrong)).status);
    check('unlisted email locks the same way (no enumeration)', unlisted.join(',') === statuses.join(','), unlisted.join(','));

    reset();
    const sameIp: number[] = [];
    for (let i = 0; i < 11; i++) sameIp.push((await verify(`p${i}@x.test`, wrong, { ip: '203.0.113.50' })).status);
    check('verify is limited per IP', sameIp.slice(0, 10).every((s) => s === 401) && sameIp[10] === 429, sameIp.join(','));

    reset();
    const all: number[] = [];
    for (let i = 0; i < 51; i++) all.push((await verify(`g${i}@x.test`, wrong)).status);
    check('verify is limited globally', all.slice(0, 50).every((s) => s === 401) && all[50] === 429, `${all.at(-1)}`);

    reset();
    const codeIp: number[] = [];
    for (let i = 0; i < 11; i++) codeIp.push((await requestCode(`r${i}@x.test`, { ip: '203.0.113.51' })).status);
    check('code requests are limited per IP', codeIp.slice(0, 10).every((s) => s === 200) && codeIp[10] === 429, codeIp.join(','));
  }

  /* ------------------------------------------- simultaneous wrong guesses */
  // The wrong-try limit must hold when guesses arrive at the same moment:
  // each try is counted before the database lookup, not after it.
  reset();
  {
    await ageTeamCodes(BEN, 60 * 60_000);
    await requestCode(BEN, { ip: freshIp() });
    const real = lastCode(BEN)!;
    const wrong = (i: number) => String((Number(real) + 1 + i) % 1_000_000).padStart(6, '0');
    // Called directly so all 20 start before any reaches the database (over
    // HTTP the test server happens to take them one at a time).
    // The real code is the 20th guess: an attacker spraying guesses at once
    // must not have it compared once 5 tries are used up.
    const results = await Promise.all(Array.from({ length: 20 }, (_, i) => team.verifyTeamCode(BEN, i === 19 ? real : wrong(i))));
    // Tries 1-4 answer "wrong code"; the 5th locks, and so does everything after it.
    const statuses = results.map((r) => (r.ok ? 'ok' : r.locked ? 'locked' : 'wrong'));
    check(
      '20 simultaneous wrong guesses: only 5 are checked, the rest refused',
      statuses.filter((s) => s === 'wrong').length === 4 && statuses.filter((s) => s === 'locked').length === 16,
      statuses.join(','),
    );
    check('the real code, sent 20th in the burst, did not get in', !results.some((r) => r.ok));
    const after = await verify(BEN, real, { ip: freshIp() });
    check('after a burst of wrong guesses the real code no longer works', after.status !== 303 && !cookieFrom(after, 'dibbs_team'));
  }

  /* ---------------------------------------------------------- cross-site */
  reset();
  {
    const before = mail.sent.length;
    const evil = await requestCode(ANA, { headers: { origin: 'https://evil.test' } });
    check('cross-site code request refused (Origin)', evil.status === 403 && mail.sent.length === before);
    const fetchSite = await requestCode(ANA, { headers: { origin: BASE, 'sec-fetch-site': 'cross-site' } });
    check('cross-site code request refused (Sec-Fetch-Site)', fetchSite.status === 403);
    const noOrigin = await app.request(`${BASE}/admin/team/code`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', 'cf-connecting-ip': freshIp() },
      body: `email=${encodeURIComponent(ANA)}`,
    });
    check('code request with no Origin or Referer refused', noOrigin.status === 403);
    const sameSite = await requestCode(BEN, { headers: { origin: 'null', 'sec-fetch-site': 'same-origin' } });
    check('same-origin form post with Origin "null" (no-referrer page) accepted', sameSite.status === 200);
    const evilVerify = await verify(ANA, '123456', { headers: { origin: 'https://evil.test' } });
    check('cross-site verify refused', evilVerify.status === 403 && !cookieFrom(evilVerify, 'dibbs_team'));
  }

  await pglite?.close();
  console.log(`\n${passes} passed, ${failures} failed`);
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
