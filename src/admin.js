'use strict';
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const config = require('./config');
const db = require('./db');
const { h, raw } = require('./views/html');
const sec = require('./security');

const router = express.Router();
const SESSION_MS = 8 * 60 * 60 * 1000;
const STATUSES = ['new', 'in-progress', 'quoted', 'won', 'closed', 'spam'];
const DUMMY_HASH = '$2b$12$kOdJiQkmvv2u6crOQkifXuNXzzn9D3eemBe1mt5Y6nNpMiX8vqO6C';
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

router.use((req, res, next) => {
  res.set({ 'Cache-Control': 'no-store, no-cache, must-revalidate', 'Pragma': 'no-cache', 'X-Robots-Tag': 'noindex, nofollow' });
  res.removeHeader('ETag');
  next();
});

// ---------- helpers ----------
function page(title, content, session) {
  return h`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>${title} | NEXOVA Admin</title><link rel="icon" href="/img/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/css/admin.css?v=2"><script src="/js/admin.js?v=2" defer></script></head>
<body><header class="adm-topbar"><strong>NEXOVA GLOBAL &middot; Admin</strong>
${session ? h`<nav><a href="/admin">Enquiries</a><a href="/admin/export.csv">Export CSV</a><a href="/" target="_blank" rel="noopener">View site</a>
<form method="post" action="/admin/logout" class="inline"><input type="hidden" name="_csrf" value="${session.csrf}"><button type="submit" class="linkbtn">Log out</button></form></nav>` : ''}</header>
<main class="adm-shell">${content}</main></body></html>`.s;
}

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
    return res.status(403).send(page('Forbidden', h`<p class="alert">Invalid or expired request. <a href="/admin">Go back</a>.</p>`, req.session));
  }
  next();
}

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false, message: 'Too many attempts. Try again later.' });

// ---------- login / logout ----------
const loginForm = (csrf, error) => page('Sign in', h`<section class="login"><h1>Staff sign in</h1>
${error ? h`<p class="alert" role="alert">${error}</p>` : ''}
${config.adminPasswordHash ? '' : h`<p class="alert">Admin is disabled: set <code>ADMIN_PASSWORD_HASH</code> in Environment Variables.</p>`}
${db.mode === 'unconfigured' ? h`<p class="alert">Database is not connected yet: add <code>SUPABASE_URL</code>, <code>SUPABASE_PUBLISHABLE_KEY</code>, <code>SUPABASE_SERVER_EMAIL</code>, and <code>SUPABASE_SERVER_PASSWORD</code> in Vercel Environment Variables.</p>` : ''}
<form method="post" action="/admin/login" autocomplete="off"><input type="hidden" name="_csrf" value="${csrf}">
<label>Username<input name="username" required maxlength="64" autocomplete="username"></label>
<label>Password<input type="password" name="password" required maxlength="200" autocomplete="current-password"></label>
<button class="btn" type="submit">Sign in</button></form></section>`);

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
  res.cookie('ng_admin', id, { ...sec.cookieBase(), sameSite: 'strict', maxAge: SESSION_MS, path: '/admin' });
  res.redirect(303, '/admin');
}));

router.post('/logout', requireAuth, requireCsrf, wrap(async (req, res) => {
  await db.deleteSession(req.session.id);
  res.clearCookie('ng_admin', { path: '/admin' });
  res.redirect(303, '/admin/login');
}));

// ---------- inquiries ----------
const PAGE_SIZE = 25;
router.get('/', requireAuth, wrap(async (req, res) => {
  const status = STATUSES.includes(req.query.status) ? req.query.status : '';
  const type = ['quote', 'quick', 'contact', 'visit'].includes(req.query.type) ? req.query.type : '';
  const q = String(req.query.q || '').slice(0, 80);
  const pg = Math.max(1, parseInt(req.query.page, 10) || 1);
  const { rows, total, counts } = await db.listInquiries({ status, type, q, page: pg, pageSize: PAGE_SIZE });
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const qs = (o) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries({ status, type, q, ...o })) if (v) p.set(k, String(v)); const s = p.toString(); return s ? '?' + s : ''; };
  res.send(page('Enquiries', h`<h1>Enquiries <small>(${total})</small></h1>
<div class="stats">${STATUSES.map((s) => h`<a class="stat" href="/admin?status=${s}"><b>${counts[s] || 0}</b><span>${s}</span></a>`)}</div>
<form class="filters" method="get" action="/admin"><input name="q" value="${q}" placeholder="Search name, company, email, ref" maxlength="80">
<select name="status"><option value="">All statuses</option>${STATUSES.map((s) => h`<option${s === status ? raw(' selected') : ''}>${s}</option>`)}</select>
<select name="type"><option value="">All types</option>${['quote', 'quick', 'contact', 'visit'].map((s) => h`<option${s === type ? raw(' selected') : ''}>${s}</option>`)}</select><button class="btn" type="submit">Filter</button></form>
<div class="tablewrap"><table><thead><tr><th>Ref</th><th>Date (UTC)</th><th>Type</th><th>Name / Company</th><th>Email</th><th>Country</th><th>Product</th><th>Status</th></tr></thead><tbody>
${rows.length ? rows.map((r) => h`<tr><td><a href="/admin/inquiries/${r.id}">${r.ref}</a>${r.file_name ? ' \u{1F4CE}' : ''}</td><td>${r.created_at}</td><td>${r.type}</td><td>${r.name}<br><small>${r.company || ''}</small></td><td>${r.email}</td><td>${r.country || ''}</td><td>${r.product || ''}</td><td><span class="badge s-${r.status}">${r.status}</span></td></tr>`) : h`<tr><td colspan="8">No enquiries found.</td></tr>`}
</tbody></table></div>
<p class="pager">${pg > 1 ? h`<a href="/admin${qs({ page: pg - 1 })}">&larr; Prev</a>` : ''} Page ${pg} of ${pages} ${pg < pages ? h`<a href="/admin${qs({ page: pg + 1 })}">Next &rarr;</a>` : ''}</p>`, req.session));
}));

