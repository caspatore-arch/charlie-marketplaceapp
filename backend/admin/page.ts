/**
 * HTML for /admin. Self-contained (no external scripts or fonts). The
 * dashboard fills itself from /admin/stats.json and /admin/users.json and
 * only ever writes user-supplied text (display names, emails) with
 * textContent, never innerHTML.
 */

import { env } from '../env';

const STYLE = `
:root{--bg:#FCF8F7;--surface:#fff;--muted-surface:#F5F0EE;--ink:#161513;--muted:#6F6A62;--line:#E8E1DE;--accent:#DE2F26;--soft:#FDEAE8}
@media (prefers-color-scheme:dark){:root{--bg:#141210;--surface:#1E1B19;--muted-surface:#2A2623;--ink:#F4EFEC;--muted:#A69F97;--line:#332E2A;--accent:#F0473D;--soft:#3A1E1B}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
main{max-width:960px;margin:0 auto;padding:32px 16px 64px}
.brand{font-weight:800;font-size:20px;color:var(--accent);letter-spacing:-.3px}
header{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:24px}
h1{font-size:28px;margin:4px 0 0;letter-spacing:-.5px}
.muted{color:var(--muted)}.small{font-size:12px}
.grid{display:grid;gap:14px}
@media(min-width:760px){.grid.cols{grid-template-columns:1.2fr 1fr}}
.row{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}
.card{background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:18px}
.card h2{font-size:15px;margin:0 0 2px}
.hero{font-size:56px;font-weight:800;color:var(--accent);letter-spacing:-1.5px;line-height:1.1;margin:6px 0;font-variant-numeric:tabular-nums}
.num{font-size:26px;font-weight:700;font-variant-numeric:tabular-nums}
.chart{display:flex;align-items:flex-end;gap:3px;height:140px;margin-top:14px}
.bar{flex:1;background:var(--accent);border-radius:3px 3px 0 0;min-height:2px;position:relative}
.bar.zero{opacity:.2}
.bar:hover::after{content:attr(data-tip);position:absolute;bottom:100%;left:50%;transform:translate(-50%,-6px);background:var(--ink);color:var(--bg);font-size:11px;padding:3px 6px;border-radius:6px;white-space:nowrap}
.axis{display:flex;justify-content:space-between;margin-top:6px}
.track{height:8px;border-radius:99px;background:var(--muted-surface);overflow:hidden;margin-top:6px}
.fill{height:100%;background:var(--accent);border-radius:99px}
.between{display:flex;justify-content:space-between;gap:8px;margin-top:14px}
.person{display:flex;align-items:center;gap:10px;margin-top:12px}
.av{width:30px;height:30px;border-radius:50%;background:var(--muted-surface);display:grid;place-items:center;font-weight:700;font-size:13px;flex:none;overflow:hidden}
.av img{width:100%;height:100%;object-fit:cover}
.name{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.place{margin-top:14px}.place b{display:block;font-weight:600}
a{color:var(--accent)}
button,input,select{font:inherit}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.btn{background:var(--accent);color:#fff;border:0;border-radius:10px;padding:10px 16px;font-weight:600;cursor:pointer}
.ghost{background:none;border:1px solid var(--line);color:var(--ink);border-radius:10px;padding:7px 12px;cursor:pointer}
input[type=password],input[type=email],input.code{width:100%;padding:11px 12px;border:1px solid var(--line);border-radius:10px;background:var(--surface);color:var(--ink);margin:10px 0 12px}
.login{max-width:360px;margin:12vh auto 0}
.login+.login{margin-top:16px}
.login h2{font-size:17px;margin:0 0 2px}
.err{background:var(--soft);color:var(--accent);padding:8px 12px;border-radius:8px;margin-top:10px}
.search{display:flex;gap:8px;margin:14px 0 4px}
input[type=search],select{padding:9px 12px;border:1px solid var(--line);border-radius:10px;background:var(--surface);color:var(--ink);font:inherit}
input[type=search]{flex:1;min-width:0}
.acct{display:flex;align-items:center;gap:12px;padding:12px 0;border-top:1px solid var(--line)}
.acct:first-child{border-top:0}
.acct .who{flex:1;min-width:0}
.acct .who b,.acct .who div{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pill{font-size:11px;font-weight:600;padding:2px 8px;border-radius:99px;background:var(--muted-surface);color:var(--muted);flex:none}
.pill.approved{background:var(--soft);color:var(--accent)}
.pill.blocked{background:var(--ink);color:var(--bg)}
table{width:100%;border-collapse:collapse;margin-top:10px}
th,td{padding:8px 6px;border-top:1px solid var(--line);text-align:right;font-variant-numeric:tabular-nums}
th:first-child,td:first-child{text-align:left}
thead th{border-top:0;font-size:12px;font-weight:600;color:var(--muted)}
tbody th{font-weight:600}
.scroll{overflow-x:auto}
.maker{display:flex;flex-wrap:wrap;gap:10px;margin-top:12px;align-items:flex-end}
.maker label{display:block;font-size:12px;color:var(--muted);margin-bottom:4px}
.maker input[type=text]{padding:9px 12px;border:1px solid var(--line);border-radius:10px;background:var(--surface);color:var(--ink);width:100%}
.maker .f{flex:1 1 160px;min-width:0}
.maker .wide{flex:1 1 100%}
.maker .out{display:flex;gap:8px}
.maker .out input{flex:1;min-width:0}
`;

