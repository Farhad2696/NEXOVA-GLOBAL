'use strict';
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const rateLimit = require('express-rate-limit');
const config = require('./config');
const db = require('./db');
const { h, raw } = require('./views/html');
const charts = require('./views/charts');
const sec = require('./security');
const auth = require('./admin-auth');
const views = require('./admin-views');

const router = express.Router();
const SESSION_MS = 8 * 60 * 60 * 1000;
const { STATUSES, STATUS_LABELS, QUOTE_STATUS_LABELS, EXPENSE_CATEGORIES, INVOICE_STATUSES, page } = views;
const PRIORITIES = ['low', 'normal', 'high', 'urgent'];
const DEPARTMENTS = ['Sourcing', 'Sales', 'Quality Control', 'Logistics', 'Operations', 'Management', 'Support', 'Other'];
const EMP_STATUSES = ['active', 'on-leave', 'inactive'];
const ROLES = ['owner', 'manager', 'employee'];
const PHOTO_MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const photoUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 30, fieldSize: 16 * 1024 } }).single('photo');
const handlePhotoUpload = (req, res, next) => photoUpload(req, res, (err) => {
  if (!err) return next();
  req.uploadError = err.code === 'LIMIT_FILE_SIZE' ? 'Profile picture must be 2 MB or smaller.' : 'Could not process profile picture.';
  req.body = req.body || {};
  next();
});

const docUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 30, fieldSize: 16 * 1024 } }).single('file');
const handleDocUpload = (req, res, next) => docUpload(req, res, (err) => {
  if (!err) return next();
  req.uploadError = err.code === 'LIMIT_FILE_SIZE' ? 'File must be 5 MB or smaller.' : 'Could not process uploaded file.';
  req.body = req.body || {};
  next();
});

router.use((req, res, next) => {
  res.set({ 'Cache-Control': 'no-store, no-cache, must-revalidate', 'Pragma': 'no-cache', 'X-Robots-Tag': 'noindex, nofollow' });
  const theme = res.locals && res.locals.theme === 'light' ? 'light' : 'dark';
  const origSend = res.send.bind(res);
  res.send = (body) => {
    if (typeof body === 'string' && body.includes('<html lang="en" data-theme="dark">')) {
      body = body.replace('<html lang="en" data-theme="dark">', `<html lang="en" data-theme="${theme}">`);
    }
    return origSend(body);
  };
  next();
});

function empInitials(name) {
  const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
  return ((parts[0] ? parts[0][0] : '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
}

function empAvatar(e, large = false) {
  const cls = large ? 'avatar avatar-lg' : 'avatar';
  if (e && e.id && e.photo_stored) {
    return h`<img class="${cls}" src="/admin/employees/${e.id}/photo?v=${e.photo_stored.slice(0, 8)}" alt="${e.full_name || 'Staff'}" width="${large ? 72 : 36}" height="${large ? 72 : 36}">`;
  }
  return h`<span class="${cls} avatar-init" aria-hidden="true">${empInitials(e && e.full_name)}</span>`;
}

// ---------- auth & RBAC middlewares ----------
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
  s.notifs = await db.getSidebarNotifications(s);
  req.session = s;
  next();
});

const requireRoles = (...allowed) => (req, res, next) => {
  if (!req.session || !allowed.includes(req.session.role)) {
    return res.status(403).send(page('Access Denied', h`<div class="panel"><p class="alert">Access denied: your role (<strong>${auth.ROLE_LABELS[req.session && req.session.role] || 'User'}</strong>) does not have permission to access this area.</p><p><a class="btn btn-primary" href="/admin">Return to Dashboard</a></p></div>`, req.session));
  }
  next();
};

function requireCsrf(req, res, next) {
  if (!sec.sameOrigin(req) || typeof req.body._csrf !== 'string' || !sec.safeEq(req.session.csrf, req.body._csrf)) {
    return res.status(403).send(page('Forbidden', h`<div class="panel"><p class="alert">Invalid or expired request. <a href="/admin">Return to dashboard</a>.</p></div>`, req.session));
  }
  next();
}

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false, message: 'Too many attempts. Try again later.' });

// ---------- login / logout ----------
const loginForm = (csrf, error) => page('Team Member Login', h`<section class="login">
  <div class="login-brand"><span class="crm-logo">N</span><div><h1>Team Member Login</h1><p>NEXOVA GLOBAL | Internal Portal</p></div></div>
  ${error ? h`<p class="alert" role="alert">${error}</p>` : ''}
  ${config.adminPasswordHash ? '' : h`<p class="alert">Primary Owner login requires <code>ADMIN_PASSWORD_HASH</code> in Environment Variables.</p>`}
  ${db.mode === 'unconfigured' ? h`<p class="alert">Database not connected: add Supabase variables in Vercel Environment Variables.</p>` : ''}
  <form method="post" action="/admin/login" autocomplete="off" data-login-form><input type="hidden" name="_csrf" value="${csrf}">
    <label>Username<input name="username" required maxlength="64" autocomplete="username"></label>
    <label>Password<input type="password" name="password" required maxlength="200" autocomplete="current-password"></label>
    <button class="btn btn-primary btn-block" type="submit">Login to Portal</button>
  </form>
</section>
<div class="login-loader" id="login-loader" aria-hidden="true" aria-live="polite">
  <div class="login-loader-card">
    <iframe class="login-lottie" src="https://lottie.host/embed/e7385feb-e665-4483-9e17-305b37951670/qKtUj5EhVp.lottie" title="Signing in animation" loading="eager" tabindex="-1"></iframe>
    <p class="login-loader-txt">Signing in to NEXOVA Portal...</p>
  </div>
</div>`);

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

  const user = await auth.authenticateUser(req.body.username, req.body.password);
  if (!user) {
    const fails = (rec ? rec.fails : 0) + 1;
    const lock = fails >= 5 ? now + 15 * 60 * 1000 : 0;
    await db.recordLoginFail(ip, lock ? 0 : fails, lock);
    return fail('Invalid username or password, or account is inactive.');
  }
  await db.clearLoginAttempt(ip);
  const id = crypto.randomBytes(32).toString('hex');
  await db.createSession(sec.hmac('sess:' + id), crypto.randomBytes(24).toString('hex'), now + SESSION_MS, user);
  await db.logActivity(user.username, 'login', 'auth', user.employee_id, `Signed in as ${auth.ROLE_LABELS[user.role]}`);
  res.cookie('ng_admin', id, { ...sec.cookieBase(), sameSite: 'strict', maxAge: SESSION_MS, path: '/admin' });
  res.redirect(303, '/admin');
}));

router.post('/logout', requireAuth, requireCsrf, wrap(async (req, res) => {
  await db.deleteSession(req.session.id);
  await db.logActivity(req.session.username, 'logout', 'auth', req.session.employee_id, 'Signed out');
  res.clearCookie('ng_admin', { path: '/admin' });
  res.redirect(303, '/admin/login');
}));

router.get('/api/notifications', requireAuth, (req, res) => {
  const n = req.session.notifs || {};
  res.json({ inquiriesBadge: n.inquiriesBadge || 0, quotationsBadge: n.quotationsBadge || 0 });
});

// ---------- ROLE-AWARE DASHBOARD (/admin) ----------
router.get('/', requireAuth, wrap(async (req, res) => {
  if (req.query.status || req.query.type || req.query.q || req.query.page) {
    const qs = new URLSearchParams(req.query).toString();
    return res.redirect(302, '/admin/inquiries' + (qs ? '?' + qs : ''));
  }
  const flashMsg = req.cookies && req.cookies.ng_flash ? String(req.cookies.ng_flash).slice(0, 240) : '';
  if (flashMsg) res.clearCookie('ng_flash', { path: '/admin' });
  const banner = flashMsg ? h`<div class="flash-ok" role="status">${flashMsg}</div>` : '';

  const [data, settings] = await Promise.all([db.getRoleDashboard(req.session), db.getSettings()]);
  if (req.session.role === 'owner') {
    return res.send(page('Owner Dashboard', h`${banner}${views.renderOwnerDashboard(data, settings.default_currency || 'USD')}`, req.session, 'dashboard'));
  }
  if (req.session.role === 'manager') {
    return res.send(page('Manager Dashboard', h`${banner}${views.renderManagerDashboard(data)}`, req.session, 'dashboard'));
  }
  res.send(page('My Dashboard', h`${banner}${views.renderEmployeeDashboard(data)}`, req.session, 'dashboard'));
}));

// ---------- ENQUIRIES & TASKS (/admin/inquiries) ----------
const PAGE_SIZE = 25;
router.get('/inquiries', requireAuth, wrap(async (req, res) => {
  const isEmp = req.session.role === 'employee';
  const status = STATUSES.includes(req.query.status) ? req.query.status : '';
  const type = ['quote', 'quick', 'contact', 'visit'].includes(req.query.type) ? req.query.type : '';
  const priority = PRIORITIES.includes(req.query.priority) ? req.query.priority : '';
  // Team Members can ONLY see enquiries assigned to them!
  const assignedTo = isEmp
    ? String(req.session.employee_id || -1)
    : (req.query.assigned === 'unassigned' || /^\d+$/.test(String(req.query.assigned || '')) ? String(req.query.assigned) : '');
  const q = String(req.query.q || '').slice(0, 80);
  const pg = Math.max(1, parseInt(req.query.page, 10) || 1);

  const [{ rows, total, counts }, employees] = await Promise.all([
    db.listInquiries({ status, type, priority, assignedTo, q, page: pg, pageSize: PAGE_SIZE }),
    isEmp ? Promise.resolve([]) : db.listEmployees(),
  ]);
  const empMap = Object.fromEntries(employees.map((e) => [e.id, e]));
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const qs = (o) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ status, type, priority, assigned: isEmp ? '' : assignedTo, q, ...o })) if (v) p.set(k, String(v));
    const s = p.toString();
    return s ? '?' + s : '';
  };

  const body = h`
${!isEmp ? h`<div class="stats">${STATUSES.map((s) => h`<a class="stat ${status === s ? 'active' : ''}" href="/admin/inquiries?status=${s}"><b>${counts[s] || 0}</b><span>${STATUS_LABELS[s]}</span></a>`)}</div>` : ''}
<div class="panel">
  <form class="filters" method="get" action="/admin/inquiries">
    <input name="q" value="${q}" placeholder="Search name, company, ref, product" maxlength="80">
    <select name="status"><option value="">All statuses</option>${STATUSES.map((s) => h`<option value="${s}"${s === status ? raw(' selected') : ''}>${STATUS_LABELS[s]}</option>`)}</select>
    <select name="type"><option value="">All types</option>${['quote', 'quick', 'contact', 'visit'].map((s) => h`<option value="${s}"${s === type ? raw(' selected') : ''}>${s}</option>`)}</select>
    <select name="priority"><option value="">All priorities</option>${PRIORITIES.map((p) => h`<option value="${p}"${p === priority ? raw(' selected') : ''}>${p}</option>`)}</select>
    ${!isEmp ? h`<select name="assigned"><option value="">Any assignee</option><option value="unassigned"${assignedTo === 'unassigned' ? raw(' selected') : ''}>Unassigned</option>${employees.map((e) => h`<option value="${e.id}"${String(e.id) === assignedTo ? raw(' selected') : ''}>${e.full_name}</option>`)}</select>` : ''}
    <button class="btn btn-primary" type="submit">Filter</button>
    ${status || type || priority || (!isEmp && assignedTo) || q ? h`<a class="btn btn-ghost" href="/admin/inquiries">Reset</a>` : ''}
  </form>
  <div class="tablewrap"><table><thead><tr><th>Ref</th><th>Date (UTC)</th><th>Type</th><th>Customer / Country</th><th>Product</th>${!isEmp ? raw('<th>Assigned To</th>') : ''}<th>Priority</th><th>Follow-up</th><th>Status</th></tr></thead><tbody>
  ${rows.length
    ? rows.map((r) => {
      const hasUnread = req.session.notifs && req.session.notifs.unreadInquiryIds && req.session.notifs.unreadInquiryIds.has(Number(r.id));
      return h`<tr class="${hasUnread ? 'row-has-notif' : ''}">
      <td><a href="/admin/inquiries/${r.id}"><strong>${r.ref}</strong></a>${hasUnread ? h` <span class="row-notif" title="New update">NEW</span>` : ''}${r.file_name ? ' \u{1F4CE}' : ''}</td>
      <td><small>${r.created_at}</small></td>
      <td>${r.type}</td>
      <td>${r.name}<br><small>${r.company || r.country || ''}</small></td>
      <td>${r.product || ''}</td>
      ${!isEmp ? h`<td>${r.assigned_to && empMap[r.assigned_to] ? h`<span class="emp-inline">${empAvatar(empMap[r.assigned_to])}<span>${empMap[r.assigned_to].full_name}</span></span>` : h`<span class="muted">Unassigned</span>`}</td>` : ''}
      <td><span class="badge p-${r.priority || 'normal'}">${r.priority || 'normal'}</span></td>
      <td><small>${r.follow_up_date || '—'}</small></td>
      <td><span class="badge s-${r.status}">${r.status}</span></td>
    </tr>`;
    })
    : h`<tr><td colspan="${isEmp ? 8 : 9}">No matching enquiries or tasks.</td></tr>`}
  </tbody></table></div>
  <p class="pager">${pg > 1 ? h`<a href="/admin/inquiries${qs({ page: pg - 1 })}">&larr; Prev</a>` : ''} <span>Page ${pg} of ${pages} (${total} total)</span> ${pg < pages ? h`<a href="/admin/inquiries${qs({ page: pg + 1 })}">Next &rarr;</a>` : ''}</p>
</div>`;

  res.send(page(isEmp ? `My Assigned Tasks (${total})` : `Enquiries & Projects (${total})`, body, req.session, 'inquiries'));
}));

