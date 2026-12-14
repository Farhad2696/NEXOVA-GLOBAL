'use strict';
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const rateLimit = require('express-rate-limit');
const config = require('./config');
const db = require('./db');
const { h, raw, icon } = require('./views/html');
const charts = require('./views/charts');
const sec = require('./security');

const router = express.Router();
const SESSION_MS = 8 * 60 * 60 * 1000;
const STATUSES = ['new', 'in-progress', 'quoted', 'won', 'closed', 'spam'];
const STATUS_LABELS = { new: 'New', 'in-progress': 'In Progress', quoted: 'Quoted', won: 'Won', closed: 'Closed', spam: 'Spam' };
const PRIORITIES = ['low', 'normal', 'high', 'urgent'];
const DEPARTMENTS = ['Sourcing', 'Sales', 'Quality Control', 'Logistics', 'Operations', 'Management', 'Support', 'Other'];
const EMP_STATUSES = ['active', 'on-leave', 'inactive'];
const PHOTO_MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 30, fieldSize: 16 * 1024 },
}).single('photo');
const handlePhotoUpload = (req, res, next) => photoUpload(req, res, (err) => {
  if (!err) return next();
  req.uploadError = err.code === 'LIMIT_FILE_SIZE' ? 'Profile picture must be 2 MB or smaller.' : 'Could not process profile picture.';
  req.body = req.body || {};
  next();
});

function empInitials(name) {
  const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
  return ((parts[0] ? parts[0][0] : '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
}

function empAvatar(e, large = false) {
  const cls = large ? 'avatar avatar-lg' : 'avatar';
  if (e && e.id && e.photo_stored) {
    return h`<img class="${cls}" src="/admin/employees/${e.id}/photo?v=${e.photo_stored.slice(0, 8)}" alt="${e.full_name || 'Employee'}" width="${large ? 72 : 36}" height="${large ? 72 : 36}">`;
  }
  return h`<span class="${cls} avatar-init" aria-hidden="true">${empInitials(e && e.full_name)}</span>`;
}
const DUMMY_HASH = '$2b$12$kOdJiQkmvv2u6crOQkifXuNXzzn9D3eemBe1mt5Y6nNpMiX8vqO6C';
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

router.use((req, res, next) => {
  res.set({ 'Cache-Control': 'no-store, no-cache, must-revalidate', 'Pragma': 'no-cache', 'X-Robots-Tag': 'noindex, nofollow' });
  next();
});

// ---------- layout ----------
const NAV_ITEMS = [
  { id: 'dashboard', href: '/admin', label: 'Dashboard', ic: 'activity' },
  { id: 'inquiries', href: '/admin/inquiries', label: 'Enquiries CRM', ic: 'mail' },
  { id: 'employees', href: '/admin/employees', label: 'Employees', ic: 'users' },
  { id: 'activity', href: '/admin/activity', label: 'Activity Log', ic: 'clipboard' },
];

function page(title, content, session, activeNav = '') {
  if (!session) {
    return h`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>${title} | NEXOVA Admin</title><link rel="icon" href="/img/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/css/admin.css?v=4"><script src="/js/admin.js?v=3" defer></script></head>
<body class="auth-body"><header class="adm-topbar"><strong>NEXOVA GLOBAL &middot; Admin</strong></header>
<main class="adm-shell">${content}</main></body></html>`.s;
  }

  return h`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>${title} | NEXOVA Admin</title><link rel="icon" href="/img/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/css/admin.css?v=4"><script src="/js/admin.js?v=3" defer></script></head>
<body class="crm-body">
<div class="crm-layout">
  <aside class="crm-sidebar" id="crm-sidebar">
    <div class="crm-brand">
      <span class="crm-logo">N</span>
      <div><strong>NEXOVA GLOBAL</strong><small>Executive CRM</small></div>
    </div>
    <nav class="crm-nav" aria-label="Admin navigation">
      ${NAV_ITEMS.map((n) => h`<a href="${n.href}" class="${activeNav === n.id ? 'active' : ''}">${icon(n.ic)}<span>${n.label}</span></a>`)}
    </nav>
    <div class="crm-side-foot">
      <a href="/admin/export.csv">${icon('file')}<span>Export Enquiries CSV</span></a>
      <a href="/admin/employees/export.csv">${icon('users')}<span>Export Team CSV</span></a>
      <a href="/" target="_blank" rel="noopener">${icon('globe')}<span>View Public Site</span></a>
      <form method="post" action="/admin/logout" class="logout-form"><input type="hidden" name="_csrf" value="${session.csrf}"><button type="submit">${icon('lock')}<span>Log out (${config.adminUser})</span></button></form>
    </div>
  </aside>
  <div class="crm-main-wrap">
    <header class="crm-header">
      <button type="button" class="crm-menu-btn" id="crm-menu-btn" aria-label="Toggle menu" aria-expanded="false">${icon('menu')}</button>
      <div class="crm-header-title"><h1>${title}</h1></div>
      <div class="crm-header-actions">
        <a class="btn btn-sm btn-accent" href="/admin/employees/new">+ Add Employee</a>
        <a class="btn btn-sm btn-ghost" href="/admin/inquiries?status=new">New Enquiries</a>
      </div>
    </header>
    <main class="crm-content">${content}</main>
  </div>
</div>
</body></html>`.s;
}

// ---------- auth helpers ----------
async function getSession(req) {
  const id = req.cookies.ng_admin;
  if (!id || !/^[a-f0-9]{64}$/.test(id)) return null;
  const row = await db.getSession(sec.hmac('sess:' + id));
  if (!row || row.expires_at < Date.now()) return null;
  return row;
}

const requireAuth = wrap(async (req, res, next) => {
  const s = await getSession(req);
  if (!s) return res.redirect(303, '/admin/login');
  req.session = s;
  next();
});

function requireCsrf(req, res, next) {
  if (!sec.sameOrigin(req) || typeof req.body._csrf !== 'string' || !sec.safeEq(req.session.csrf, req.body._csrf)) {
    return res.status(403).send(page('Forbidden', h`<div class="panel"><p class="alert">Invalid or expired request. <a href="/admin">Return to dashboard</a>.</p></div>`, req.session));
  }
  next();
}

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false, message: 'Too many attempts. Try again later.' });