const shell = (title: string, body: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${title}</title><style>${STYLE}</style></head>
<body>${body}</body></html>`;

/** Escapes text for HTML element content and double-quoted attributes. */
const esc = (v: string) =>
  v.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

/** Fixed traffic sources, in the same order as backend/admin/visits.ts. */
const SOURCE_LABELS: Record<string, string> = {
  instagram: 'Instagram', tiktok: 'TikTok', facebook: 'Facebook', x: 'X', snapchat: 'Snapchat',
  linkedin: 'LinkedIn', youtube: 'YouTube', reddit: 'Reddit', google: 'Google', email: 'Email',
  direct: 'Direct', other: 'Other',
};

/** Embeds a value in an inline script safely (no closing-tag or comment breakout). */
const jsonForScript = (v: unknown) =>
  JSON.stringify(v).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

/** "Where visitors came from" card, filled by renderSources(). */
const SOURCES_CARD = `<div class="card">
    <h2>Where visitors came from</h2><div class="muted small">Last 30 days</div>
    <div id="src-body"></div>
    <p class="muted small" style="margin:10px 0 0">Direct means someone typed the address, used a bookmark or opened the app. Other means a site not on this list.</p>
  </div>`;

/** "Make a link to share" card, wired by initLinkMaker(). Fixed text only. */
const LINK_MAKER_CARD = `<div class="card">
    <h2>Make a link to share</h2>
    <div class="maker">
      <div class="f"><label for="lm-src">Where will you post it?</label><select id="lm-src" style="width:100%"></select></div>
      <div class="f"><label for="lm-path">Page (optional)</label><input type="text" id="lm-path" value="/" maxlength="200" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
      <div class="wide"><label for="lm-out">Your link</label><div class="out"><input type="text" id="lm-out" readonly><button class="ghost" type="button" id="lm-copy">Copy</button></div></div>
    </div>
    <div class="muted small" id="lm-status" role="status" aria-live="polite" style="margin-top:6px"></div>
    <p class="muted small" style="margin:6px 0 0">Post this link instead of the plain one and visits from it are counted under that source.</p>
  </div>`;

/** Browser helpers shared by the owner and team pages (plain script, no dependencies). */
const COMMON_JS = (baseUrl: string) => String.raw`
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const fmtN = (n) => Number(n).toLocaleString();
const shortDay = (d) => { const [, m, day] = d.split('-'); return Number(m) + '/' + Number(day); };
const SOURCE_LABELS = ${jsonForScript(SOURCE_LABELS)};
const BASE_URL = ${jsonForScript(baseUrl)};

function drawChart(prefix, daily) {
  const max = Math.max(1, ...daily.map((d) => d.count));
  $(prefix + 'chart').replaceChildren(...daily.map((d) => {
    const b = el('div', 'bar' + (d.count ? '' : ' zero'));
    b.style.height = d.count ? (d.count / max * 100) + '%' : '2px';
    b.dataset.tip = shortDay(d.day) + ': ' + d.count;
    return b;
  }));
  $(prefix + 'first').textContent = shortDay(daily[0].day); $(prefix + 'last').textContent = shortDay(daily[daily.length - 1].day);
  $(prefix + 'peak').textContent = 'peak ' + fmtN(max) + '/day';
}

// rows: [{ name, visits, signups }] for the last 30 days.
function renderSources(rows) {
  const total = rows.reduce((a, r) => a + r.visits, 0);
  const body = $('src-body');
  if (!rows.some((r) => r.visits > 0 || r.signups > 0)) { body.replaceChildren(el('p', 'muted', 'No visits counted yet.')); return; }
  const shown = rows.map((r, i) => ({ ...r, i })).filter((r) => r.visits > 0 || r.signups > 0 || r.name === 'direct')
    .sort((a, b) => b.visits - a.visits || a.i - b.i);
  const table = el('table');
  const cap = el('caption', '', 'Visits and new accounts by source, last 30 days');
  cap.style.cssText = 'position:absolute;left:-9999px';
  table.append(cap);
  const head = el('tr');
  for (const h of ['Source', 'Visits', 'Share of visits', 'New accounts']) { const th = el('th', '', h); th.scope = 'col'; head.append(th); }
  const thead = el('thead'); thead.append(head);
  const tbody = el('tbody');
  for (const r of shown) {
    const tr = el('tr');
    const name = el('th', '', SOURCE_LABELS[r.name] || r.name); name.scope = 'row';
    tr.append(name, el('td', '', fmtN(r.visits)), el('td', '', total ? Math.round(r.visits / total * 100) + '%' : '0%'), el('td', '', fmtN(r.signups)));
    tbody.append(tr);
  }
  table.append(thead, tbody);
  const wrap = el('div', 'scroll'); wrap.append(table);
  body.replaceChildren(wrap);
}

function initLinkMaker() {
  const sel = $('lm-src');
  for (const k of Object.keys(SOURCE_LABELS)) {
    if (k === 'direct' || k === 'other') continue;
    const o = el('option', '', SOURCE_LABELS[k]); o.value = k; sel.append(o);
  }
  const clean = (p) => {
    p = (p || '').trim();
    if (!p || p[0] !== '/' || p[1] === '/' || /[\\\s\u0000-\u001f]/.test(p)) return '/';
    return p;
  };
  const build = () => {
    try {
      const u = new URL(clean($('lm-path').value), BASE_URL);
      if (u.origin !== new URL(BASE_URL).origin) throw new Error('origin');
      u.searchParams.set('src', sel.value);
      return u.toString();
    } catch (e) { return BASE_URL + '/?src=' + encodeURIComponent(sel.value); }
  };
  const out = $('lm-out');
  const update = () => { out.value = build(); $('lm-status').textContent = ''; };
  sel.addEventListener('change', update); $('lm-path').addEventListener('input', update);
  $('lm-copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(out.value); $('lm-status').textContent = 'Copied.'; }
    catch (e) { out.select(); $('lm-status').textContent = document.execCommand && document.execCommand('copy') ? 'Copied.' : 'Press and hold the link to copy it.'; }
  });
  update();
}
`;

/**
 * Two ways in: team members get an emailed code (only when DIBBS_TEAM_EMAILS
 * lists someone); the owner uses the password. `error` is always our own text.
 */
export function loginPage(error?: string, teamEnabled = false): string {
  const team = teamEnabled
    ? `<form class="card login" method="post" action="/admin/team/code">
  <div class="brand">Dibbs</div>
  <h2>Team member: email me a code</h2>
  <p class="muted small">Analytics only. Use the email the owner added to the team list.</p>
  <label for="team-email" class="small muted">Work email</label>
  <input id="team-email" name="email" type="email" autocomplete="email" maxlength="254" required>
  <button class="btn" type="submit">Email me a code</button>