// Manager & Owner can create manual customer records
router.get('/inquiries/new', requireAuth, requireRoles('owner', 'manager'), wrap(async (req, res) => {
  const employees = await db.listEmployees({ status: 'active' });
  const body = h`<p class="back-link"><a href="/admin/inquiries">&larr; Back to Enquiries</a></p>
<div class="panel narrow-panel">
  <h2>Create Customer Record / Sourcing Enquiry</h2>
  <form method="post" action="/admin/inquiries/new" class="emp-form"><input type="hidden" name="_csrf" value="${req.session.csrf}">
    <div class="form-grid-2">
      <label>Customer Full Name *<input name="name" required maxlength="100"></label>
      <label>Company Name<input name="company" maxlength="150"></label>
      <label>Email *<input type="email" name="email" required maxlength="254"></label>
      <label>Phone / WhatsApp<input name="phone" maxlength="30"></label>
      <label>Country<input name="country" maxlength="80"></label>
      <label>Destination City<input name="city" maxlength="80"></label>
      <label>Enquiry Type<select name="type"><option value="quote">Full RFQ</option><option value="contact">Contact</option><option value="visit">Factory Visit</option></select></label>
      <label>Priority<select name="priority">${PRIORITIES.map((p) => h`<option value="${p}"${p === 'normal' ? raw(' selected') : ''}>${p}</option>`)}</select></label>
      <label>Product / Category *<input name="product" required maxlength="160"></label>
      <label>Assign To<select name="assigned_to"><option value="">— Unassigned —</option>${employees.map((e) => h`<option value="${e.id}">${e.full_name} (${auth.ROLE_LABELS[e.role]})</option>`)}</select></label>
      <label>Quantity<input name="quantity" maxlength="60"></label>
      <label>Follow-up Date<input type="date" name="follow_up_date"></label>
      <label class="wide">Product Specifications / Notes<textarea name="details" rows="4" maxlength="4000"></textarea></label>
    </div>
    <div class="form-row-actions"><button class="btn btn-primary" type="submit">Create Customer Record</button><a class="btn btn-ghost" href="/admin/inquiries">Cancel</a></div>
  </form>
</div>`;
  res.send(page('New Customer Record', body, req.session, 'inquiries'));
}));

router.post('/inquiries/new', requireAuth, requireRoles('owner', 'manager'), requireCsrf, wrap(async (req, res) => {
  const name = String(req.body.name || '').trim().slice(0, 100);
  const email = String(req.body.email || '').trim().slice(0, 254);
  if (!name || !email) return res.status(422).send(page('Error', h`<div class="panel"><p class="alert">Name and email are required.</p><a href="/admin/inquiries/new">Back</a></div>`, req.session, 'inquiries'));
  const ref = sec.makeRef();
  const created = await db.insertInquiry({
    ref,
    type: ['quote', 'contact', 'visit'].includes(req.body.type) ? req.body.type : 'quote',
    name,
    company: String(req.body.company || '').trim().slice(0, 150) || null,
    email,
    phone: String(req.body.phone || '').trim().slice(0, 30) || null,
    country: String(req.body.country || '').trim().slice(0, 80) || null,
    city: String(req.body.city || '').trim().slice(0, 80) || null,
    product: String(req.body.product || '').trim().slice(0, 160) || null,
    quantity: String(req.body.quantity || '').trim().slice(0, 60) || null,
    details: String(req.body.details || '').trim().slice(0, 4000) || null,
    manager_inq_unread: req.session.role !== 'manager',
    owner_inq_unread: req.session.role !== 'owner',
  });
  const assigned_to = /^\d+$/.test(String(req.body.assigned_to || '')) ? parseInt(req.body.assigned_to, 10) : null;
  const priority = PRIORITIES.includes(req.body.priority) ? req.body.priority : 'normal';
  const follow_up_date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body.follow_up_date || '')) ? String(req.body.follow_up_date) : null;
  await db.updateInquiry(created.id, { status: 'new', notes: '', priority, assigned_to, follow_up_date, employee_task_unread: Boolean(assigned_to) });
  await db.logActivity(req.session.username, 'created', 'inquiry', created.id, `Created customer record ${ref} (${name})`);
  res.redirect(303, `/admin/inquiries/${created.id}`);
}));