// ---------- login / logout ----------
const loginForm = (csrf, error) => page('Sign in', h`<section class="login">
  <div class="login-brand"><span class="crm-logo">N</span><div><h1>Staff sign in</h1><p>NEXOVA GLOBAL Admin Portal</p></div></div>
  ${error ? h`<p class="alert" role="alert">${error}</p>` : ''}
  ${config.adminPasswordHash ? '' : h`<p class="alert">Admin is disabled: set <code>ADMIN_PASSWORD_HASH</code> in Environment Variables.</p>`}
  ${db.mode === 'unconfigured' ? h`<p class="alert">Database is not connected yet: add <code>SUPABASE_URL</code>, <code>SUPABASE_PUBLISHABLE_KEY</code>, <code>SUPABASE_SERVER_EMAIL</code>, and <code>SUPABASE_SERVER_PASSWORD</code> in Vercel Environment Variables.</p>` : ''}
  <form method="post" action="/admin/login" autocomplete="off"><input type="hidden" name="_csrf" value="${csrf}">
    <label>Username<input name="username" required maxlength="64" autocomplete="username"></label>
    <label>Password<input type="password" name="password" required maxlength="200" autocomplete="current-password"></label>
    <button class="btn btn-primary btn-block" type="submit">Sign in</button>
  </form>
</section>`);

router.get('/login', wrap(async (req, res) => {
  if (await getSession(req)) return res.redirect(303, '/admin');
  res.send(loginForm(sec.csrfToken(req, res)));
}));

router.post('/login', loginLimiter, wrap(async (req, res) => {
  const fail = (msg, code = 401) => res.status(code).send(loginForm(sec.csrfToken(req, res), msg));
  if (!sec.sameOrigin(req) || !sec.verifyCsrf(req)) return fail('Session expired. Please try again.', 403);
  const ip = sec.ipHash(req);
  const now = Date.now();
  const rec = await db.getLoginAttempt(ip);
  if (rec && rec.locked_until > now) return fail('Too many failed attempts. Please wait 15 minutes.', 429);
  const u = String(req.body.username || '').slice(0, 64);
  const p = String(req.body.password || '').slice(0, 200);
  const userOk = sec.safeEq(sec.hmac('u:' + u), sec.hmac('u:' + config.adminUser));
  const passOk = await bcrypt.compare(p, config.adminPasswordHash || DUMMY_HASH);
  if (!(userOk && passOk && config.adminPasswordHash)) {
    const fails = (rec ? rec.fails : 0) + 1;
    const lock = fails >= 5 ? now + 15 * 60 * 1000 : 0;
    await db.recordLoginFail(ip, lock ? 0 : fails, lock);
    return fail('Invalid username or password.');
  }
  await db.clearLoginAttempt(ip);
  const id = crypto.randomBytes(32).toString('hex');
  await db.createSession(sec.hmac('sess:' + id), crypto.randomBytes(24).toString('hex'), now + SESSION_MS);
  await db.logActivity(config.adminUser, 'login', 'auth', null, 'Signed in to admin portal');
  res.cookie('ng_admin', id, { ...sec.cookieBase(), sameSite: 'strict', maxAge: SESSION_MS, path: '/admin' });
  res.redirect(303, '/admin');
}));

router.post('/logout', requireAuth, requireCsrf, wrap(async (req, res) => {
  await db.deleteSession(req.session.id);
  await db.logActivity(config.adminUser, 'logout', 'auth', null, 'Signed out');
  res.clearCookie('ng_admin', { path: '/admin' });
  res.redirect(303, '/admin/login');
}));