router.get('/inquiries/:id', requireAuth, wrap(async (req, res) => {
  const r = await db.getInquiry(parseInt(req.params.id, 10) || 0);
  if (!r) return res.status(404).send(page('Not found', h`<p>Enquiry not found. <a href="/admin">Back</a></p>`, req.session));
  const f = (k, v) => (v ? h`<tr><th>${k}</th><td class="pre">${v}</td></tr>` : '');
  res.send(page(r.ref, h`<p><a href="/admin">&larr; All enquiries</a></p><h1>${r.ref} <span class="badge s-${r.status}">${r.status}</span></h1>
<div class="tablewrap"><table class="detail"><tbody>
${f('Type', r.type)}${f('Received (UTC)', r.created_at)}${f('Name', r.name)}${f('Company', r.company)}
<tr><th>Email</th><td><a href="mailto:${r.email}">${r.email}</a></td></tr>${f('Phone', r.phone)}${f('Country', r.country)}${f('City', r.city)}
${f('Product / topic', r.product)}${f('Details', r.details)}${f('Quantity', r.quantity)}${f('Budget', r.budget)}${f('Timeline / dates', r.timeline)}${f('Shipping', r.shipping)}${f('Comments', r.comments)}${f('Extra', r.extra)}
${r.file_stored ? h`<tr><th>Attachment</th><td><a href="/admin/files/${r.id}">${r.file_name}</a> (${Math.round(r.file_size / 1024)} KB) &mdash; scan before opening</td></tr>` : ''}
</tbody></table></div>
<form method="post" action="/admin/inquiries/${r.id}" class="manage"><input type="hidden" name="_csrf" value="${req.session.csrf}">
<label>Status<select name="status">${STATUSES.map((s) => h`<option${s === r.status ? raw(' selected') : ''}>${s}</option>`)}</select></label>
<label>Internal notes<textarea name="notes" rows="5" maxlength="4000">${r.notes || ''}</textarea></label>
<button class="btn" type="submit">Save</button></form>
<form method="post" action="/admin/inquiries/${r.id}/delete" class="manage danger"><input type="hidden" name="_csrf" value="${req.session.csrf}"><button class="btn btn-danger" type="submit" data-confirm="Permanently delete this enquiry and its attachment?">Delete enquiry</button></form>`, req.session));
}));

router.post('/inquiries/:id', requireAuth, requireCsrf, wrap(async (req, res) => {
  const id = parseInt(req.params.id, 10) || 0;
  const status = STATUSES.includes(req.body.status) ? req.body.status : 'new';
  const notes = String(req.body.notes || '').slice(0, 4000);
  await db.updateInquiry(id, { status, notes });
  res.redirect(303, `/admin/inquiries/${id}`);
}));

router.post('/inquiries/:id/delete', requireAuth, requireCsrf, wrap(async (req, res) => {
  const id = parseInt(req.params.id, 10) || 0;
  await db.deleteInquiry(id);
  res.redirect(303, '/admin');
}));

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
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // neutralise spreadsheet formula injection
  return '"' + s.replace(/"/g, '""') + '"';
};
router.get('/export.csv', requireAuth, wrap(async (req, res) => {
  const cols = ['ref', 'type', 'created_at', 'status', 'name', 'company', 'email', 'phone', 'country', 'city', 'product', 'quantity', 'budget', 'timeline', 'shipping', 'details', 'comments', 'extra', 'file_name', 'notes'];
  const rows = await db.exportInquiries(cols);
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="nexova-enquiries.csv"' });
  res.send('\ufeff' + [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\r\n'));
}));

setInterval(() => {
  db.cleanupExpired().catch(() => {});
}, 15 * 60 * 1000).unref();

module.exports = router;