</form>`
    : '';
  return shell(
    'Dibbs Admin',
    `<main>${team}<form class="card login" method="post" action="/admin/login">
  <div class="brand">Dibbs</div>
  ${teamEnabled ? '<h2>Owner: password</h2>' : '<h1>Admin</h1>'}
  <p class="muted small">Founder dashboard. You'll stay signed in on this browser.</p>
  <label for="pw" class="small muted">Password</label>
  <input id="pw" name="password" type="password" autocomplete="current-password" ${teamEnabled ? '' : 'autofocus '}required>
  <button class="btn" type="submit">Sign in</button>
  ${error ? `<div class="err small">${esc(error)}</div>` : ''}
</form></main>`,
  );
}

/** Shown after a team code request, whether or not the address is listed. */
export function teamCodePage(email: string, error?: string): string {
  return shell(
    'Dibbs Admin',
    `<main><form class="card login" method="post" action="/admin/team/verify">
  <div class="brand">Dibbs</div>
  <h2>Enter your code</h2>
  <p class="muted small">If that email is on the team list, a code is on its way. It works once and expires in 10 minutes.</p>
  <label for="team-email" class="small muted">Work email</label>
  <input id="team-email" name="email" type="email" autocomplete="email" maxlength="254" value="${esc(email)}" required>
  <label for="team-code" class="small muted">6-digit code</label>
  <input id="team-code" class="code" name="code" type="text" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" autofocus required>
  <button class="btn" type="submit">Sign in</button>
  ${error ? `<div class="err small">${esc(error)}</div>` : ''}
  <p class="small"><a href="/admin">Request a new code</a></p>