// ---------- DASHBOARD (/admin) ----------
router.get('/', requireAuth, wrap(async (req, res) => {
  // Preserve old query links like /admin?status=new by forwarding to /admin/inquiries
  if (req.query.status || req.query.type || req.query.q || req.query.page) {
    const qs = new URLSearchParams(req.query).toString();
    return res.redirect(302, '/admin/inquiries' + (qs ? '?' + qs : ''));
  }

  const data = await db.getDashboardAnalytics();
  const { kpis } = data;
  const donutSegments = STATUSES.map((s) => ({ key: s, label: STATUS_LABELS[s], value: data.byStatus[s] || 0 }));

  const body = h`
<section class="kpi-grid">
  <a class="kpi-card" href="/admin/inquiries">
    <div class="kpi-top"><span>Total Enquiries</span>${icon('mail')}</div>
    <strong>${kpis.total}</strong>
    <small>${kpis.last7} in last 7 days &middot; ${kpis.last30} in 30 days</small>
  </a>
  <a class="kpi-card kpi-amber" href="/admin/inquiries?status=new">
    <div class="kpi-top"><span>New / Unreviewed</span>${icon('clock')}</div>
    <strong>${kpis.newCount}</strong>
    <small>${kpis.unassigned} unassigned &middot; ${kpis.urgentOpen} high/urgent</small>
  </a>
  <a class="kpi-card kpi-green" href="/admin/inquiries?status=won">
    <div class="kpi-top"><span>Won Deals</span>${icon('check')}</div>
    <strong>${kpis.wonCount}</strong>
    <small>${kpis.winRate}% win rate (excl. spam)</small>
  </a>
  <a class="kpi-card kpi-teal" href="/admin/employees">
    <div class="kpi-top"><span>Active Team</span>${icon('users')}</div>
    <strong>${kpis.activeEmployees}</strong>
    <small>${kpis.totalEmployees} total staff &middot; ${kpis.dueFollowUps} follow-ups scheduled</small>
  </a>
</section>

<section class="dash-grid dash-2-1">
  <div class="panel">
    <div class="panel-head"><h2>Enquiry Volume (Last 30 Days)</h2><span class="pill">${kpis.last30} submissions</span></div>
    ${charts.areaChart(data.trend30)}
  </div>
  <div class="panel">
    <div class="panel-head"><h2>Pipeline Breakdown</h2><a href="/admin/inquiries">View all &rarr;</a></div>
    ${charts.donutChart(donutSegments, kpis.total)}
  </div>
</section>

<section class="dash-grid dash-3">
  <div class="panel">
    <div class="panel-head"><h2>By Request Type</h2></div>
    ${charts.hbarChart(data.typeChart, '#0B1F3A')}
  </div>
  <div class="panel">
    <div class="panel-head"><h2>Top Buyer Countries</h2></div>
    ${charts.hbarChart(data.topCountries, '#14B8C4')}
  </div>
  <div class="panel">
    <div class="panel-head"><h2>Top Product Categories</h2></div>
    ${charts.hbarChart(data.topProducts, '#6366f1')}
  </div>
</section>

<section class="dash-grid dash-2">
  <div class="panel">
    <div class="panel-head"><h2>Team Workload (Open Enquiries)</h2><a href="/admin/employees">Manage team &rarr;</a></div>
    ${data.empWorkload.length ? charts.hbarChart(data.empWorkload, '#10b981') : h`<p class="empty-chart">No active employees yet. <a href="/admin/employees/new">Add your first employee</a> to assign enquiries.</p>`}
  </div>
  <div class="panel">
    <div class="panel-head"><h2>Scheduled Follow-ups</h2><span class="pill">${data.followUps.length} open</span></div>
    ${data.followUps.length
    ? h`<ul class="mini-list">${data.followUps.map((f) => h`<li>
        <div><a href="/admin/inquiries/${f.id}"><strong>${f.ref}</strong> &mdash; ${f.name}</a><br><small>${f.product || f.type} ${f.assigned_to && data.empMap[f.assigned_to] ? '&middot; ' + data.empMap[f.assigned_to].full_name : ''}</small></div>
        <span class="badge ${f.overdue ? 'p-urgent' : 's-in-progress'}">${f.follow_up_date}${f.overdue ? ' (Overdue)' : ''}</span>
      </li>`)}</ul>`
    : h`<p class="empty-chart">No follow-up dates scheduled. Open any enquiry to set a follow-up reminder.</p>`}
  </div>
</section>

<section class="dash-grid dash-2-1">
  <div class="panel">
    <div class="panel-head"><h2>Latest Enquiries</h2><a href="/admin/inquiries">Open CRM &rarr;</a></div>
    <div class="tablewrap"><table><thead><tr><th>Ref</th><th>Buyer</th><th>Product</th><th>Assigned</th><th>Priority</th><th>Status</th></tr></thead><tbody>
      ${data.recentInquiries.length
    ? data.recentInquiries.map((r) => h`<tr>
        <td><a href="/admin/inquiries/${r.id}"><strong>${r.ref}</strong></a></td>
        <td>${r.name}<br><small>${r.company || r.country || ''}</small></td>
        <td>${r.product || r.type}</td>
        <td>${r.assigned_to && data.empMap[r.assigned_to] ? data.empMap[r.assigned_to].full_name : h`<span class="muted">Unassigned</span>`}</td>
        <td><span class="badge p-${r.priority || 'normal'}">${r.priority || 'normal'}</span></td>
        <td><span class="badge s-${r.status}">${r.status}</span></td>
      </tr>`)
    : h`<tr><td colspan="6">No enquiries yet.</td></tr>`}
    </tbody></table></div>
  </div>
  <div class="panel">
    <div class="panel-head"><h2>Recent Activity</h2><a href="/admin/activity">Full log &rarr;</a></div>
    ${data.recentActivity.length
    ? h`<ul class="activity-list">${data.recentActivity.map((a) => h`<li><div class="act-dot"></div><div><strong>${a.actor}</strong> ${a.action} <span class="muted">${a.entity}${a.entity_id ? ' #' + a.entity_id : ''}</span>${a.detail ? h`<p>${a.detail}</p>` : ''}<small>${a.created_at} UTC</small></div></li>`)}</ul>`
    : h`<p class="empty-chart">Activity will appear here as you manage enquiries and employees.</p>`}
  </div>
</section>`;

  res.send(page('Executive Dashboard', body, req.session, 'dashboard'));
}));