// ---------- ENQUIRY / TASK DETAIL WORKSPACE (/admin/inquiries/:id) ----------
router.get('/inquiries/:id', requireAuth, wrap(async (req, res) => {
  const id = parseInt(req.params.id, 10) || 0;
  const r = await db.getInquiry(id);
  if (!r) return res.status(404).send(page('Not found', h`<div class="panel"><p>Enquiry not found. <a href="/admin/inquiries">Back</a></p></div>`, req.session, 'inquiries'));
  if (!auth.canAccessInquiry(req.session, r)) {
    return res.status(403).send(page('Access Denied', h`<div class="panel"><p class="alert">You can only view tasks assigned to you.</p><a class="btn btn-primary" href="/admin/inquiries">Back to My Tasks</a></div>`, req.session, 'inquiries'));
  }
  await db.markInquiryNotificationsRead(req.session, id);
  req.session.notifs = await db.getSidebarNotifications(req.session);

  const isOwner = req.session.role === 'owner';
  const isMgr = req.session.role === 'manager';
  const [employees, quotes, notes, files, settings] = await Promise.all([
    isOwner || isMgr ? db.listEmployees({ status: 'active' }) : Promise.resolve([]),
    db.listQuotations({ inquiryId: id }),
    db.listInquiryNotes(id),
    db.listInquiryFiles(id),
    db.getSettings(),
  ]);
  const canApproveQuote = isOwner || (isMgr && settings.manager_can_approve_quotes === 'true');
  const f = (k, v) => (v ? h`<tr><th>${k}</th><td class="pre">${v}</td></tr>` : '');

  // Parse type-specific extra JSON (e.g. visit support checkboxes)
  let extraObj = {};
  if (r.extra) {
    try { extraObj = typeof r.extra === 'string' ? JSON.parse(r.extra) : (r.extra || {}); } catch { extraObj = {}; }
  }
  const supportServices = Array.isArray(extraObj.support) ? extraObj.support.filter(Boolean) : [];
  const vp = extraObj.visit_plan || {};
  const vpNum = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };
  const vpTotal = vpNum(vp.visa_fee) + vpNum(vp.hotel_cost) + vpNum(vp.pickup_cost) + vpNum(vp.translator_cost) + vpNum(vp.food_cost) + vpNum(vp.other_cost);
  const vpCur = vp.currency || 'USD';
  const vpStatusLabels = { draft: 'Draft', pending_review: 'Awaiting Review', revision_needed: 'Needs Revision', approved: 'Approved' };
  const vpStatus = vp.review_status || 'draft';
  const isVisit = r.type === 'visit';
  const isContact = r.type === 'contact';
  const typeTitle = isVisit ? 'Factory Visit Request Details' : isContact ? 'Contact Enquiry Details' : 'Quote Request (RFQ) Details';
  const typeBadgeLabel = isVisit ? 'Factory Visit' : isContact ? 'Contact' : 'Product RFQ';

  const body = h`
<p class="back-link"><a href="/admin/inquiries">&larr; Back to ${req.session.role === 'employee' ? 'My Tasks' : 'Enquiries CRM'}</a></p>
<div class="dash-grid dash-2-1">
  <div>
    <div class="panel">
      <div class="panel-head"><h2>${r.ref} &mdash; ${typeTitle}</h2><div><span class="badge q-approved">${typeBadgeLabel}</span> <span class="badge p-${r.priority || 'normal'}">${r.priority || 'normal'}</span> <span class="badge s-${r.status}">${r.status}</span></div></div>
      <div class="tablewrap"><table class="detail"><tbody>
        ${f('Request Type', typeBadgeLabel)}
        ${f('Received (UTC)', r.created_at)}
        ${f(isVisit ? 'Visitor Name' : 'Customer Name', r.name)}
        ${f('Company', r.company)}
        ${isOwner || isMgr ? h`<tr><th>Email</th><td><a href="mailto:${r.email}">${r.email}</a></td></tr>` : ''}
        ${isOwner || isMgr ? f('Phone / WhatsApp', r.phone) : ''}
        ${f('Country', r.country)}
        ${isVisit ? h`
          ${f('Cities / Markets to Visit', r.city)}
          ${f('Products / Industries of Interest', r.product)}
          ${f('Number of Visitors', r.quantity)}
          ${f('Preferred Travel Dates', r.timeline)}
          ${supportServices.length ? h`<tr><th>Support Services Needed</th><td><div class="visit-services">${supportServices.map((sv) => h`<span class="visit-pill">${sv}</span>`)}</div></td></tr>` : h`<tr><th>Support Services Needed</th><td><span class="muted">No specific add-on services selected</span></td></tr>`}
          ${f('Goals &amp; Visit Notes', r.details)}
          ${f('Additional Comments', r.comments)}
        ` : isContact ? h`
          ${f('Topic', r.product)}
          ${f('Message', r.details)}
          ${f('Additional Comments', r.comments)}
        ` : h`
          ${f('Destination City', r.city)}
          ${f('Product / Category', r.product)}
          ${f('Product Specifications', r.details)}
          ${f('Estimated Quantity', r.quantity)}
          ${f('Target Budget / Unit Price', r.budget)}
          ${f('Required Delivery Timeline', r.timeline)}
          ${f('Preferred Shipping Method', r.shipping)}
          ${f('Additional Comments', r.comments)}
        `}
        ${r.file_stored ? h`<tr><th>Customer File</th><td><a href="/admin/files/${r.id}">${r.file_name}</a> (${Math.round((r.file_size || 0) / 1024)} KB)</td></tr>` : ''}
      </tbody></table></div>
    </div>

    ${isVisit ? h`
    <div class="panel">
      <div class="panel-head">
        <h2>Visit, Visa &amp; Ground Support Plan</h2>
        <span class="badge q-${vpStatus}">${vpStatusLabels[vpStatus] || vpStatus}</span>
      </div>

      ${supportServices.length
        ? h`<div class="visit-services visit-mb">${supportServices.map((sv) => h`<span class="visit-pill visit-pill-lg">&#10003; ${sv}</span>`)}</div>`
        : h`<p class="empty-chart visit-mb">No extra ground services ticked by visitor yet.</p>`}

      ${vp.visa_status || vp.hotel_details || vp.pickup_details || vp.translator_details || vp.food_details || vp.itinerary_notes || vpTotal > 0 ? h`
        <div class="tablewrap visit-mb"><table class="detail"><tbody>
          ${f('Visa Status', vp.visa_status)}
          ${f('Visa Type / Invitation Letter', vp.visa_notes)}
          ${vp.visa_fee ? f('Visa Charges', `${vpCur} ${vp.visa_fee}`) : ''}
          ${f('Hotel / Residence', vp.hotel_details)}
          ${vp.hotel_cost ? f('Hotel / Residence Cost', `${vpCur} ${vp.hotel_cost}`) : ''}
          ${f('Airport Pickup & Transport', vp.pickup_details)}
          ${vp.pickup_cost ? f('Pickup / Transport Cost', `${vpCur} ${vp.pickup_cost}`) : ''}
          ${f('Translator / Interpreter', vp.translator_details)}
          ${vp.translator_cost ? f('Translator / Interpreter Cost', `${vpCur} ${vp.translator_cost}`) : ''}
          ${f('Halal Food Arrangements', vp.food_details)}
          ${vp.food_cost ? f('Food / Meals Cost', `${vpCur} ${vp.food_cost}`) : ''}
          ${vp.other_cost ? f('Other Visit Expenses', `${vpCur} ${vp.other_cost}`) : ''}
          ${f('Itinerary / Factory Schedule', vp.itinerary_notes)}
          ${vpTotal > 0 ? h`<tr><th>Total Estimated Visit Cost</th><td><strong>${vpCur} ${vpTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></td></tr>` : ''}
          ${vp.updated_by ? f('Prepared By', `${vp.updated_by}${vp.updated_at ? ' (' + vp.updated_at + ' UTC)' : ''}`) : ''}
        </tbody></table></div>` : ''}

      ${vp.review_note ? h`<div class="review-msg msg-${vpStatus} visit-mb"><strong>${vp.reviewed_by || 'Manager / Owner'} Note:</strong> ${vp.review_note}</div>` : ''}

      ${req.session.role === 'employee' ? h`
      <form method="post" action="/admin/inquiries/${r.id}/visit-plan" class="sub-form">
        <input type="hidden" name="_csrf" value="${req.session.csrf}">
        <h3>+ Update Visit &amp; Visa Details (Send for Manager Review)</h3>
        <div class="form-grid-2">
          <label>Visa Status
            <select name="visa_status">
              ${['Documents Pending', 'Applying / In Process', 'Invitation Letter Sent', 'Visa Approved', 'Visa Not Required', 'Visa Rejected'].map((opt) => h`<option value="${opt}"${vp.visa_status === opt ? raw(' selected') : ''}>${opt}</option>`)}
            </select>
          </label>
          <label>Currency
            <select name="currency">
              ${['USD', 'CNY', 'EUR', 'GBP', 'PKR'].map((c) => h`<option value="${c}"${vpCur === c ? raw(' selected') : ''}>${c}</option>`)}
            </select>
          </label>
          <label>Visa Charges<input type="number" step="0.01" min="0" name="visa_fee" value="${vp.visa_fee || ''}" placeholder="e.g. 150"></label>
          <label>Visa / Invitation Letter Notes<input name="visa_notes" maxlength="300" value="${vp.visa_notes || ''}" placeholder="e.g. Business M-Visa, invitation issued"></label>

          <label>Hotel / Residence Booking Details<input name="hotel_details" maxlength="300" value="${vp.hotel_details || ''}" placeholder="Hotel name, nights, check-in date"></label>
          <label>Hotel / Residence Cost<input type="number" step="0.01" min="0" name="hotel_cost" value="${vp.hotel_cost || ''}" placeholder="0.00"></label>

          <label>Airport Pickup &amp; Local Transport<input name="pickup_details" maxlength="300" value="${vp.pickup_details || ''}" placeholder="Airport, driver, car/van type"></label>
          <label>Pickup &amp; Transport Cost<input type="number" step="0.01" min="0" name="pickup_cost" value="${vp.pickup_cost || ''}" placeholder="0.00"></label>

          <label>Translator / Interpreter Details<input name="translator_details" maxlength="300" value="${vp.translator_details || ''}" placeholder="English-Chinese translator name & days"></label>
          <label>Translator / Interpreter Cost<input type="number" step="0.01" min="0" name="translator_cost" value="${vp.translator_cost || ''}" placeholder="0.00"></label>

          <label>Halal Food Arrangements<input name="food_details" maxlength="300" value="${vp.food_details || ''}" placeholder="Restaurants / daily meal plan"></label>
          <label>Food / Meals Cost<input type="number" step="0.01" min="0" name="food_cost" value="${vp.food_cost || ''}" placeholder="0.00"></label>

          <label>Other Misc. Visit Charges<input type="number" step="0.01" min="0" name="other_cost" value="${vp.other_cost || ''}" placeholder="0.00"></label>
          <label class="wide">Factory / Trade Fair Itinerary Notes<textarea name="itinerary_notes" rows="3" maxlength="2000" placeholder="Day 1: Arrival & hotel. Day 2: Factory tour...">${vp.itinerary_notes || ''}</textarea></label>
        </div>
        <button class="btn btn-accent" type="submit">Save &amp; Send Visit Plan for Review</button>
      </form>` : ''}

      ${isOwner || isMgr ? h`
      <form method="post" action="/admin/inquiries/${r.id}/visit-plan/review" class="sub-form">
        <input type="hidden" name="_csrf" value="${req.session.csrf}">
        <h3>Review Visit &amp; Visa Plan</h3>
        <div class="form-grid-2">
          <label>Review Decision
            <select name="review_status">
              <option value="approved"${vpStatus === 'approved' ? raw(' selected') : ''}>Approve Visit Plan</option>
              <option value="revision_needed"${vpStatus === 'revision_needed' ? raw(' selected') : ''}>Needs Revision</option>
              <option value="pending_review"${vpStatus === 'pending_review' ? raw(' selected') : ''}>Keep Pending Review</option>
            </select>
          </label>
          <label class="wide">Instruction / Feedback to Team Member<textarea name="review_note" rows="2" maxlength="2000" placeholder="e.g. Confirm hotel rate or send visit quote to visitor...">${vp.review_note || ''}</textarea></label>
        </div>
        <button class="btn btn-primary" type="submit">Save Visit Plan Review</button>
      </form>` : ''}
    </div>` : ''}

    ${(!isVisit && !isContact) || quotes.length > 0 ? h`
    <div class="panel">
      <div class="panel-head"><h2>${isVisit || isContact ? `Legacy Linked Quotations (${quotes.length})` : `Supplier Quotations (${quotes.length})`}</h2></div>
      ${quotes.length ? h`<div class="tablewrap"><table><thead><tr><th>Supplier</th><th>Unit / Total</th><th>MOQ</th><th>Status &amp; Instructions</th><th>Doc</th>${isOwner || isMgr ? raw('<th>Review / Approval</th>') : ''}</tr></thead><tbody>
        ${quotes.map((q) => h`<tr>
          <td><strong>${q.supplier_name}</strong>${q.supplier_contact ? h`<br><small>${q.supplier_contact}</small>` : ''}${q.product_summary ? h`<br><small>${q.product_summary}</small>` : ''}<br><small class="muted">By ${q.created_by_name}</small></td>
          <td>${q.currency} ${q.unit_price || '—'} / unit<br><small>Supplier Total: ${q.supplier_total || '—'}</small>${(isOwner || isMgr || q.status === 'approved') && q.customer_price ? h`<br><small><strong>Customer: ${q.currency} ${q.customer_price}</strong></small>` : ''}</td>
          <td>${q.moq || '—'}</td>
          <td>
            <span class="badge q-${q.status}">${QUOTE_STATUS_LABELS[q.status] || q.status}</span>
            ${q.approved_by ? h`<br><small>Approved: ${q.approved_by}</small>` : q.reviewed_by ? h`<br><small>Reviewed: ${q.reviewed_by}</small>` : ''}
            ${q.notes ? h`<div class="review-msg msg-${q.status}">${q.notes}</div>` : ''}
          </td>
          <td>${q.file_stored ? h`<a href="/admin/quotations/${q.id}/file">${q.file_name || 'Download'}</a>` : '—'}</td>
          ${isOwner || isMgr ? h`<td>
            <form method="post" action="/admin/quotations/${q.id}/review" class="review-form">
              <input type="hidden" name="_csrf" value="${req.session.csrf}">
              <div class="inline-form">
                <input type="number" step="0.01" min="0" name="customer_price" value="${q.customer_price || ''}" placeholder="Cust. price" class="input-sm">
                <select name="status">
                  <option value="manager_reviewed"${q.status === 'manager_reviewed' ? raw(' selected') : ''}>Mark Reviewed</option>
                  <option value="revision_needed"${q.status === 'revision_needed' ? raw(' selected') : ''}>Needs Revision</option>
                  ${canApproveQuote ? h`<option value="approved"${q.status === 'approved' ? raw(' selected') : ''}>Approve Final</option>` : ''}
                  <option value="rejected"${q.status === 'rejected' ? raw(' selected') : ''}>Reject</option>
                </select>
                <button class="btn btn-sm btn-primary" type="submit">Save</button>
              </div>
              <textarea name="review_note" rows="2" maxlength="3000" class="review-note-box" placeholder="Message to team member (e.g. Send quote to customer, or Negotiate price lower)...">${q.notes || ''}</textarea>
            </form>
          </td>` : ''}
        </tr>`)}
      </tbody></table></div>` : h`<p class="empty-chart">No supplier quotations submitted by team members yet.</p>`}

      ${!isVisit && !isContact && req.session.role === 'employee' ? h`<form method="post" action="/admin/inquiries/${r.id}/quotations" enctype="multipart/form-data" class="sub-form">
        <input type="hidden" name="_csrf" value="${req.session.csrf}">
        <h3>+ Add Supplier Details &amp; Upload Quotation</h3>
        <div class="form-grid-2">
          <label>Supplier / Factory Name *<input name="supplier_name" required maxlength="160"></label>
          <label>Supplier Contact (WeChat / Phone)<input name="supplier_contact" maxlength="200"></label>
          <label>Unit Price<input type="number" step="0.01" min="0" name="unit_price"></label>
          <label>Supplier Total Cost<input type="number" step="0.01" min="0" name="supplier_total"></label>
          <label>MOQ<input name="moq" maxlength="80" placeholder="e.g. 500 pcs"></label>
          <label>Currency<select name="currency"><option value="USD">USD</option><option value="CNY">CNY</option><option value="EUR">EUR</option><option value="GBP">GBP</option></select></label>
          <label class="wide">Product Summary / Terms<input name="product_summary" maxlength="500"></label>
          <label class="wide">Upload Supplier Quotation File (PDF / Excel / Image &middot; max 5 MB)<input type="file" name="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx"></label>
        </div>
        <button class="btn btn-accent" type="submit">Submit Supplier Quotation</button>
      </form>` : ''}
    </div>` : ''}

    <div class="panel">
      <div class="panel-head"><h2>Project Images &amp; Documents (${files.length})</h2></div>
      ${files.length ? h`<ul class="mini-list">${files.map((fl) => h`<li><div><a href="/admin/project-files/${fl.id}"><strong>${fl.file_name}</strong></a>${fl.caption ? h` &mdash; ${fl.caption}` : ''}<br><small>Uploaded by ${fl.uploaded_by} &middot; ${Math.round((fl.file_size || 0) / 1024)} KB &middot; ${fl.created_at}</small></div>${isOwner ? h`<form method="post" action="/admin/project-files/${fl.id}/delete"><input type="hidden" name="_csrf" value="${req.session.csrf}"><button class="btn btn-sm btn-danger" type="submit">Remove</button></form>` : ''}</li>`)}</ul>` : h`<p class="empty-chart">No project files uploaded yet.</p>`}
      <form method="post" action="/admin/inquiries/${r.id}/files" enctype="multipart/form-data" class="sub-form">
        <input type="hidden" name="_csrf" value="${req.session.csrf}">
        <h3>+ Upload Image / Document</h3>
        <div class="form-grid-2">
          <label>Caption / Label<input name="caption" maxlength="200" placeholder="e.g. Factory sample photo, QC report"></label>
          <label>File (max 5 MB) *<input type="file" name="file" required accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx"></label>
        </div>
        <button class="btn btn-primary" type="submit">Upload File</button>
      </form>
    </div>
  </div>

  <div>
    <form method="post" action="/admin/inquiries/${r.id}" class="panel stack-form"><input type="hidden" name="_csrf" value="${req.session.csrf}">
      <h2>${isOwner || isMgr ? 'Manage & Assign Task' : 'Update Task Status'}</h2>
      <label>Status<select name="status">
        ${(isOwner || isMgr ? STATUSES : ['new', 'in-progress', 'quoted']).map((s) => h`<option value="${s}"${s === r.status ? raw(' selected') : ''}>${STATUS_LABELS[s]}</option>`)}
      </select></label>
      ${isOwner || isMgr ? h`
        <label>Priority<select name="priority">${PRIORITIES.map((p) => h`<option value="${p}"${p === (r.priority || 'normal') ? raw(' selected') : ''}>${p}</option>`)}</select></label>
        <label>Assign to Team Member<select name="assigned_to"><option value="">— Unassigned —</option>${employees.map((e) => h`<option value="${e.id}"${r.assigned_to === e.id ? raw(' selected') : ''}>${e.full_name} (${auth.ROLE_LABELS[e.role]} &middot; ${e.department})</option>`)}</select></label>
        <label>Follow-up / Due Date<input type="date" name="follow_up_date" value="${r.follow_up_date || ''}"></label>
      ` : ''}
      <label>Summary Notes<textarea name="notes" rows="3" maxlength="4000">${r.notes || ''}</textarea></label>
      <button class="btn btn-primary" type="submit">Save Update</button>
    </form>

    <div class="panel">
      <h2>Progress Notes (${notes.length})</h2>
      <form method="post" action="/admin/inquiries/${r.id}/notes" class="stack-form">
        <input type="hidden" name="_csrf" value="${req.session.csrf}">
        <textarea name="note" rows="3" required maxlength="3000" placeholder="Add a supplier update or progress note..."></textarea>
        <button class="btn btn-accent btn-sm" type="submit">Post Progress Note</button>
      </form>
      <hr class="sep">
      ${notes.length ? h`<ul class="activity-list">${notes.map((n) => h`<li><div class="act-dot"></div><div><strong>${n.author_name}</strong> <span class="badge role-${n.author_role}">${auth.ROLE_LABELS[n.author_role] || n.author_role}</span><p class="pre">${n.note}</p><small>${n.created_at} UTC</small></div></li>`)}</ul>` : h`<p class="empty-chart">No progress notes yet.</p>`}
    </div>

    ${isOwner ? h`<form method="post" action="/admin/inquiries/${r.id}/delete" class="panel danger-panel"><input type="hidden" name="_csrf" value="${req.session.csrf}">
      <button class="btn btn-danger btn-block" type="submit" data-confirm="Permanently delete project ${r.ref} and all linked quotations/files?">Delete Project (Owner Only)</button>
    </form>` : ''}
  </div>
</div>`;

  res.send(page(`Project ${r.ref}`, body, req.session, 'inquiries'));
}));

