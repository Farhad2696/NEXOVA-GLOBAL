'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const config = require('./config');
const db = require('./db');
const { h, raw, esc } = require('./views/html');
const sec = require('./security');

const router = express.Router();
const SESSION_MS = 8 * 60 * 60 * 1000;
const STATUSES = ['new', 'in-progress', 'quoted', 'won', 'closed', 'spam'];
const UPLOAD_DIR = path.join(config.dataDir, 'uploads');
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', 12);

router.use((req, res, next) => {
  res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
  next();
});

// ---------- helpers ----------
function page(title, content, session) {
  return h`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>${title} | NEXOVA Admin</title><link rel="icon" href="/img/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/css/admin.css"><script src="/js/admin.js" defer></script></head>
<body><header class="ad-head"><strong>NEXOVA GLOBAL &middot; Admin</strong>
${session ? h`<nav><a href="/admin">Enquiries</a><a href="/admin/export.csv">Export CSV</a><a href="/" target="_blank" rel="noopener">View site</a>
<form method="post" action="/admin/logout" class="inline"><input type="hidden" name="_csrf" value="${session.csrf}"><button type="submit" class="linkbtn">Log out</button></form></nav>` : ''}</header>
<main class="ad-main">${content}</main></body></html>`.s;
}

function getSession(req) {
  const id = req.cookies.ng_admin;
  if (!id || !/^[a-f0-9]{64}$/.test(id)) return null;
  const row = db.prepare('SELECT id, csrf, expires_at FROM sessions WHERE id = ?').get(sec.hmac('sess:' + id));
  if (!row || row.expires_at < Date.now()) return null;
  return row;
}