// ---------- ENQUIRIES CRM (/admin/inquiries) ----------
const PAGE_SIZE = 25;
router.get('/inquiries', requireAuth, wrap(async (req, res) => {
  const status = STATUSES.includes(req.query.status) ? req.query.status : '';
  const type = ['quote', 'quick', 'contact', 'visit'].includes(req.query.type) ? req.query.type : '';
  const priority = PRIORITIES.includes(req.query.priority) ? req.query.priority : '';
  const assignedTo = req.query.assigned === 'unassigned' || /^\d+$/.test(String(req.query.assigned || '')) ? String(req.query.assigned) : '';
  const q = String(req.query.q || '').slice(0, 80);
  const pg = Math.max(1, parseInt(req.query.page, 10) || 1);

  const [{ rows, total, counts }, employees] = await Promise.all([
    db.listInquiries({ status, type, priority, assignedTo, q, page: pg, pageSize: PAGE_SIZE }),
    db.listEmployees(),
  ]);
  const empMap = Object.fromEntries(employees.map((e) => [e.id, e]));
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const qs = (o) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ status, type, priority, assigned: assignedTo, q, ...o })) if (v) p.set(k, String(v));
    const s = p.toString();
    return s ? '?' + s : '';
  };

  const body = h`
<div class="stats">${STATUSES.map((s) => h`<a class="stat ${status === s ? 'active' : ''}" href="/admin/inquiries?status=${s}"><b>${counts[s] || 0}</b><span>${STATUS_LABELS[s]}</span></a>`)}</div>
<div class="panel">
  <form class="filters" method="get" action="/admin/inquiries">
    <input name="q" value="${q}" placeholder="Search name, company, email, ref, product" maxlength="80">
    <select name="status"><option value="">All statuses</option>${STATUSES.map((s) => h`<option value="${s}"${s === status ? raw(' selected') : ''}>${STATUS_LABELS[s]}</option>`)}</select>
    <select name="type"><option value="">All types</option>${['quote', 'quick', 'contact', 'visit'].map((s) => h`<option value="${s}"${s === type ? raw(' selected') : ''}>${s}</option>`)}</select>
    <select name="priority"><option value="">All priorities</option>${PRIORITIES.map((p) => h`<option value="${p}"${p === priority ? raw(' selected') : ''}>${p}</option>`)}</select>
    <select name="assigned"><option value="">Any assignee</option><option value="unassigned"${assignedTo === 'unassigned' ? raw(' selected') : ''}>Unassigned</option>${employees.map((e) => h`<option value="${e.id}"${String(e.id) === assignedTo ? raw(' selected') : ''}>${e.full_name}</option>`)}</select>
    <button class="btn btn-primary" type="submit">Filter</button>
    ${status || type || priority || assignedTo || q ? h`<a class="btn btn-ghost" href="/admin/inquiries">Reset</a>` : ''}
  </form>
  <div class="tablewrap"><table><thead><tr><th>Ref</th><th>Date (UTC)</th><th>Type</th><th>Buyer / Company</th><th>Country</th><th>Product</th><th>Assigned To</th><th>Priority</th><th>Follow-up</th><th>Status</th></tr></thead><tbody>
  ${rows.length
    ? rows.map((r) => h`<tr>
      <td><a href="/admin/inquiries/${r.id}"><strong>${r.ref}</strong></a>${r.file_name ? ' \u{1F4CE}' : ''}</td>
      <td><small>${r.created_at}</small></td>
      <td>${r.type}</td>
      <td>${r.name}<br><small>${r.company || r.email}</small></td>
      <td>${r.country || ''}</td>
      <td>${r.product || ''}</td>
      <td>${r.assigned_to && empMap[r.assigned_to] ? h`<a class="emp-inline" href="/admin/employees/${r.assigned_to}">${empAvatar(empMap[r.assigned_to])}<span>${empMap[r.assigned_to].full_name}</span></a>` : h`<span class="muted">Unassigned</span>`}</td>
      <td><span class="badge p-${r.priority || 'normal'}">${r.priority || 'normal'}</span></td>
      <td><small>${r.follow_up_date || '—'}</small></td>
      <td><span class="badge s-${r.status}">${r.status}</span></td>
    </tr>`)
    : h`<tr><td colspan="10">No enquiries match your filter.</td></tr>`}
  </tbody></table></div>
  <p class="pager">${pg > 1 ? h`<a href="/admin/inquiries${qs({ page: pg - 1 })}">&larr; Prev</a>` : ''} <span>Showing page ${pg} of ${pages} (${total} total)</span> ${pg < pages ? h`<a href="/admin/inquiries${qs({ page: pg + 1 })}">Next &rarr;</a>` : ''}</p>
</div>`;

  res.send(page(`Enquiries (${total})`, body, req.session, 'inquiries'));
}));