router.post('/inquiries/:id', requireAuth, requireCsrf, wrap(async (req, res) => {
  const id = parseInt(req.params.id, 10) || 0;
  const existing = await db.getInquiry(id);
  if (!existing) return res.sendStatus(404);
  if (!auth.canAccessInquiry(req.session, existing)) return res.sendStatus(403);

  const isEmp = req.session.role === 'employee';
  const allowedStatuses = isEmp ? ['new', 'in-progress', 'quoted'] : STATUSES;
  const status = allowedStatuses.includes(req.body.status) ? req.body.status : existing.status;
  const notes = String(req.body.notes || '').slice(0, 4000);

  const patch = { status, notes };
  if (!isEmp) {
    patch.priority = PRIORITIES.includes(req.body.priority) ? req.body.priority : existing.priority;
    patch.assigned_to = /^\d+$/.test(String(req.body.assigned_to || '')) ? parseInt(req.body.assigned_to, 10) : null;
    patch.follow_up_date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body.follow_up_date || '')) ? String(req.body.follow_up_date) : null;
    if (patch.assigned_to && patch.assigned_to !== existing.assigned_to) patch.employee_task_unread = true;
  }
  await db.updateInquiry(id, patch);
  await db.logActivity(req.session.username, 'updated', 'inquiry', id, `Status: ${status}${patch.assigned_to ? ', Assigned #' + patch.assigned_to : ''}`);
  res.cookie('ng_flash', `Project ${existing.ref} updated successfully.`, { ...sec.cookieBase(), sameSite: 'strict', maxAge: 60 * 1000, path: '/admin' });
  res.redirect(303, '/admin');
}));

// Strictly Owner-only delete project
router.post('/inquiries/:id/delete', requireAuth, requireRoles('owner'), requireCsrf, wrap(async (req, res) => {
  const id = parseInt(req.params.id, 10) || 0;
  const r = await db.getInquiry(id);
  await db.deleteInquiry(id);
  await db.logActivity(req.session.username, 'deleted', 'inquiry', id, r ? `Deleted ${r.ref}` : 'Deleted enquiry');
  res.redirect(303, '/admin/inquiries');
}));

// Visit & Visa fulfillment plan submission (Team Member -> Manager/Owner review)
router.post('/inquiries/:id/visit-plan', requireAuth, requireRoles('employee'), requireCsrf, wrap(async (req, res) => {
  const id = parseInt(req.params.id, 10) || 0;
  const r = await db.getInquiry(id);
  if (!r || !auth.canAccessInquiry(req.session, r) || r.type !== 'visit') return res.sendStatus(403);

  let extraObj = {};
  if (r.extra) {
    try { extraObj = typeof r.extra === 'string' ? JSON.parse(r.extra) : (r.extra || {}); } catch { extraObj = {}; }
  }
  const cleanStr = (v, max = 300) => String(v || '').trim().slice(0, max);
  const cleanFee = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? '' : String(Math.max(0, Number(v))));
  const prev = extraObj.visit_plan || {};
  extraObj.visit_plan = {
    visa_status: cleanStr(req.body.visa_status, 80) || 'Documents Pending',
    currency: ['USD', 'CNY', 'EUR', 'GBP', 'PKR'].includes(req.body.currency) ? req.body.currency : 'USD',
    visa_fee: cleanFee(req.body.visa_fee),
    visa_notes: cleanStr(req.body.visa_notes, 300),
    hotel_details: cleanStr(req.body.hotel_details, 300),
    hotel_cost: cleanFee(req.body.hotel_cost),
    pickup_details: cleanStr(req.body.pickup_details, 300),
    pickup_cost: cleanFee(req.body.pickup_cost),
    translator_details: cleanStr(req.body.translator_details, 300),
    translator_cost: cleanFee(req.body.translator_cost),
    food_details: cleanStr(req.body.food_details, 300),
    food_cost: cleanFee(req.body.food_cost),
    other_cost: cleanFee(req.body.other_cost),
    itinerary_notes: cleanStr(req.body.itinerary_notes, 2000),
    review_status: 'pending_review',
    review_note: prev.review_note || '',
    reviewed_by: prev.reviewed_by || '',
    updated_by: req.session.full_name || req.session.username,
    updated_at: new Date().toISOString().replace('T', ' ').slice(0, 19),
  };

  await db.updateInquiry(id, {
    extra: extraObj,
    manager_inq_unread: true,
    owner_inq_unread: true,
    employee_task_unread: false,
  });
  await db.logActivity(req.session.username, 'submitted visit plan', 'inquiry', id, `Visa: ${extraObj.visit_plan.visa_status}`);
  res.cookie('ng_flash', `Visit & Visa plan for Project ${r.ref} submitted for manager review.`, { ...sec.cookieBase(), sameSite: 'strict', maxAge: 60 * 1000, path: '/admin' });
  res.redirect(303, '/admin');
}));