</form></main>`,
  );
}

/**
 * Read-only team view for employees. Reads only /admin/team/stats.json and
 * shows only what that endpoint returns (see teamStatsFrom in team.ts).
 */
export function teamPage(email: string): string {
  return shell(
    'Dibbs Team Analytics',
    `<main>
<header>
  <div><div class="brand">Dibbs</div><h1>Dibbs team analytics</h1><div class="muted small">Signed in as ${esc(email)}</div><div id="updated" class="muted small">Loading…</div></div>
  <form method="post" action="/admin/logout"><button class="ghost small" type="submit">Sign out</button></form>
</header>
<div class="err" id="load-err" role="alert" hidden>Couldn't load the numbers. Try again.</div>
<div class="grid" id="app" hidden>
  <div class="err" id="local-note" hidden><b>Local test copy, not the live site.</b> These numbers come from the test database on this computer.</div>
  <div class="grid cols">
    <div class="card">
      <div class="muted small">Visits, all time</div>
      <div class="hero" id="v-total"></div>
    </div>
    <div class="row">
      <div class="card"><div class="num" id="v-today"></div><div class="muted small">Today</div></div>
      <div class="card"><div class="num" id="v-week"></div><div class="muted small">Last 7 days</div></div>
      <div class="card"><div class="num" id="v-month"></div><div class="muted small">Last 30 days</div></div>
    </div>
  </div>
  <div class="card">
    <h2>Visits by device</h2><div class="muted small">Last 30 days</div>
    <div class="row" style="margin-top:12px">
      <div><div class="num" id="p-web"></div><div class="muted small">Website</div></div>
      <div><div class="num" id="p-ios"></div><div class="muted small">iPhone</div></div>
      <div><div class="num" id="p-android"></div><div class="muted small">Android</div></div>
    </div>
  </div>
  <div class="card">
    <h2>Visits per day</h2><div class="muted small">Each time someone opens the app or website. Last 30 days, Arizona time</div>
    <div class="chart" id="v-chart"></div>
    <div class="axis muted small"><span id="v-first"></span><span id="v-peak"></span><span id="v-last"></span></div>
  </div>
  ${SOURCES_CARD}
  <div class="grid cols">
    <div class="card">
      <div class="muted small">New accounts, total</div>
      <div class="hero" id="total"></div>
    </div>
    <div class="row">
      <div class="card"><div class="num" id="today"></div><div class="muted small">Today</div></div>
      <div class="card"><div class="num" id="week"></div><div class="muted small">Last 7 days</div></div>
      <div class="card"><div class="num" id="month"></div><div class="muted small">Last 30 days</div></div>
    </div>
  </div>
  <div class="card">
    <h2>New accounts per day</h2><div class="muted small">Last 30 days, Arizona time</div>
    <div class="chart" id="chart"></div>
    <div class="axis muted small"><span id="first"></span><span id="peak"></span><span id="last"></span></div>
  </div>
  <div class="row">
    <div class="card"><div class="num" id="listings"></div><div class="muted small">Listings</div></div>
    <div class="card"><div class="num" id="posts"></div><div class="muted small">Community posts</div></div>
    <div class="card"><div class="num" id="messages"></div><div class="muted small">Messages</div></div>
  </div>
  ${LINK_MAKER_CARD}
  <div class="card"><h2>Social accounts</h2><p class="muted" style="margin:6px 0 0">Follower, view and like counts are not connected yet.</p></div>