router.get('/inquiries/:id', requireAuth, wrap(async (req, res) => {
  const id = parseInt(req.params.id, 10) || 0;
  const [r, employees, history] = await Promise.all([
    db.getInquiry(id),
    db.listEmployees(),
    db.listActivity({ entity: 'inquiry', entityId: id, limit: 20 }),
  ]);
  if (!r) return res.status(404).send(page('Not found', h`<div class="panel"><p>Enquiry not found. <a href="/admin/inquiries">Back to Enquiries</a></p></div>`, req.session, 'inquiries'));

  const f = (k, v) => (v ? h`<tr><th>${k}</th><td class="pre">${v}</td></tr>` : '');
  const body = h`
<p class="back-link"><a href="/admin/inquiries">&larr; Back to Enquiries CRM</a></p>
<div class="dash-grid dash-2-1">
  <div class="panel">
    <div class="panel-head"><h2>${r.ref}</h2><div><span class="badge p-${r.priority || 'normal'}">${r.priority || 'normal'}</span> <span class="badge s-${r.status}">${r.status}</span></div></div>
    <div class="tablewrap"><table class="detail"><tbody>
      ${f('Type', r.type)}${f('Received (UTC)', r.created_at)}${f('Name', r.name)}${f('Company', r.company)}
      <tr><th>Email</th><td><a href="mailto:${r.email}">${r.email}</a></td></tr>${f('Phone', r.phone)}${f('Country', r.country)}${f('City', r.city)}
      ${f('Product / topic', r.product)}${f('Details', r.details)}${f('Quantity', r.quantity)}${f('Budget', r.budget)}${f('Timeline / dates', r.timeline)}${f('Shipping', r.shipping)}${f('Comments', r.comments)}${f('Extra', r.extra)}
      ${r.file_stored ? h`<tr><th>Attachment</th><td><a href="/admin/files/${r.id}">${r.file_name}</a> (${Math.round(r.file_size / 1024)} KB) &mdash; scan before opening</td></tr>` : ''}
    </tbody></table></div>
  </div>
  <div>
    <form method="post" action="/admin/inquiries/${r.id}" class="panel stack-form"><input type="hidden" name="_csrf" value="${req.session.csrf}">
      <h2>Manage Enquiry</h2>
      <label>Status<select name="status">${STATUSES.map((s) => h`<option value="${s}"${s === r.status ? raw(' selected') : ''}>${STATUS_LABELS[s]}</option>`)}</select></label>
      <label>Priority<select name="priority">${PRIORITIES.map((p) => h`<option value="${p}"${p === (r.priority || 'normal') ? raw(' selected') : ''}>${p}</option>`)}</select></label>
      <label>Assign to Employee<select name="assigned_to"><option value="">— Unassigned —</option>${employees.map((e) => h`<option value="${e.id}"${r.assigned_to === e.id ? raw(' selected') : ''}>${e.full_name} (${e.department})</option>`)}</select></label>
      <label>Follow-up Date<input type="date" name="follow_up_date" value="${r.follow_up_date || ''}"></label>
      <label>Internal Notes<textarea name="notes" rows="5" maxlength="4000">${r.notes || ''}</textarea></label>
      <button class="btn btn-primary" type="submit">Save Changes</button>
    </form>
    <div class="panel">
      <h2>History</h2>
      ${history.length
    ? h`<ul class="activity-list">${history.map((a) => h`<li><div class="act-dot"></div><div><strong>${a.actor}</strong> ${a.action}${a.detail ? h`<p>${a.detail}</p>` : ''}<small>${a.created_at} UTC</small></div></li>`)}</ul>`
    : h`<p class="empty-chart">No changes logged yet.</p>`}
    </div>
    <form method="post" action="/admin/inquiries/${r.id}/delete" class="panel danger-panel"><input type="hidden" name="_csrf" value="${req.session.csrf}">
      <button class="btn btn-danger btn-block" type="submit" data-confirm="Permanently delete enquiry ${r.ref} and its attachment?">Delete Enquiry</button>
    </form>
  </div>
</div>`;

  res.send(page(`Enquiry ${r.ref}`, body, req.session, 'inquiries'));
}));

router.post('/inquiries/:id', requireAuth, requireCsrf, wrap(async (req, res) => {
  const id = parseInt(req.params.id, 10) || 0;
  const status = STATUSES.includes(req.body.status) ? req.body.status : 'new';
  const priority = PRIORITIES.includes(req.body.priority) ? req.body.priority : 'normal';
  const assigned_to = /^\d+$/.test(String(req.body.assigned_to || '')) ? parseInt(req.body.assigned_to, 10) : null;
  const follow_up_date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body.follow_up_date || '')) ? String(req.body.follow_up_date) : null;
  const notes = String(req.body.notes || '').slice(0, 4000);

  await db.updateInquiry(id, { status, priority, assigned_to, follow_up_date, notes });
  await db.logActivity(config.adminUser, 'updated', 'inquiry', id, `Status: ${status}, Priority: ${priority}${follow_up_date ? ', Follow-up: ' + follow_up_date : ''}`);
  res.redirect(303, `/admin/inquiries/${id}`);
}));

router.post('/inquiries/:id/delete', requireAuth, requireCsrf, wrap(async (req, res) => {
  const id = parseInt(req.params.id, 10) || 0;
  const r = await db.getInquiry(id);
  await db.deleteInquiry(id);
  await db.logActivity(config.adminUser, 'deleted', 'inquiry', id, r ? `Deleted ${r.ref} (${r.name})` : 'Deleted enquiry');
  res.redirect(303, '/admin/inquiries');
}));

// ---------- EMPLOYEES & TEAM (/admin/employees) ----------
function parseEmployee(body) {
  const clean = (v, max) => String(v || '').trim().replace(/\s+/g, ' ').slice(0, max);
  const full_name = clean(body.full_name, 120);
  const email = clean(body.email, 254);
  const phone = clean(body.phone, 40);
  const job_title = clean(body.job_title, 120);
  const department = DEPARTMENTS.includes(body.department) ? body.department : 'Other';
  const status = EMP_STATUSES.includes(body.status) ? body.status : 'active';
  const hire_date = /^\d{4}-\d{2}-\d{2}$/.test(String(body.hire_date || '')) ? String(body.hire_date) : null;
  const location = clean(body.location, 120);
  const languages = clean(body.languages, 200);
  const notes = String(body.notes || '').trim().slice(0, 4000);

  const errors = [];
  if (full_name.length < 2) errors.push('Full name must be at least 2 characters.');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('Please enter a valid email address.');

  return {
    errors,
    data: {
      full_name,
      email: email || null,
      phone: phone || null,
      job_title: job_title || null,
      department,
      status,
      hire_date,
      location: location || null,
      languages: languages || null,
      notes: notes || null,
    },
  };
}