router.post('/inquiries/:id/visit-plan/review', requireAuth, requireRoles('owner', 'manager'), requireCsrf, wrap(async (req, res) => {
  const id = parseInt(req.params.id, 10) || 0;
  const r = await db.getInquiry(id);
  if (!r || r.type !== 'visit') return res.sendStatus(404);

  let extraObj = {};
  if (r.extra) {
    try { extraObj = typeof r.extra === 'string' ? JSON.parse(r.extra) : (r.extra || {}); } catch { extraObj = {}; }
  }
  const vp = extraObj.visit_plan || {};
  const review_status = ['approved', 'revision_needed', 'pending_review'].includes(req.body.review_status) ? req.body.review_status : 'approved';
  const review_note = String(req.body.review_note || '').trim().slice(0, 2000);
  const reviewerName = req.session.full_name || req.session.username;

  extraObj.visit_plan = { ...vp, review_status, review_note, reviewed_by: reviewerName };
  await db.updateInquiry(id, {
    extra: extraObj,
    manager_inq_unread: false,
    owner_inq_unread: false,
    employee_task_unread: Boolean(r.assigned_to),
  });
  if (review_note) {
    await db.addInquiryNote({
      inquiry_id: id,
      author_name: reviewerName,
      author_role: req.session.role,
      note: `[Visit Plan ${review_status.replace('_', ' ')}]: ${review_note}`,
    });
  }
  await db.logActivity(req.session.username, `visit plan ${review_status}`, 'inquiry', id, review_note.slice(0, 120));
  res.cookie('ng_flash', `Visit & Visa plan review saved for Project ${r.ref}.`, { ...sec.cookieBase(), sameSite: 'strict', maxAge: 60 * 1000, path: '/admin' });
  res.redirect(303, '/admin');
}));

// Progress notes (all roles with access to the inquiry)
router.post('/inquiries/:id/notes', requireAuth, requireCsrf, wrap(async (req, res) => {
  const id = parseInt(req.params.id, 10) || 0;
  const r = await db.getInquiry(id);
  if (!r || !auth.canAccessInquiry(req.session, r)) return res.sendStatus(403);
  const note = String(req.body.note || '').trim().slice(0, 3000);
  if (note) {
    await db.addInquiryNote({ inquiry_id: id, author_name: req.session.full_name || req.session.username, author_role: req.session.role, note });
    if (req.session.role === 'employee') await db.updateInquiry(id, { manager_inq_unread: true });
    else if (r.assigned_to) await db.updateInquiry(id, { employee_task_unread: true });
    await db.logActivity(req.session.username, 'commented', 'inquiry', id, note.slice(0, 120));
  }
  res.cookie('ng_flash', `Progress note posted on Project ${r.ref}.`, { ...sec.cookieBase(), sameSite: 'strict', maxAge: 60 * 1000, path: '/admin' });
  res.redirect(303, '/admin');
}));

// Project files upload (all roles with access to the inquiry)
router.post('/inquiries/:id/files', requireAuth, handleDocUpload, requireCsrf, wrap(async (req, res) => {
  const id = parseInt(req.params.id, 10) || 0;
  const r = await db.getInquiry(id);
  if (!r || !auth.canAccessInquiry(req.session, r)) return res.sendStatus(403);
  if (req.uploadError || !req.file) return res.status(422).send(page('Upload Error', h`<div class="panel"><p class="alert">${req.uploadError || 'Please select a file.'}</p><a href="/admin/inquiries/${id}">Back</a></div>`, req.session, 'inquiries'));
  const ext = sec.checkUpload(req.file);
  if (!ext) return res.status(422).send(page('Upload Error', h`<div class="panel"><p class="alert">Unsupported file type. Allowed: PDF, JPG, PNG, WebP, DOC(X), XLS(X).</p><a href="/admin/inquiries/${id}">Back</a></div>`, req.session, 'inquiries'));
  const stored = crypto.randomBytes(16).toString('hex') + '.' + ext;
  await db.uploadProjectFile('projects', stored, req.file.buffer, ext);
  await db.addInquiryFile({
    inquiry_id: id,
    uploaded_by: req.session.full_name || req.session.username,
    caption: String(req.body.caption || '').trim().slice(0, 200) || null,
    file_name: req.file.originalname.replace(/[^\w.\- ]/g, '_').slice(0, 120),
    file_stored: stored,
    file_size: req.file.size,
  });
  await db.logActivity(req.session.username, 'uploaded file', 'inquiry', id, req.file.originalname.slice(0, 100));
  res.redirect(303, `/admin/inquiries/${id}`);
}));

router.get('/project-files/:id', requireAuth, wrap(async (req, res) => {
  const f = await db.getInquiryFile(parseInt(req.params.id, 10) || 0);
  if (!f) return res.sendStatus(404);
  const inq = await db.getInquiry(f.inquiry_id);
  if (!inq || !auth.canAccessInquiry(req.session, inq)) return res.sendStatus(403);
  const buf = await db.downloadProjectFile('projects', f.file_stored);
  if (!buf) return res.sendStatus(404);
  const safeName = (f.file_name || f.file_stored).replace(/[^\w.\- ]/g, '_');
  res.set({ 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${safeName}"`, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox" });
  res.send(buf);
}));

router.post('/project-files/:id/delete', requireAuth, requireRoles('owner'), requireCsrf, wrap(async (req, res) => {
  const f = await db.getInquiryFile(parseInt(req.params.id, 10) || 0);
  if (f) await db.deleteInquiryFile(f.id);
  res.redirect(303, f ? `/admin/inquiries/${f.inquiry_id}` : '/admin/inquiries');
}));

// ---------- QUOTATIONS (/admin/quotations) ----------
router.post('/inquiries/:id/quotations', requireAuth, requireRoles('employee'), handleDocUpload, requireCsrf, wrap(async (req, res) => {
  const id = parseInt(req.params.id, 10) || 0;
  const r = await db.getInquiry(id);
  if (!r || !auth.canAccessInquiry(req.session, r)) return res.sendStatus(403);

  const supplier_name = String(req.body.supplier_name || '').trim().slice(0, 160);
  if (!supplier_name) return res.status(422).send(page('Error', h`<div class="panel"><p class="alert">Supplier name is required.</p><a href="/admin/inquiries/${id}">Back</a></div>`, req.session, 'inquiries'));

  let file_name = null; let file_stored = null;
  if (req.file) {
    const ext = sec.checkUpload(req.file);
    if (!ext) return res.status(422).send(page('Error', h`<div class="panel"><p class="alert">Unsupported quotation file format.</p><a href="/admin/inquiries/${id}">Back</a></div>`, req.session, 'inquiries'));
    file_stored = crypto.randomBytes(16).toString('hex') + '.' + ext;
    file_name = req.file.originalname.replace(/[^\w.\- ]/g, '_').slice(0, 120);
    await db.uploadProjectFile('quotes', file_stored, req.file.buffer, ext);
  }
  const parseNum = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Math.max(0, Number(v)));
  await db.createQuotation({
    inquiry_id: id,
    created_by: req.session.employee_id || null,
    created_by_name: req.session.full_name || req.session.username,
    supplier_name,
    supplier_contact: String(req.body.supplier_contact || '').trim().slice(0, 200) || null,
    product_summary: String(req.body.product_summary || '').trim().slice(0, 500) || null,
    unit_price: parseNum(req.body.unit_price),
    moq: String(req.body.moq || '').trim().slice(0, 80) || null,
    supplier_total: parseNum(req.body.supplier_total),
    currency: ['USD', 'CNY', 'EUR', 'GBP'].includes(req.body.currency) ? req.body.currency : 'USD',
    status: 'pending_review',
    manager_unread: true,
    owner_unread: true,
    employee_unread: false,
    file_name,
    file_stored,
  });
  await db.logActivity(req.session.username, 'submitted quotation', 'inquiry', id, `Supplier: ${supplier_name}`);
  res.cookie('ng_flash', `Supplier quotation for "${supplier_name}" (Project ${r.ref}) was submitted successfully for review.`, { ...sec.cookieBase(), sameSite: 'strict', maxAge: 60 * 1000, path: '/admin' });
  res.redirect(303, '/admin');
}));

router.post('/quotations/:id/review', requireAuth, requireRoles('owner', 'manager'), requireCsrf, wrap(async (req, res) => {
  const qid = parseInt(req.params.id, 10) || 0;
  const q = await db.getQuotation(qid);
  if (!q) return res.sendStatus(404);
  const settings = await db.getSettings();
  const canApprove = req.session.role === 'owner' || settings.manager_can_approve_quotes === 'true';

  let status = req.body.status;
  if (status === 'approved' && !canApprove) {
    return res.status(403).send(page('Owner Approval Required', h`<div class="panel"><p class="alert">Final customer quotation approval is restricted to Owners (see Owner System Settings).</p><a href="/admin/inquiries/${q.inquiry_id}">Back</a></div>`, req.session, 'quotations'));
  }
  if (!['manager_reviewed', 'revision_needed', 'approved', 'rejected'].includes(status)) status = 'manager_reviewed';
  const reviewerName = req.session.full_name || req.session.username;
  const reviewNote = String(req.body.review_note || '').trim().slice(0, 3000);
  const patch = {
    status,
    reviewed_by: reviewerName,
    notes: reviewNote || null,
    employee_unread: true,
    manager_unread: false,
    owner_unread: req.session.role === 'manager' && status === 'manager_reviewed',
  };
  if (status === 'approved') patch.approved_by = reviewerName;
  if (req.body.customer_price !== undefined && req.body.customer_price !== '' && !Number.isNaN(Number(req.body.customer_price))) {
    patch.customer_price = Math.max(0, Number(req.body.customer_price));
  }
  await db.updateQuotation(qid, patch);
  if (reviewNote && reviewNote !== (q.notes || '')) {
    await db.addInquiryNote({
      inquiry_id: q.inquiry_id,
      author_name: reviewerName,
      author_role: req.session.role,
      note: `[Quotation ${QUOTE_STATUS_LABELS[status] || status} — ${q.supplier_name}]: ${reviewNote}`,
    });
  }
  await db.logActivity(req.session.username, `quotation ${status}`, 'quotation', qid, `${q.supplier_name}${reviewNote ? ': ' + reviewNote.slice(0, 120) : ''}`);
  res.cookie('ng_flash', `Quotation review saved for "${q.supplier_name}" (${QUOTE_STATUS_LABELS[status] || status}).`, { ...sec.cookieBase(), sameSite: 'strict', maxAge: 60 * 1000, path: '/admin' });
  res.redirect(303, '/admin');
}));

router.get('/quotations/:id/file', requireAuth, wrap(async (req, res) => {
  const q = await db.getQuotation(parseInt(req.params.id, 10) || 0);
  if (!q || !q.file_stored) return res.sendStatus(404);
  const inq = await db.getInquiry(q.inquiry_id);
  if (!inq || !auth.canAccessInquiry(req.session, inq)) return res.sendStatus(403);
  const buf = await db.downloadProjectFile('quotes', q.file_stored);
  if (!buf) return res.sendStatus(404);
  const safeName = (q.file_name || q.file_stored).replace(/[^\w.\- ]/g, '_');
  res.set({ 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${safeName}"`, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox" });
  res.send(buf);
}));