</div>
<script>
${COMMON_JS(env.webBaseUrl)}
function render(s) {
  $('local-note').hidden = s.environment !== 'local';
  const v = s.visits, p = v.last30ByPlatform, a = s.accounts, t = s.activity;
  $('v-total').textContent = fmtN(v.total);
  $('v-today').textContent = fmtN(v.today); $('v-week').textContent = fmtN(v.last7Days); $('v-month').textContent = fmtN(v.last30Days);
  $('p-web').textContent = fmtN(p.web); $('p-ios').textContent = fmtN(p.ios); $('p-android').textContent = fmtN(p.android);
  drawChart('v-', v.daily);
  renderSources(s.sources);
  $('total').textContent = fmtN(a.total);
  $('today').textContent = fmtN(a.today); $('week').textContent = fmtN(a.last7Days); $('month').textContent = fmtN(a.last30Days);
  drawChart('', a.daily);
  $('listings').textContent = fmtN(t.listings); $('posts').textContent = fmtN(t.communityPosts); $('messages').textContent = fmtN(t.messages);
  $('updated').textContent = 'Updated ' + new Date(s.generatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + ' · refreshes every minute';
  $('load-err').hidden = true;
  $('app').hidden = false;
}
async function load() {
  try {
    const r = await fetch('/admin/team/stats.json', { credentials: 'same-origin' });
    if (r.status === 401) { location.reload(); return; }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    render(await r.json());
  } catch (e) { $('load-err').hidden = false; $('updated').textContent = ''; }
}
initLinkMaker();
load(); setInterval(load, 60000);
</script>
</main>`,
  );
}

export function dashboardPage(): string {
  return shell(
    'Dibbs Admin',
    `<main>
<header>
  <div><div class="brand">Dibbs</div><h1>Dashboard</h1><div id="updated" class="muted small">Loading…</div></div>
  <form method="post" action="/admin/logout"><button class="ghost small" type="submit">Sign out</button></form>
</header>
<div class="grid" id="app" hidden>
  <div class="err" id="local-note" hidden><b>Local test data, not the live site.</b> These numbers come from the test database on this computer. Live numbers: <a href="https://api.trydibbs.com/admin">api.trydibbs.com/admin</a></div>
  <div class="grid cols">
    <div class="card">
      <div class="muted small">Accounts created</div>
      <div class="hero" id="total"></div>
      <div class="muted small" id="excluded"></div>
    </div>
    <div class="row">
      <div class="card"><div class="num" id="today"></div><div class="muted small">Today</div></div>
      <div class="card"><div class="num" id="week"></div><div class="muted small">Last 7 days</div></div>
      <div class="card"><div class="num" id="month"></div><div class="muted small">Last 30 days</div></div>
    </div>
  </div>
  <div class="grid cols">
    <div class="card">
      <div class="muted small">Site visits</div>
      <div class="hero" id="v-total"></div>
      <div class="muted small" id="v-split"></div>
    </div>
    <div class="row">
      <div class="card"><div class="num" id="v-today"></div><div class="muted small">Today</div></div>
      <div class="card"><div class="num" id="v-week"></div><div class="muted small">Last 7 days</div></div>
      <div class="card"><div class="num" id="v-month"></div><div class="muted small">Last 30 days</div></div>
    </div>
  </div>
  <div class="card">
    <h2>Visits per day</h2><div class="muted small">Each time someone opens the app or website. Last 30 days, Arizona time</div>
    <div class="chart" id="v-chart"></div>
    <div class="axis muted small"><span id="v-first"></span><span id="v-peak"></span><span id="v-last"></span></div>
  </div>
  ${SOURCES_CARD}
  ${LINK_MAKER_CARD}
  <div class="card">
    <h2>New accounts per day</h2><div class="muted small">Last 30 days, Arizona time</div>
    <div class="chart" id="chart"></div>
    <div class="axis muted small"><span id="first"></span><span id="peak"></span><span id="last"></span></div>
  </div>
  <div class="card">
    <h2>Waitlist</h2><div class="muted small">Emails left on trydibbs.com by visitors without an account</div>
    <div class="hero" id="wl-total"></div>
    <div class="muted small" id="wl-week"></div>
    <a class="small" href="/admin/waitlist.csv">Download the emails (CSV)</a>
  </div>
  <div class="grid cols">
    <div class="card"><h2>Who signed up</h2><div id="breakdown"></div></div>
    <div class="card"><h2>Newest accounts</h2><div id="recent"></div></div>
  </div>
  <div class="row">
    <div class="card"><div class="num" id="listings"></div><div class="muted small">Listings</div></div>
    <div class="card"><div class="num" id="posts"></div><div class="muted small">Posts</div></div>
    <div class="card"><div class="num" id="messages"></div><div class="muted small">Messages</div></div>
  </div>
  <div class="card">
    <h2>Dibbs offer requests</h2>
    <div class="muted small">Private requests from students who want Dibbs to buy an item. Reviewed by staff accounts in the app, so every action records who did it. Counts only here.</div>
    <div class="row" style="margin-top:12px">
      <div><div class="num" id="do-action"></div><div class="muted small">Need staff action</div></div>
      <div><div class="num" id="do-open"></div><div class="muted small">Open</div></div>
      <div><div class="num" id="do-oldest"></div><div class="muted small">Oldest waiting for review</div></div>
    </div>
    <div class="muted small" id="do-setup" style="margin-top:8px"></div>
    <p style="margin:12px 0 0"><a id="do-link" target="_blank" rel="noopener">Open the staff queue</a> <span class="muted small">(sign in with a staff account)</span></p>
  </div>
  <div class="card">
    <h2>Posting access</h2>
    <div class="muted small">Who can buy, sell, make offers, book and post. Default: any verified email can trade (campus or not); a phone-only account needs a campus email. Approved: a phone-only account can trade without one (not a campus, student or ID check; shows as "Approved seller"). Blocked: can't buy, sell or post at all.</div>
    <form class="search" id="access-form" role="search">
      <input type="search" id="access-q" placeholder="Email or name" maxlength="100" autocomplete="off" aria-label="Search accounts by email or name">
      <button class="ghost" type="submit">Search</button>
    </form>
    <div class="muted small" id="access-note"></div>
    <div id="access-list"></div>
  </div>
  <div class="card"><h2>Where the data is saved</h2><div id="storage"></div></div>
</div>
<script>
${COMMON_JS(env.webBaseUrl)}
const SOURCE_ORDER = Object.keys(SOURCE_LABELS);
const ACCESS_LABEL = { default: 'Default', approved: 'Approved', blocked: 'Blocked' };
const ago = (iso) => { const m = Math.round((Date.now() - new Date(iso)) / 60000); if (m < 1) return 'just now'; if (m < 60) return m + 'm ago'; const h = Math.round(m / 60); return h < 24 ? h + 'h ago' : Math.round(h / 24) + 'd ago'; };

function render(s) {
  $('local-note').hidden = s.environment !== 'local';
  const a = s.accounts;
  $('total').textContent = fmtN(a.total);
  $('excluded').textContent = 'Real people only. ' + a.demo + ' demo and ' + a.closed + ' closed accounts not counted.';
  $('today').textContent = fmtN(a.today); $('week').textContent = fmtN(a.last7Days); $('month').textContent = fmtN(a.last30Days);

  const chart = drawChart;
  chart('', s.daily);

  const v = s.visits;
  $('v-total').textContent = fmtN(v.total);
  const p = v.last30ByPlatform;
  $('v-split').textContent = 'All time. Last 30 days: ' + fmtN(p.web) + ' web, ' + fmtN(p.ios) + ' iPhone, ' + fmtN(p.android) + ' Android.';
  $('v-today').textContent = fmtN(v.today); $('v-week').textContent = fmtN(v.last7Days); $('v-month').textContent = fmtN(v.last30Days);
  chart('v-', v.daily);
  renderSources(SOURCE_ORDER.map((name) => ({ name, visits: Number(v.last30BySource[name] || 0), signups: Number(s.signupSources[name] || 0) })));

  if (s.waitlist) {
    $('wl-total').textContent = fmtN(s.waitlist.total);
    $('wl-week').textContent = fmtN(s.waitlist.last7Days) + ' in the last 7 days';
  }

  $('breakdown').replaceChildren(...[
    ['Verified campus email', a.verifiedCampusEmail], ['Verified phone', a.verifiedPhone], ['Added a photo or bio', a.withProfile],
  ].map(([label, v]) => {
    const pct = a.total ? Math.round(v / a.total * 100) : 0;
    const wrap = el('div');
    const top = el('div', 'between'); top.append(el('span', '', label), el('span', 'muted', v + ' · ' + pct + '%'));
    const track = el('div', 'track'); const fill = el('div', 'fill'); fill.style.width = pct + '%'; track.append(fill);
    wrap.append(top, track); return wrap;
  }));

  $('recent').replaceChildren(...(s.recent.length ? s.recent.map((u) => {
    const row = el('div', 'person');
    const av = el('div', 'av', u.avatarUrl ? null : (u.displayName.trim()[0] || '?').toUpperCase());
    if (u.avatarUrl && /^https?:\\/\\//.test(u.avatarUrl)) { const img = el('img'); img.src = u.avatarUrl; img.alt = ''; av.append(img); }
    row.append(av, el('span', 'name', u.displayName));
    if (u.postingAccess && u.postingAccess !== 'default') row.append(el('span', 'pill ' + u.postingAccess, ACCESS_LABEL[u.postingAccess]));
    row.append(el('span', 'muted small', ago(u.createdAt)));
    return row;
  }) : [el('p', 'muted', 'No sign-ups yet.')]));

  $('listings').textContent = fmtN(s.activity.listings); $('posts').textContent = fmtN(s.activity.communityPosts); $('messages').textContent = fmtN(s.activity.messages);

  const place = (title, detail, sub, href) => {
    const p = el('div', 'place'); p.append(el('div', 'muted small', title), el('b', '', detail));
    if (sub) { const n = href ? el('a', 'small', sub) : el('div', 'muted small', sub); if (href) { n.href = href; n.target = '_blank'; n.rel = 'noopener'; } p.append(n); }
    return p;
  };
  const d = s.dibbsOffers;
  if (d) {
    const mins = d.oldestWaitingMinutes;
    $('do-action').textContent = fmtN(d.needsAction);
    $('do-open').textContent = fmtN(d.open);
    $('do-oldest').textContent = mins == null ? '—' : mins < 60 ? mins + ' min' : mins < 2880 ? Math.round(mins / 60) + ' h' : Math.round(mins / 1440) + ' d';
    const setup = [];
    if (!d.staffAccounts) setup.push('No staff accounts yet: set DIBBS_STAFF_EMAILS (or DIBBS_STAFF_USER_IDS) on the server.');
    if (!d.teamEmailConfigured) setup.push('Team email alerts are off: set DIBBS_OFFERS_EMAIL on the server.');
    $('do-setup').textContent = setup.join(' ');
    $('do-link').href = d.reviewUrl;
  }
  const st = s.storage;
  $('storage').replaceChildren(
    place('Accounts, listings, messages', st.database.provider, st.database.host),
    place('Photos', st.photos.provider, st.photos.location),
    place('Sign-in codes', st.signInEmail === 'live' ? 'Emailed via Resend' : 'Simulated, printed to the server log'),
    place('Waitlist emails', 'Same database, waitlist_signups table', 'Download CSV', '/admin/waitlist.csv'),
    place('Old waitlist sign-ups', 'Netlify Forms (separate from accounts)', 'Open in Netlify', 'https://app.netlify.com/sites/518e5a16-46f6-4d9f-a48b-a162b0f3616b/forms'),
  );
  $('updated').textContent = 'Updated ' + new Date(s.generatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + ' · refreshes every minute';
  $('app').hidden = false;
}

async function load() {
  try {
    const r = await fetch('/admin/stats.json', { credentials: 'same-origin' });
    if (r.status === 401) { location.reload(); return; }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    render(await r.json());
  } catch (e) { $('updated').textContent = 'Could not load stats (' + e.message + '). Retrying…'; }
}
initLinkMaker();
load(); setInterval(load, 60000);

const joined = (iso) => new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });

function accessRow(u) {
  const row = el('div', 'acct');
  const who = el('div', 'who');
  who.append(el('b', '', u.displayName), el('div', 'muted small', u.email || 'No email (phone sign-in)'));
  const facts = [u.campusEmailVerified ? 'Campus email verified' : 'No campus email', 'Joined ' + joined(u.createdAt)];
  if (u.isDemo) facts.push('Demo account');
  who.append(el('div', 'muted small', facts.join(' · ')));
  const pick = el('select');
  pick.setAttribute('aria-label', 'Posting access for ' + u.displayName);
  for (const v of ['default', 'approved', 'blocked']) { const o = el('option', '', ACCESS_LABEL[v]); o.value = v; pick.append(o); }
  pick.value = u.postingAccess;
  const status = el('span', 'muted small');
  pick.addEventListener('change', async () => {
    const next = pick.value; pick.disabled = true; status.textContent = 'Saving…';
    try {
      const r = await fetch('/admin/users/access', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: u.id, access: next }),
      });
      if (r.status === 401) { location.reload(); return; }
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || 'HTTP ' + r.status);
      u.postingAccess = data.user.postingAccess; status.textContent = 'Saved';
    } catch (e) { pick.value = u.postingAccess; status.textContent = 'Not saved: ' + e.message; }
    pick.disabled = false;
  });
  row.append(who, status, pick);
  return row;
}

async function loadAccess(q) {
  $('access-note').textContent = 'Loading…';
  try {
    const r = await fetch('/admin/users.json?q=' + encodeURIComponent(q), { credentials: 'same-origin' });
    if (r.status === 401) { location.reload(); return; }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || 'HTTP ' + r.status);
    $('access-list').replaceChildren(...data.users.map(accessRow));
    $('access-note').textContent = q
      ? (data.users.length ? 'Showing up to 20 matches.' : 'No open accounts match.')
      : (data.users.length ? 'Accounts set to Approved or Blocked. Search to find anyone else.' : 'Everyone is on Default. Search by email or name to change someone.');
  } catch (e) { $('access-note').textContent = 'Could not search (' + e.message + ').'; }
}
$('access-form').addEventListener('submit', (e) => { e.preventDefault(); loadAccess($('access-q').value.trim()); });
loadAccess('');
</script>
</main>`,
  );
}