function employeeFormView(emp, actionUrl, csrf, errors = []) {
  return h`
  ${errors.length ? h`<div class="alert">${errors.join(' ')}</div>` : ''}
  <form method="post" action="${actionUrl}" enctype="multipart/form-data" class="emp-form">
    <input type="hidden" name="_csrf" value="${csrf}">
    <div class="photo-field">
      ${empAvatar(emp, true)}
      <div class="photo-controls">
        <label>Profile Picture (JPG, PNG, WebP &middot; max 2 MB)
          <input type="file" name="photo" accept=".jpg,.jpeg,.png,.webp">
        </label>
        ${emp && emp.photo_stored ? h`<label class="check-inline"><input type="checkbox" name="remove_photo" value="1"> Remove current photo</label>` : ''}
      </div>
    </div>
    <div class="form-grid-2">
      <label>Full Name *<input name="full_name" value="${emp.full_name || ''}" required maxlength="120" placeholder="e.g. Li Wei"></label>
      <label>Job Title / Role<input name="job_title" value="${emp.job_title || ''}" maxlength="120" placeholder="e.g. Senior Sourcing Specialist"></label>
      <label>Department<select name="department">${DEPARTMENTS.map((d) => h`<option value="${d}"${(emp.department || 'Sourcing') === d ? raw(' selected') : ''}>${d}</option>`)}</select></label>
      <label>Status<select name="status">${EMP_STATUSES.map((s) => h`<option value="${s}"${(emp.status || 'active') === s ? raw(' selected') : ''}>${s}</option>`)}</select></label>
      <label>Work Email<input type="email" name="email" value="${emp.email || ''}" maxlength="254" placeholder="name@nexovaglobal.com"></label>
      <label>Phone / WhatsApp / WeChat<input name="phone" value="${emp.phone || ''}" maxlength="40" placeholder="+86 138 0000 0000"></label>
      <label>Office / City Location<input name="location" value="${emp.location || ''}" maxlength="120" placeholder="e.g. Guangzhou / Yiwu / Shenzhen"></label>
      <label>Hire Date<input type="date" name="hire_date" value="${emp.hire_date || ''}"></label>
      <label class="wide">Languages Spoken<input name="languages" value="${emp.languages || ''}" maxlength="200" placeholder="e.g. English, Mandarin, Cantonese"></label>
      <label class="wide">Internal Notes / Specialisations<textarea name="notes" rows="4" maxlength="4000" placeholder="Product categories, factory regions, certifications, etc.">${emp.notes || ''}</textarea></label>
    </div>
    <div class="form-row-actions">
      <button class="btn btn-primary" type="submit">Save Employee</button>
      <a class="btn btn-ghost" href="/admin/employees">Cancel</a>
    </div>
  </form>`;
}

router.get('/employees', requireAuth, wrap(async (req, res) => {
  const status = EMP_STATUSES.includes(req.query.status) ? req.query.status : '';
  const department = DEPARTMENTS.includes(req.query.department) ? req.query.department : '';
  const q = String(req.query.q || '').slice(0, 80);

  const [employees, openCounts] = await Promise.all([
    db.listEmployees({ status, department, q }),
    db.getEmployeeOpenCounts(),
  ]);
  const activeCount = employees.filter((e) => e.status === 'active').length;
  const leaveCount = employees.filter((e) => e.status === 'on-leave').length;

  const body = h`
<div class="stats">
  <a class="stat" href="/admin/employees"><b>${employees.length}</b><span>Shown</span></a>
  <a class="stat" href="/admin/employees?status=active"><b>${activeCount}</b><span>Active</span></a>
  <a class="stat" href="/admin/employees?status=on-leave"><b>${leaveCount}</b><span>On Leave</span></a>
</div>
<div class="panel">
  <div class="panel-head">
    <h2>Team Directory</h2>
    <a class="btn btn-accent btn-sm" href="/admin/employees/new">+ Add Employee</a>
  </div>
  <form class="filters" method="get" action="/admin/employees">
    <input name="q" value="${q}" placeholder="Search name, role, email, city" maxlength="80">
    <select name="department"><option value="">All departments</option>${DEPARTMENTS.map((d) => h`<option value="${d}"${d === department ? raw(' selected') : ''}>${d}</option>`)}</select>
    <select name="status"><option value="">All statuses</option>${EMP_STATUSES.map((s) => h`<option value="${s}"${s === status ? raw(' selected') : ''}>${s}</option>`)}</select>
    <button class="btn btn-primary" type="submit">Filter</button>
    ${status || department || q ? h`<a class="btn btn-ghost" href="/admin/employees">Reset</a>` : ''}
  </form>
  <div class="tablewrap"><table><thead><tr><th>Name</th><th>Role / Department</th><th>Contact</th><th>Location &amp; Languages</th><th>Open Enquiries</th><th>Status</th></tr></thead><tbody>
  ${employees.length
    ? employees.map((e) => h`<tr>
      <td><div class="emp-cell">${empAvatar(e)}<div><a href="/admin/employees/${e.id}"><strong>${e.full_name}</strong></a>${e.hire_date ? h`<br><small>Joined ${e.hire_date}</small>` : ''}</div></div></td>
      <td>${e.job_title || '—'}<br><small>${e.department}</small></td>
      <td>${e.email ? h`<a href="mailto:${e.email}">${e.email}</a>` : '—'}${e.phone ? h`<br><small>${e.phone}</small>` : ''}</td>
      <td>${e.location || '—'}${e.languages ? h`<br><small>${e.languages}</small>` : ''}</td>
      <td><a href="/admin/inquiries?assigned=${e.id}"><strong>${openCounts[e.id] || 0}</strong> open</a></td>
      <td><span class="badge emp-${e.status}">${e.status}</span></td>
    </tr>`)
    : h`<tr><td colspan="6">No employees added yet. <a href="/admin/employees/new">Add your first employee</a>.</td></tr>`}
  </tbody></table></div>
</div>`;

  res.send(page('Employees & Team', body, req.session, 'employees'));
}));