function requireAuth(req, res, next) {
  const s = getSession(req);
  if (!s) return res.redirect(303, '/admin/login');
  req.session = s;
  next();
}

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
${config.adminPasswordHash ? '' : h`<p class="alert">Admin is disabled: set ADMIN_PASSWORD_HASH (run <code>npm run setup</code>).</p>`}
<form method="post" action="/admin/login" autocomplete="off"><input type="hidden" name="_csrf" value="${csrf}">
<label>Username<input name="username" required maxlength="64" autocomplete="username"></label>
<label>Password<input type="password" name="password" required maxlength="200" autocomplete="current-password"></label>
<button class="btn" type="submit">Sign in</button></form></section>`);

router.get('/login', (req, res) => {
  if (getSession(req)) return res.redirect(303, '/admin');
  res.send(loginForm(sec.csrfToken(req, res)));
});

router.post('/login', loginLimiter, async (req, res) => {
  const fail = (msg, code = 401) => res.status(code).send(loginForm(sec.csrfToken(req, res), msg));
  if (!sec.sameOrigin(req) || !sec.verifyCsrf(req)) return fail('Session expired. Please try again.', 403);
  const ip = sec.ipHash(req);
  const now = Date.now();
  const rec = db.prepare('SELECT fails, locked_until FROM login_attempts WHERE ip_hash = ?').get(ip);
  if (rec && rec.locked_until > now) return fail('Too many failed attempts. Please wait 15 minutes.', 429);
  const u = String(req.body.username || '').slice(0, 64);
  const p = String(req.body.password || '').slice(0, 200);
  const userOk = sec.safeEq(sec.hmac('u:' + u), sec.hmac('u:' + config.adminUser));
  const passOk = await bcrypt.compare(p, config.adminPasswordHash || DUMMY_HASH);
  if (!(userOk && passOk && config.adminPasswordHash)) {
    const fails = (rec ? rec.fails : 0) + 1;
    const lock = fails >= 5 ? now + 15 * 60 * 1000 : 0;
    db.prepare('INSERT INTO login_attempts (ip_hash, fails, locked_until) VALUES (?,?,?) ON CONFLICT(ip_hash) DO UPDATE SET fails=?, locked_until=?')
      .run(ip, lock ? 0 : fails, lock, lock ? 0 : fails, lock);
    return fail('Invalid username or password.');
  }
  db.prepare('DELETE FROM login_attempts WHERE ip_hash = ?').run(ip);
  const id = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions (id, csrf, expires_at) VALUES (?,?,?)').run(sec.hmac('sess:' + id), crypto.randomBytes(24).toString('hex'), now + SESSION_MS);
  res.cookie('ng_admin', id, { ...sec.cookieBase(), sameSite: 'strict', maxAge: SESSION_MS, path: '/admin' });
  res.redirect(303, '/admin');
});

router.post('/logout', requireAuth, requireCsrf, (req, res) => {
  db.prepare('DELETE FROM sessions WHERE id = ?').run(req.session.id);
  res.clearCookie('ng_admin', { path: '/admin' });
  res.redirect(303, '/admin/login');
});

// ---------- inquiries ----------
const PAGE_SIZE = 25;
router.get('/', requireAuth, (req, res) => {
  const status = STATUSES.includes(req.query.status) ? req.query.status : '';
  const type = ['quote', 'quick', 'contact', 'visit'].includes(req.query.type) ? req.query.type : '';
  const q = String(req.query.q || '').slice(0, 80);
  const pg = Math.max(1, parseInt(req.query.page, 10) || 1);
  const where = []; const params = [];
  if (status) { where.push('status = ?'); params.push(status); }
  if (type) { where.push('type = ?'); params.push(type); }
  if (q) { where.push('(name LIKE ? OR company LIKE ? OR email LIKE ? OR ref LIKE ? OR product LIKE ?)'); const l = `%${q.replace(/[%_\\]/g, '')}%`; params.push(l, l, l, l, l); }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const total = db.prepare(`SELECT COUNT(*) c FROM inquiries ${w}`).get(...params).c;
  const rows = db.prepare(`SELECT id, ref, type, created_at, name, company, email, country, product, status, file_name FROM inquiries ${w} ORDER BY id DESC LIMIT ? OFFSET ?`).all(...params, PAGE_SIZE, (pg - 1) * PAGE_SIZE);
  const counts = Object.fromEntries(db.prepare('SELECT status, COUNT(*) c FROM inquiries GROUP BY status').all().map((r) => [r.status, r.c]));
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
});

router.get('/inquiries/:id', requireAuth, (req, res) => {
  const r = db.prepare('SELECT * FROM inquiries WHERE id = ?').get(parseInt(req.params.id, 10) || 0);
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
});

router.post('/inquiries/:id', requireAuth, requireCsrf, (req, res) => {
  const id = parseInt(req.params.id, 10) || 0;
  const status = STATUSES.includes(req.body.status) ? req.body.status : 'new';
  const notes = String(req.body.notes || '').slice(0, 4000);
  db.prepare('UPDATE inquiries SET status = ?, notes = ? WHERE id = ?').run(status, notes, id);
  res.redirect(303, `/admin/inquiries/${id}`);
});

router.post('/inquiries/:id/delete', requireAuth, requireCsrf, (req, res) => {
  const id = parseInt(req.params.id, 10) || 0;
  const r = db.prepare('SELECT file_stored FROM inquiries WHERE id = ?').get(id);
  if (r && r.file_stored && /^[a-f0-9]{32}\.[a-z]{3,4}$/.test(r.file_stored)) fs.rmSync(path.join(UPLOAD_DIR, r.file_stored), { force: true });
  db.prepare('DELETE FROM inquiries WHERE id = ?').run(id);
  res.redirect(303, '/admin');
});

router.get('/files/:id', requireAuth, (req, res) => {
  const r = db.prepare('SELECT file_name, file_stored FROM inquiries WHERE id = ?').get(parseInt(req.params.id, 10) || 0);
  if (!r || !r.file_stored || !/^[a-f0-9]{32}\.[a-z]{3,4}$/.test(r.file_stored)) return res.sendStatus(404);
  const safeName = r.file_name.replace(/[^\w.\- ]/g, '_');
  res.set({ 'Content-Type': 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox" });
  res.download(path.join(UPLOAD_DIR, r.file_stored), safeName, (err) => { if (err && !res.headersSent) res.sendStatus(404); });
});

const csvCell = (v) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // neutralise spreadsheet formula injection
  return '"' + s.replace(/"/g, '""') + '"';
};
router.get('/export.csv', requireAuth, (req, res) => {
  const cols = ['ref', 'type', 'created_at', 'status', 'name', 'company', 'email', 'phone', 'country', 'city', 'product', 'quantity', 'budget', 'timeline', 'shipping', 'details', 'comments', 'extra', 'file_name', 'notes'];
  const rows = db.prepare(`SELECT ${cols.join(',')} FROM inquiries ORDER BY id DESC`).all();
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="nexova-enquiries.csv"' });
  res.send('\ufeff' + [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\r\n'));
});

setInterval(() => {
  try {
    db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
    db.prepare('DELETE FROM login_attempts WHERE locked_until < ? AND fails = 0').run(Date.now());
  } catch { /* ignore */ }
}, 15 * 60 * 1000).unref();

module.exports = router;