router.get('/quotations', requireAuth, wrap(async (req, res) => {
  const status = Object.keys(QUOTE_STATUS_LABELS).includes(req.query.status) ? req.query.status : '';
  const createdBy = req.session.role === 'employee' ? (req.session.employee_id || -1) : null;
  const rows = await db.listQuotations({ status, createdBy });
  const body = h`<div class="panel">
  <div class="panel-head"><h2>${req.session.role === 'employee' ? 'My Submitted Quotations' : 'Supplier & Customer Quotations'} (${rows.length})</h2>
    <div class="filters">
      <a class="btn btn-sm ${!status ? 'btn-primary' : 'btn-ghost'}" href="/admin/quotations">All</a>
      <a class="btn btn-sm ${status === 'pending_review' ? 'btn-primary' : 'btn-ghost'}" href="/admin/quotations?status=pending_review">Awaiting Review</a>
      <a class="btn btn-sm ${status === 'manager_reviewed' ? 'btn-primary' : 'btn-ghost'}" href="/admin/quotations?status=manager_reviewed">Manager Reviewed</a>
      <a class="btn btn-sm ${status === 'approved' ? 'btn-primary' : 'btn-ghost'}" href="/admin/quotations?status=approved">Approved</a>
    </div>
  </div>
  <div class="tablewrap"><table><thead><tr><th>Project</th><th>Supplier</th><th>Submitted By</th><th>Supplier Total</th>${req.session.role !== 'employee' ? raw('<th>Customer Price</th>') : ''}<th>Status &amp; Instructions</th><th>Date</th></tr></thead><tbody>
  ${rows.length ? rows.map((q) => {
    const qUnread = req.session.notifs && req.session.notifs.unreadQuoteIds && req.session.notifs.unreadQuoteIds.has(Number(q.id));
    return h`<tr class="${qUnread ? 'row-has-notif' : ''}">
    <td><a href="/admin/inquiries/${q.inquiry_id}"><strong>Project #${q.inquiry_id}</strong></a>${qUnread ? h` <span class="row-notif" title="New update">NEW</span>` : ''}</td>
    <td><strong>${q.supplier_name}</strong>${q.moq ? h`<br><small>MOQ: ${q.moq}</small>` : ''}</td>
    <td>${q.created_by_name}</td>
    <td>${q.currency} ${q.supplier_total || q.unit_price || '—'}</td>
    ${req.session.role !== 'employee' ? h`<td>${q.customer_price ? `${q.currency} ${q.customer_price}` : '—'}</td>` : ''}
    <td>
      <span class="badge q-${q.status}">${QUOTE_STATUS_LABELS[q.status] || q.status}</span>
      ${req.session.role === 'employee' && q.status === 'approved' && q.customer_price ? h`<br><small><strong>Customer Price: ${q.currency} ${q.customer_price}</strong></small>` : ''}
      ${q.notes ? h`<div class="review-msg msg-${q.status}">${q.notes}</div>` : ''}
    </td>
    <td><small>${q.created_at}</small></td>
  </tr>`;
  }) : h`<tr><td colspan="${req.session.role !== 'employee' ? 7 : 6}">No quotations found.</td></tr>`}
  </tbody></table></div>
</div>`;
  res.send(page('Quotations', body, req.session, 'quotations'));
}));

// ---------- OWNER-ONLY FINANCE (/admin/finance) ----------
router.get('/finance', requireAuth, requireRoles('owner'), wrap(async (req, res) => {
  const [invoices, expenses, inqList, settings] = await Promise.all([
    db.listInvoices(),
    db.listExpenses(),
    db.listInquiries({ pageSize: 100 }),
    db.getSettings(),
  ]);
  res.send(page('Revenue, Invoices & Expenses', views.renderFinancePage({
    invoices, expenses, inquiries: inqList.rows, csrf: req.session.csrf, currency: settings.default_currency || 'USD',
  }), req.session, 'finance'));
}));

router.post('/finance/invoices', requireAuth, requireRoles('owner'), requireCsrf, wrap(async (req, res) => {
  const customer_name = String(req.body.customer_name || '').trim().slice(0, 160);
  const amount = Math.max(0, Number(req.body.amount) || 0);
  const paid_amount = Math.max(0, Number(req.body.paid_amount) || 0);
  const status = INVOICE_STATUSES.includes(req.body.status) ? req.body.status : (paid_amount >= amount && amount > 0 ? 'paid' : paid_amount > 0 ? 'partial' : 'unpaid');
  const invoice_no = 'INV-' + new Date().toISOString().slice(2, 10).replace(/-/g, '') + '-' + crypto.randomBytes(2).toString('hex').toUpperCase();
  const settings = await db.getSettings();
  await db.createInvoice({
    invoice_no,
    inquiry_id: /^\d+$/.test(String(req.body.inquiry_id || '')) ? parseInt(req.body.inquiry_id, 10) : null,
    customer_name: customer_name || 'Customer',
    amount,
    paid_amount,
    currency: settings.default_currency || 'USD',
    status,
    due_date: /^\d{4}-\d{2}-\d{2}$/.test(String(req.body.due_date || '')) ? String(req.body.due_date) : null,
    notes: String(req.body.notes || '').trim().slice(0, 2000) || null,
  });
  await db.logActivity(req.session.username, 'created invoice', 'invoice', invoice_no, `${customer_name}: ${amount}`);
  res.redirect(303, '/admin/finance');
}));

router.post('/finance/invoices/:id/status', requireAuth, requireRoles('owner'), requireCsrf, wrap(async (req, res) => {
  const id = parseInt(req.params.id, 10) || 0;
  const status = INVOICE_STATUSES.includes(req.body.status) ? req.body.status : 'unpaid';
  const paid_amount = Math.max(0, Number(req.body.paid_amount) || 0);
  await db.updateInvoice(id, { status, paid_amount });
  await db.logActivity(req.session.username, 'updated invoice', 'invoice', id, `Status: ${status}, Paid: ${paid_amount}`);
  res.redirect(303, '/admin/finance');
}));

router.post('/finance/expenses', requireAuth, requireRoles('owner'), requireCsrf, wrap(async (req, res) => {
  const description = String(req.body.description || '').trim().slice(0, 300);
  const amount = Math.max(0, Number(req.body.amount) || 0);
  const category = EXPENSE_CATEGORIES.includes(req.body.category) ? req.body.category : 'Other';
  const expense_date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body.expense_date || '')) ? String(req.body.expense_date) : new Date().toISOString().slice(0, 10);
  const settings = await db.getSettings();
  await db.createExpense({ expense_date, category, description: description || category, amount, currency: settings.default_currency || 'USD', recorded_by: req.session.username });
  await db.logActivity(req.session.username, 'recorded expense', 'expense', null, `${category}: ${amount} — ${description}`);
  res.redirect(303, '/admin/finance#expenses');
}));

router.post('/finance/expenses/:id/delete', requireAuth, requireRoles('owner'), requireCsrf, wrap(async (req, res) => {
  const id = parseInt(req.params.id, 10) || 0;
  await db.deleteExpense(id);
  await db.logActivity(req.session.username, 'deleted expense', 'expense', id, 'Removed expense');
  res.redirect(303, '/admin/finance#expenses');
}));

// ---------- OWNER-ONLY REPORTS & SETTINGS ----------
router.get('/reports', requireAuth, requireRoles('owner'), wrap(async (req, res) => {
  const [data, settings] = await Promise.all([db.getRoleDashboard(req.session), db.getSettings()]);
  const cur = settings.default_currency || 'USD';
  const body = h`
<div class="panel">
  <div class="panel-head"><h2>Executive Operations &amp; Financial Reports</h2>
    <div class="filters"><a class="btn btn-sm btn-primary" href="/admin/export.csv">Download Enquiries CSV</a><a class="btn btn-sm btn-ghost" href="/admin/employees/export.csv">Download Team CSV</a></div>
  </div>
  <div class="dash-grid dash-2">
    <div><h3>Top Buyer Countries</h3>${charts.hbarChart(data.topCountries, '#14B8C4')}</div>
    <div><h3>Top Product Categories</h3>${charts.hbarChart(data.topProducts, '#6366f1')}</div>
  </div>
</div>
<div class="dash-grid dash-2">
  <div class="panel"><h2>Financial Summary (${cur})</h2>${charts.hbarChart(data.finance.financeChart, '#10b981')}</div>
  <div class="panel"><h2>Expenses Breakdown (${cur})</h2>${charts.hbarChart(data.finance.expenseChart, '#ef4444')}</div>
</div>`;
  res.send(page('Executive Reports', body, req.session, 'reports'));
}));

router.get('/settings', requireAuth, requireRoles('owner'), wrap(async (req, res) => {
  const s = await db.getSettings();
  const body = h`<div class="panel narrow-panel">
  <h2>System Settings (Owner Only)</h2>
  <form method="post" action="/admin/settings" class="stack-form"><input type="hidden" name="_csrf" value="${req.session.csrf}">
    <label>Default Company Currency<select name="default_currency">${['USD', 'CNY', 'EUR', 'GBP'].map((c) => h`<option value="${c}"${s.default_currency === c ? raw(' selected') : ''}>${c}</option>`)}</select></label>
    <label class="check-inline"><input type="checkbox" name="manager_can_approve_quotes" value="true"${s.manager_can_approve_quotes === 'true' ? raw(' checked') : ''}> Allow Managers to approve final customer quotations (when unchecked, only Owners can approve)</label>
    <div><button class="btn btn-primary" type="submit">Save Settings</button></div>
  </form>
</div>`;
  res.send(page('System Settings', body, req.session, 'settings'));
}));

router.post('/settings', requireAuth, requireRoles('owner'), requireCsrf, wrap(async (req, res) => {
  const cur = ['USD', 'CNY', 'EUR', 'GBP'].includes(req.body.default_currency) ? req.body.default_currency : 'USD';
  const mgrApprove = req.body.manager_can_approve_quotes === 'true' ? 'true' : 'false';
  await Promise.all([db.setSetting('default_currency', cur), db.setSetting('manager_can_approve_quotes', mgrApprove)]);
  await db.logActivity(req.session.username, 'updated settings', 'settings', null, `currency=${cur}, manager_can_approve_quotes=${mgrApprove}`);
  res.redirect(303, '/admin/settings');
}));

// ---------- EMPLOYEES & USERS (/admin/employees) ----------
function parseEmployee(body) {
  const clean = (v, max) => String(v || '').trim().replace(/\s+/g, ' ').slice(0, max);
  const full_name = clean(body.full_name, 120);
  const email = clean(body.email, 254);
  const phone = clean(body.phone, 40);
  const job_title = clean(body.job_title, 120);
  const department = DEPARTMENTS.includes(body.department) ? body.department : 'Other';
  const role = ROLES.includes(body.role) ? body.role : 'employee';
  const status = EMP_STATUSES.includes(body.status) ? body.status : 'active';
  const hire_date = /^\d{4}-\d{2}-\d{2}$/.test(String(body.hire_date || '')) ? String(body.hire_date) : null;
  const location = clean(body.location, 120);
  const languages = clean(body.languages, 200);
  const notes = String(body.notes || '').trim().slice(0, 4000);
  const salary = body.salary === '' || body.salary == null || Number.isNaN(Number(body.salary)) ? null : Math.max(0, Number(body.salary));
  const manager_id = /^\d+$/.test(String(body.manager_id || '')) ? parseInt(body.manager_id, 10) : null;
  const login_enabled = body.login_enabled !== 'false';
  const requestedUsername = clean(body.username, 40);

  const errors = [];
  if (full_name.length < 2) errors.push('Full name must be at least 2 characters.');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('Please enter a valid email address.');

  return {
    errors,
    requestedUsername,
    data: {
      full_name, email: email || null, phone: phone || null, job_title: job_title || null,
      department, role, status, hire_date, location: location || null, languages: languages || null,
      notes: notes || null, salary, manager_id, login_enabled,
    },
  };
}