router.get('/employees/new', requireAuth, (req, res) => {
  const body = h`<p class="back-link"><a href="/admin/employees">&larr; Back to Team Directory</a></p>
<div class="panel narrow-panel"><h2>Add New Employee</h2>${employeeFormView({}, '/admin/employees', req.session.csrf)}</div>`;
  res.send(page('Add Employee', body, req.session, 'employees'));
});

router.post('/employees', requireAuth, handlePhotoUpload, requireCsrf, wrap(async (req, res) => {
  const { errors, data } = parseEmployee(req.body);
  if (req.uploadError) errors.push(req.uploadError);
  let photoBuf = null; let photoExt = null;
  if (req.file) {
    photoExt = sec.checkImageUpload(req.file);
    if (!photoExt) errors.push('Invalid image file. Only JPG, PNG, and WebP are allowed.');
    else photoBuf = req.file.buffer;
  }
  if (errors.length) {
    const body = h`<p class="back-link"><a href="/admin/employees">&larr; Back to Team Directory</a></p>
<div class="panel narrow-panel"><h2>Add New Employee</h2>${employeeFormView(data, '/admin/employees', req.session.csrf, errors)}</div>`;
    return res.status(422).send(page('Add Employee', body, req.session, 'employees'));
  }
  let photoStored = null;
  if (photoBuf) {
    photoStored = crypto.randomBytes(16).toString('hex') + '.' + photoExt;
    await db.uploadEmployeePhoto(photoStored, photoBuf, photoExt);
  }
  try {
    const created = await db.createEmployee({ ...data, photo_stored: photoStored });
    await db.logActivity(config.adminUser, 'created', 'employee', created.id, `${created.full_name} (${created.department})`);
    res.redirect(303, `/admin/employees/${created.id}`);
  } catch (e) {
    if (photoStored) await db.deleteEmployeePhoto(photoStored).catch(() => {});
    throw e;
  }
}));

router.get('/employees/:id/photo', requireAuth, wrap(async (req, res) => {
  const emp = await db.getEmployee(parseInt(req.params.id, 10) || 0);
  if (!emp || !emp.photo_stored || !/^[a-f0-9]{32}\.(jpg|jpeg|png|webp)$/.test(emp.photo_stored)) return res.sendStatus(404);
  const buf = await db.downloadEmployeePhoto(emp.photo_stored);
  if (!buf) return res.sendStatus(404);
  const ext = emp.photo_stored.split('.').pop();
  res.set({
    'Content-Type': PHOTO_MIME[ext] || 'image/jpeg',
    'Content-Length': String(buf.length),
    'Cache-Control': 'private, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
  });
  res.send(buf);
}));

router.get('/employees/export.csv', requireAuth, wrap(async (req, res) => {
  const cols = ['id', 'full_name', 'job_title', 'department', 'status', 'email', 'phone', 'location', 'languages', 'hire_date', 'notes', 'created_at'];
  const rows = await db.listEmployees();
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="nexova-employees.csv"' });
  res.send('\ufeff' + [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\r\n'));
}));

router.get('/employees/:id', requireAuth, wrap(async (req, res) => {
  const id = parseInt(req.params.id, 10) || 0;
  const [emp, assigned] = await Promise.all([
    db.getEmployee(id),
    db.listInquiries({ assignedTo: String(id), pageSize: 20 }),
  ]);
  if (!emp) return res.status(404).send(page('Not found', h`<div class="panel"><p>Employee not found. <a href="/admin/employees">Back</a></p></div>`, req.session, 'employees'));

  const body = h`
<p class="back-link"><a href="/admin/employees">&larr; Back to Team Directory</a></p>
<div class="dash-grid dash-2-1">
  <div class="panel">
    <div class="panel-head"><h2>Edit Employee Profile</h2><span class="badge emp-${emp.status}">${emp.status}</span></div>
    ${employeeFormView(emp, `/admin/employees/${emp.id}`, req.session.csrf)}
  </div>
  <div>
    <div class="panel">
      <div class="panel-head"><h2>Assigned Enquiries (${assigned.total})</h2><a href="/admin/inquiries?assigned=${emp.id}">Filter &rarr;</a></div>
      ${assigned.rows.length
    ? h`<ul class="mini-list">${assigned.rows.map((r) => h`<li><div><a href="/admin/inquiries/${r.id}"><strong>${r.ref}</strong> &mdash; ${r.name}</a><br><small>${r.product || r.type}</small></div><span class="badge s-${r.status}">${r.status}</span></li>`)}</ul>`
    : h`<p class="empty-chart">No enquiries assigned to ${emp.full_name} yet.</p>`}
    </div>
    <form method="post" action="/admin/employees/${emp.id}/delete" class="panel danger-panel">
      <input type="hidden" name="_csrf" value="${req.session.csrf}">
      <button class="btn btn-danger btn-block" type="submit" data-confirm="Remove ${emp.full_name} from the team? Their assigned enquiries will become unassigned.">Delete Employee</button>
    </form>
  </div>
</div>`;

  res.send(page(emp.full_name, body, req.session, 'employees'));
}));

router.post('/employees/:id', requireAuth, handlePhotoUpload, requireCsrf, wrap(async (req, res) => {
  const id = parseInt(req.params.id, 10) || 0;
  const existing = await db.getEmployee(id);
  if (!existing) return res.sendStatus(404);
  const { errors, data } = parseEmployee(req.body);
  if (req.uploadError) errors.push(req.uploadError);
  let photoBuf = null; let photoExt = null;
  if (req.file) {
    photoExt = sec.checkImageUpload(req.file);
    if (!photoExt) errors.push('Invalid image file. Only JPG, PNG, and WebP are allowed.');
    else photoBuf = req.file.buffer;
  }
  if (errors.length) {
    const body = h`<p class="back-link"><a href="/admin/employees">&larr; Back to Team Directory</a></p>
<div class="panel narrow-panel"><h2>Edit Employee Profile</h2>${employeeFormView({ ...existing, ...data }, `/admin/employees/${id}`, req.session.csrf, errors)}</div>`;
    return res.status(422).send(page('Edit Employee', body, req.session, 'employees'));
  }
  let nextPhoto = existing.photo_stored || null;
  let newUploaded = null;
  if (photoBuf) {
    newUploaded = crypto.randomBytes(16).toString('hex') + '.' + photoExt;
    await db.uploadEmployeePhoto(newUploaded, photoBuf, photoExt);
    nextPhoto = newUploaded;
  } else if (req.body.remove_photo === '1') {
    nextPhoto = null;
  }
  try {
    await db.updateEmployee(id, { ...data, photo_stored: nextPhoto });
    if (existing.photo_stored && existing.photo_stored !== nextPhoto) {
      await db.deleteEmployeePhoto(existing.photo_stored).catch(() => {});
    }
  } catch (e) {
    if (newUploaded) await db.deleteEmployeePhoto(newUploaded).catch(() => {});
    throw e;
  }
  await db.logActivity(config.adminUser, 'updated', 'employee', id, `${data.full_name} (${data.department}, ${data.status})`);
  res.redirect(303, `/admin/employees/${id}`);
}));

router.post('/employees/:id/delete', requireAuth, requireCsrf, wrap(async (req, res) => {
  const id = parseInt(req.params.id, 10) || 0;
  const emp = await db.getEmployee(id);
  await db.deleteEmployee(id);
  await db.logActivity(config.adminUser, 'deleted', 'employee', id, emp ? `Removed ${emp.full_name}` : 'Removed employee');
  res.redirect(303, '/admin/employees');
}));

// ---------- ACTIVITY LOG (/admin/activity) ----------
router.get('/activity', requireAuth, wrap(async (req, res) => {
  const rows = await db.listActivity({ limit: 150 });
  const body = h`<div class="panel">
  <div class="panel-head"><h2>Audit &amp; Activity Log</h2><span class="pill">Last ${rows.length} events</span></div>
  <div class="tablewrap"><table><thead><tr><th>Time (UTC)</th><th>Actor</th><th>Action</th><th>Entity</th><th>Details</th></tr></thead><tbody>
  ${rows.length
    ? rows.map((a) => h`<tr><td><small>${a.created_at}</small></td><td><strong>${a.actor}</strong></td><td>${a.action}</td><td>${a.entity}${a.entity_id ? ' #' + a.entity_id : ''}</td><td>${a.detail || ''}</td></tr>`)
    : h`<tr><td colspan="5">No activity logged yet.</td></tr>`}
  </tbody></table></div>
</div>`;
  res.send(page('Activity Log', body, req.session, 'activity'));
}));

// ---------- ATTACHMENTS & CSV ----------
router.get('/files/:id', requireAuth, wrap(async (req, res) => {
  const r = await db.getInquiry(parseInt(req.params.id, 10) || 0);
  if (!r || !r.file_stored || !/^[a-f0-9]{32}\.[a-z]{3,4}$/.test(r.file_stored)) return res.sendStatus(404);
  const buf = await db.downloadAttachment(r.file_stored);
  if (!buf) return res.sendStatus(404);
  const safeName = (r.file_name || r.file_stored).replace(/[^\w.\- ]/g, '_');
  res.set({
    'Content-Type': 'application/octet-stream',
    'Content-Disposition': `attachment; filename="${safeName}"`,
    'Content-Length': String(buf.length),
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
  });
  res.send(buf);
}));

const csvCell = (v) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
};
router.get('/export.csv', requireAuth, wrap(async (req, res) => {
  const cols = ['ref', 'type', 'created_at', 'status', 'priority', 'assigned_to', 'follow_up_date', 'name', 'company', 'email', 'phone', 'country', 'city', 'product', 'quantity', 'budget', 'timeline', 'shipping', 'details', 'comments', 'extra', 'file_name', 'notes'];
  const rows = await db.exportInquiries(cols);
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="nexova-enquiries.csv"' });
  res.send('\ufeff' + [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\r\n'));
}));

setInterval(() => {
  db.cleanupExpired().catch(() => {});
}, 15 * 60 * 1000).unref();

module.exports = router;