function employeeFormView(emp, actionUrl, csrf, managers = [], errors = [], isNew = false) {
  return h`
  ${errors.length ? h`<div class="alert">${errors.join(' ')}</div>` : ''}
  <form method="post" action="${actionUrl}" enctype="multipart/form-data" class="emp-form">
    <input type="hidden" name="_csrf" value="${csrf}">
    <div class="photo-field">
      ${empAvatar(emp, true)}
      <div class="photo-controls">
        <label>Profile Picture (JPG, PNG, WebP &middot; max 2 MB)<input type="file" name="photo" accept=".jpg,.jpeg,.png,.webp"></label>
        ${emp && emp.photo_stored ? h`<label class="check-inline"><input type="checkbox" name="remove_photo" value="1"> Remove current photo</label>` : ''}
      </div>
    </div>
    <div class="form-grid-2">
      <label>Full Name *<input name="full_name" value="${emp.full_name || ''}" required maxlength="120"></label>
      <label>System Role *<select name="role">
        <option value="employee"${(emp.role || 'employee') === 'employee' ? raw(' selected') : ''}>Team Member (Employee)</option>
        <option value="manager"${emp.role === 'manager' ? raw(' selected') : ''}>Manager</option>
        <option value="owner"${emp.role === 'owner' ? raw(' selected') : ''}>Owner (Full Financial &amp; Admin Access)</option>
      </select></label>
      <label>Login Username ${isNew ? '(leave blank to auto-generate)' : ''}<input name="username" value="${emp.username || ''}" maxlength="40" placeholder="auto-generated e.g. li.wei"></label>
      <label>Portal Login Access<select name="login_enabled"><option value="true"${emp.login_enabled !== false ? raw(' selected') : ''}>Enabled</option><option value="false"${emp.login_enabled === false ? raw(' selected') : ''}>Disabled</option></select></label>
      <label>Job Title<input name="job_title" value="${emp.job_title || ''}" maxlength="120" placeholder="e.g. Sourcing Specialist"></label>
      <label>Department<select name="department">${DEPARTMENTS.map((d) => h`<option value="${d}"${(emp.department || 'Sourcing') === d ? raw(' selected') : ''}>${d}</option>`)}</select></label>
      <label>Reports To (Manager)<select name="manager_id"><option value="">— None / Direct to Owner —</option>${managers.filter((m) => m.id !== emp.id).map((m) => h`<option value="${m.id}"${emp.manager_id === m.id ? raw(' selected') : ''}>${m.full_name} (${m.department})</option>`)}</select></label>
      <label>Status<select name="status">${EMP_STATUSES.map((s) => h`<option value="${s}"${(emp.status || 'active') === s ? raw(' selected') : ''}>${s}</option>`)}</select></label>
      <label>Work Email<input type="email" name="email" value="${emp.email || ''}" maxlength="254"></label>
      <label>Phone / WhatsApp / WeChat<input name="phone" value="${emp.phone || ''}" maxlength="40"></label>
      <label>Office / City<input name="location" value="${emp.location || ''}" maxlength="120"></label>
      <label>Monthly Salary (Owner-Only, Private)<input type="number" step="0.01" min="0" name="salary" value="${emp.salary != null ? emp.salary : ''}" placeholder="Hidden from Managers &amp; Staff"></label>
      <label>Hire Date<input type="date" name="hire_date" value="${emp.hire_date || ''}"></label>
      <label>Languages Spoken<input name="languages" value="${emp.languages || ''}" maxlength="200"></label>
      <label class="wide">Internal Notes<textarea name="notes" rows="3" maxlength="4000">${emp.notes || ''}</textarea></label>
    </div>
    <div class="form-row-actions">
      <button class="btn btn-primary" type="submit">${isNew ? 'Create User & Generate Login Credentials' : 'Save Changes'}</button>
      <a class="btn btn-ghost" href="/admin/employees">Cancel</a>
    </div>
  </form>`;
}

router.get('/employees', requireAuth, requireRoles('owner', 'manager'), wrap(async (req, res) => {
  const isOwner = req.session.role === 'owner';
  const status = EMP_STATUSES.includes(req.query.status) ? req.query.status : '';
  const department = DEPARTMENTS.includes(req.query.department) ? req.query.department : '';
  const q = String(req.query.q || '').slice(0, 80);

  const [allEmps, openCounts] = await Promise.all([db.listEmployees({ status, department, q }), db.getEmployeeOpenCounts()]);
  // Managers see team members (no salaries, no owner accounts management)
  const employees = isOwner ? allEmps : allEmps.filter((e) => e.role === 'employee');

  const body = h`
<div class="panel">
  <div class="panel-head">
    <h2>${isOwner ? 'Team & User Accounts' : 'Team Members & Workload'} (${employees.length})</h2>
    ${isOwner ? h`<a class="btn btn-accent btn-sm" href="/admin/employees/new">+ Add Staff &amp; Generate Login</a>` : ''}
  </div>
  <form class="filters" method="get" action="/admin/employees">
    <input name="q" value="${q}" placeholder="Search name, role, email, city" maxlength="80">
    <select name="department"><option value="">All departments</option>${DEPARTMENTS.map((d) => h`<option value="${d}"${d === department ? raw(' selected') : ''}>${d}</option>`)}</select>
    <select name="status"><option value="">All statuses</option>${EMP_STATUSES.map((s) => h`<option value="${s}"${s === status ? raw(' selected') : ''}>${s}</option>`)}</select>
    <button class="btn btn-primary" type="submit">Filter</button>
  </form>
  <div class="tablewrap"><table><thead><tr><th>Name</th><th>Role</th><th>Department / Title</th>${isOwner ? raw('<th>Username</th><th>Salary</th>') : ''}<th>Location</th><th>Open Tasks</th><th>Status</th></tr></thead><tbody>
  ${employees.length
    ? employees.map((e) => h`<tr>
      <td><div class="emp-cell">${empAvatar(e)}<div>${isOwner ? h`<a href="/admin/employees/${e.id}"><strong>${e.full_name}</strong></a>` : h`<strong>${e.full_name}</strong>`}${e.email ? h`<br><small>${e.email}</small>` : ''}</div></div></td>
      <td><span class="badge role-${e.role || 'employee'}">${auth.ROLE_LABELS[e.role || 'employee']}</span></td>
      <td>${e.department}${e.job_title ? h`<br><small>${e.job_title}</small>` : ''}</td>
      ${isOwner ? h`<td><code>${e.username || '—'}</code>${e.login_enabled === false ? h`<br><small class="muted">Disabled</small>` : ''}</td><td>${e.salary != null ? views.fmtMoney(e.salary) : '—'}</td>` : ''}
      <td>${e.location || '—'}</td>
      <td><a href="/admin/inquiries?assigned=${e.id}"><strong>${openCounts[e.id] || 0}</strong> open</a></td>
      <td><span class="badge emp-${e.status}">${e.status}</span></td>
    </tr>`)
    : h`<tr><td colspan="${isOwner ? 8 : 6}">No staff records found.</td></tr>`}
  </tbody></table></div>
</div>`;

  res.send(page(isOwner ? 'Team & User Management' : 'Team Workload', body, req.session, 'employees'));
}));

router.get('/employees/new', requireAuth, requireRoles('owner'), wrap(async (req, res) => {
  const managers = (await db.listEmployees()).filter((e) => e.role === 'manager' || e.role === 'owner');
  const body = h`<p class="back-link"><a href="/admin/employees">&larr; Back to Team &amp; Users</a></p>
<div class="panel narrow-panel"><h2>Add Staff Member (Auto-Generates Login Credentials)</h2>${employeeFormView({}, '/admin/employees', req.session.csrf, managers, [], true)}</div>`;
  res.send(page('Add Staff Member', body, req.session, 'employees'));
}));

router.post('/employees', requireAuth, requireRoles('owner'), handlePhotoUpload, requireCsrf, wrap(async (req, res) => {
  const { errors, data, requestedUsername } = parseEmployee(req.body);
  if (req.uploadError) errors.push(req.uploadError);
  let photoBuf = null; let photoExt = null;
  if (req.file) {
    photoExt = sec.checkImageUpload(req.file);
    if (!photoExt) errors.push('Invalid image file. Only JPG, PNG, and WebP are allowed.');
    else photoBuf = req.file.buffer;
  }
  if (errors.length) {
    const managers = (await db.listEmployees()).filter((e) => e.role === 'manager' || e.role === 'owner');
    const body = h`<p class="back-link"><a href="/admin/employees">&larr; Back</a></p>
<div class="panel narrow-panel"><h2>Add Staff Member</h2>${employeeFormView(data, '/admin/employees', req.session.csrf, managers, errors, true)}</div>`;
    return res.status(422).send(page('Add Staff Member', body, req.session, 'employees'));
  }

  const username = await auth.generateUniqueUsername(data.full_name, requestedUsername);
  const plainPassword = auth.generatePassword();
  const password_hash = await bcrypt.hash(plainPassword, 12);
  const password_enc = auth.encryptPassword(plainPassword);

  let photoStored = null;
  if (photoBuf) {
    photoStored = crypto.randomBytes(16).toString('hex') + '.' + photoExt;
    await db.uploadEmployeePhoto(photoStored, photoBuf, photoExt);
  }
  try {
    const created = await db.createEmployee({ ...data, username, password_hash, password_enc, photo_stored: photoStored });
    await db.logActivity(req.session.username, 'created user', 'employee', created.id, `${created.full_name} (${auth.ROLE_LABELS[created.role]}, @${username})`);
    auth.setCredentialFlash(res, { name: created.full_name, role: auth.ROLE_LABELS[created.role], username, password: plainPassword });
    res.redirect(303, `/admin/employees/${created.id}`);
  } catch (e) {
    if (photoStored) await db.deleteEmployeePhoto(photoStored).catch(() => {});
    throw e;
  }
}));

router.get('/employees/export.csv', requireAuth, requireRoles('owner'), wrap(async (req, res) => {
  const cols = ['id', 'full_name', 'role', 'username', 'job_title', 'department', 'status', 'salary', 'email', 'phone', 'location', 'languages', 'hire_date', 'notes', 'created_at'];
  const rows = await db.listEmployees();
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="nexova-team.csv"' });
  res.send('\ufeff' + [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\r\n'));
}));

router.get('/employees/:id/photo', requireAuth, wrap(async (req, res) => {
  const emp = await db.getEmployee(parseInt(req.params.id, 10) || 0);
  if (!emp || !emp.photo_stored || !/^[a-f0-9]{32}\.(jpg|jpeg|png|webp)$/.test(emp.photo_stored)) return res.sendStatus(404);
  const buf = await db.downloadEmployeePhoto(emp.photo_stored);
  if (!buf) return res.sendStatus(404);
  const ext = emp.photo_stored.split('.').pop();
  res.set({ 'Content-Type': PHOTO_MIME[ext] || 'image/jpeg', 'Content-Length': String(buf.length), 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
  res.send(buf);
}));

router.get('/employees/:id', requireAuth, requireRoles('owner'), wrap(async (req, res) => {
  const id = parseInt(req.params.id, 10) || 0;
  const [emp, allEmps, assigned] = await Promise.all([db.getEmployee(id), db.listEmployees(), db.listInquiries({ assignedTo: String(id), pageSize: 20 })]);
  if (!emp) return res.status(404).send(page('Not found', h`<div class="panel"><p>Employee not found. <a href="/admin/employees">Back</a></p></div>`, req.session, 'employees'));
  const managers = allEmps.filter((e) => e.role === 'manager' || e.role === 'owner');
  const credFlash = auth.consumeCredentialFlash(req, res);
  const savedPassword = auth.decryptPassword(emp.password_enc);

  const body = h`
<p class="back-link"><a href="/admin/employees">&larr; Back to Team &amp; Users</a></p>
${credFlash ? h`<div class="cred-box" role="status">
  <h2>Login Credentials Ready — Share Privately</h2>
  <p>Send these credentials separately to <strong>${credFlash.name}</strong> (${credFlash.role}).</p>
  <div class="cred-grid">
    <div><span>Portal URL</span><code>${config.siteUrl}/admin/login</code></div>
    <div><span>Username</span><code>${credFlash.username}</code></div>
    <div><span>Password</span><code>${credFlash.password}</code></div>
  </div>
</div>` : ''}
<div class="dash-grid dash-2-1">
  <div class="panel">
    <div class="panel-head"><h2>Edit Staff Profile</h2><div><span class="badge role-${emp.role || 'employee'}">${auth.ROLE_LABELS[emp.role || 'employee']}</span> <span class="badge emp-${emp.status}">${emp.status}</span></div></div>
    ${employeeFormView(emp, `/admin/employees/${emp.id}`, req.session.csrf, managers, [], false)}
  </div>
  <div>
    <form method="post" action="/admin/employees/${emp.id}/reset-password" class="panel stack-form"><input type="hidden" name="_csrf" value="${req.session.csrf}">
      <h2>Login Credentials</h2>
      <div class="cred-row">
        <span class="muted">Username</span>
        <div class="cred-val"><code>${emp.username || 'Not assigned yet'}</code>${emp.username ? h`<button type="button" class="btn btn-sm btn-ghost" data-copy="${emp.username}">Copy</button>` : ''}</div>
      </div>
      <div class="cred-row">
        <span class="muted">Password</span>
        ${savedPassword
    ? h`<div class="cred-val">
        <input type="password" id="emp-saved-pw" class="pw-display" value="${savedPassword}" readonly aria-label="Employee password">
        <button type="button" class="btn btn-sm btn-ghost" data-toggle-pw="emp-saved-pw">Show</button>
        <button type="button" class="btn btn-sm btn-ghost" data-copy="${savedPassword}">Copy</button>
      </div>`
    : h`<p class="muted small-note">Created before encrypted vault was enabled. Click <strong>Generate / Reset Password</strong> below to save &amp; view password here.</p>`}
      </div>
      <label>Set Custom Password (optional — leave blank to auto-generate)
        <input type="text" name="custom_password" maxlength="100" autocomplete="new-password" placeholder="Leave blank for random 14-char password">
      </label>
      <button class="btn btn-accent btn-block" type="submit" data-confirm="Update password for ${emp.full_name} and sign them out of all active sessions?">Generate / Save New Password</button>
    </form>
    <div class="panel">
      <div class="panel-head"><h2>Assigned Tasks (${assigned.total})</h2><a href="/admin/inquiries?assigned=${emp.id}">Filter &rarr;</a></div>
      ${assigned.rows.length
    ? h`<ul class="mini-list">${assigned.rows.map((r) => h`<li><div><a href="/admin/inquiries/${r.id}"><strong>${r.ref}</strong> &mdash; ${r.name}</a><br><small>${r.product || r.type}</small></div><span class="badge s-${r.status}">${r.status}</span></li>`)}</ul>`
    : h`<p class="empty-chart">No tasks assigned yet.</p>`}
    </div>
    <form method="post" action="/admin/employees/${emp.id}/delete" class="panel danger-panel"><input type="hidden" name="_csrf" value="${req.session.csrf}">
      <button class="btn btn-danger btn-block" type="submit" data-confirm="Permanently delete ${emp.full_name} and revoke their login?">Delete User</button>
    </form>
  </div>
</div>`;

  res.send(page(emp.full_name, body, req.session, 'employees'));
}));

router.post('/employees/:id', requireAuth, requireRoles('owner'), handlePhotoUpload, requireCsrf, wrap(async (req, res) => {
  const id = parseInt(req.params.id, 10) || 0;
  const existing = await db.getEmployee(id);
  if (!existing) return res.sendStatus(404);
  const { errors, data, requestedUsername } = parseEmployee(req.body);
  if (req.uploadError) errors.push(req.uploadError);
  let photoBuf = null; let photoExt = null;
  if (req.file) {
    photoExt = sec.checkImageUpload(req.file);
    if (!photoExt) errors.push('Invalid image file. Only JPG, PNG, and WebP are allowed.');
    else photoBuf = req.file.buffer;
  }
  if (errors.length) {
    const managers = (await db.listEmployees()).filter((e) => e.role === 'manager' || e.role === 'owner');
    const body = h`<p class="back-link"><a href="/admin/employees">&larr; Back</a></p>
<div class="panel narrow-panel"><h2>Edit Staff Profile</h2>${employeeFormView({ ...existing, ...data }, `/admin/employees/${id}`, req.session.csrf, managers, errors, false)}</div>`;
    return res.status(422).send(page('Edit Staff', body, req.session, 'employees'));
  }

  let username = existing.username;
  if (requestedUsername && requestedUsername.toLowerCase() !== String(existing.username || '').toLowerCase()) {
    username = await auth.generateUniqueUsername(data.full_name, requestedUsername);
  }
  let nextPhoto = existing.photo_stored || null;
  let newUploaded = null;
  if (photoBuf) {
    newUploaded = crypto.randomBytes(16).toString('hex') + '.' + photoExt;
    await db.uploadEmployeePhoto(newUploaded, photoBuf, photoExt);
    nextPhoto = newUploaded;
  } else if (req.body.remove_photo === '1') nextPhoto = null;

  try {
    await db.updateEmployee(id, { ...data, username, photo_stored: nextPhoto });
    if (existing.photo_stored && existing.photo_stored !== nextPhoto) await db.deleteEmployeePhoto(existing.photo_stored).catch(() => {});
    if (!data.login_enabled || data.status !== 'active' || data.role !== existing.role) await db.deleteSessionsForEmployee(id);
  } catch (e) {
    if (newUploaded) await db.deleteEmployeePhoto(newUploaded).catch(() => {});
    throw e;
  }
  await db.logActivity(req.session.username, 'updated user', 'employee', id, `${data.full_name} (${auth.ROLE_LABELS[data.role]}, ${data.status})`);
  res.redirect(303, `/admin/employees/${id}`);
}));

router.post('/employees/:id/reset-password', requireAuth, requireRoles('owner'), requireCsrf, wrap(async (req, res) => {
  const id = parseInt(req.params.id, 10) || 0;
  const emp = await db.getEmployee(id);
  if (!emp) return res.sendStatus(404);
  const username = emp.username || await auth.generateUniqueUsername(emp.full_name, '');
  const custom = String(req.body.custom_password || '').trim().slice(0, 100);
  const plainPassword = custom.length >= 6 ? custom : auth.generatePassword();
  const password_hash = await bcrypt.hash(plainPassword, 12);
  const password_enc = auth.encryptPassword(plainPassword);
  await db.updateEmployee(id, { username, password_hash, password_enc, login_enabled: true });
  await db.deleteSessionsForEmployee(id);
  await db.logActivity(req.session.username, 'reset password', 'employee', id, `Updated credentials for ${emp.full_name}`);
  auth.setCredentialFlash(res, { name: emp.full_name, role: auth.ROLE_LABELS[emp.role || 'employee'], username, password: plainPassword });
  res.redirect(303, `/admin/employees/${id}`);
}));

router.post('/employees/:id/delete', requireAuth, requireRoles('owner'), requireCsrf, wrap(async (req, res) => {
  const id = parseInt(req.params.id, 10) || 0;
  const emp = await db.getEmployee(id);
  await db.deleteSessionsForEmployee(id);
  await db.deleteEmployee(id);
  await db.logActivity(req.session.username, 'deleted user', 'employee', id, emp ? `Removed ${emp.full_name}` : 'Removed user');
  res.redirect(303, '/admin/employees');
}));

// ---------- OWNER-ONLY ACTIVITY LOG & ENQUIRY EXPORT ----------
router.get('/activity', requireAuth, requireRoles('owner'), wrap(async (req, res) => {
  const rows = await db.listActivity({ limit: 150 });
  const body = h`<div class="panel">
  <div class="panel-head"><h2>Audit &amp; Activity Log (Owner Only)</h2><span class="pill">Last ${rows.length} events</span></div>
  <div class="tablewrap"><table><thead><tr><th>Time (UTC)</th><th>Actor</th><th>Action</th><th>Entity</th><th>Details</th></tr></thead><tbody>
  ${rows.length ? rows.map((a) => h`<tr><td><small>${a.created_at}</small></td><td><strong>${a.actor}</strong></td><td>${a.action}</td><td>${a.entity}${a.entity_id ? ' #' + a.entity_id : ''}</td><td>${a.detail || ''}</td></tr>`) : h`<tr><td colspan="5">No activity logged yet.</td></tr>`}
  </tbody></table></div>
</div>`;
  res.send(page('Activity Log', body, req.session, 'activity'));
}));

router.get('/files/:id', requireAuth, wrap(async (req, res) => {
  const r = await db.getInquiry(parseInt(req.params.id, 10) || 0);
  if (!r || !r.file_stored || !/^[a-f0-9]{32}\.[a-z]{3,4}$/.test(r.file_stored)) return res.sendStatus(404);
  if (!auth.canAccessInquiry(req.session, r)) return res.sendStatus(403);
  const buf = await db.downloadAttachment(r.file_stored);
  if (!buf) return res.sendStatus(404);
  const safeName = (r.file_name || r.file_stored).replace(/[^\w.\- ]/g, '_');
  res.set({ 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${safeName}"`, 'Content-Length': String(buf.length), 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox" });
  res.send(buf);
}));

const csvCell = (v) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
};
router.get('/export.csv', requireAuth, requireRoles('owner'), wrap(async (req, res) => {
  const cols = ['ref', 'type', 'created_at', 'status', 'priority', 'assigned_to', 'follow_up_date', 'name', 'company', 'email', 'phone', 'country', 'city', 'product', 'quantity', 'budget', 'timeline', 'shipping', 'details', 'comments', 'extra', 'file_name', 'notes'];
  const rows = await db.exportInquiries(cols);
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="nexova-enquiries.csv"' });
  res.send('\ufeff' + [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\r\n'));
}));

setInterval(() => { db.cleanupExpired().catch(() => {}); }, 15 * 60 * 1000).unref();

module.exports = router;
