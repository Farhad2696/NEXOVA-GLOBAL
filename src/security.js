'use strict';
const crypto = require('crypto');
const config = require('./config');

const hmac = (data) => crypto.createHmac('sha256', config.sessionSecret).update(data).digest('hex');
const safeEq = (a, b) => {
  const x = Buffer.from(String(a)); const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

function parseCookies(req) {
  const out = {};
  const raw = req.headers.cookie;
  if (!raw || raw.length > 4096) return out;
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i < 1) continue;
    const k = part.slice(0, i).trim();
    let v = part.slice(i + 1).trim();
    try { v = decodeURIComponent(v); } catch { continue; }
    if (!(k in out)) out[k] = v;
  }
  return out;
}

const cookieBase = () => ({ httpOnly: true, sameSite: 'lax', secure: config.isProd, path: '/' });

/** Ensures a CSRF cookie exists; returns the form token bound to it. */
function csrfToken(req, res) {
  let c = req.cookies.ng_csrf;
  if (!c || !/^[a-f0-9]{64}$/.test(c)) {
    c = crypto.randomBytes(32).toString('hex');
    res.cookie('ng_csrf', c, { ...cookieBase(), maxAge: 2 * 60 * 60 * 1000 });
    req.cookies.ng_csrf = c;
  }
  return hmac('csrf:' + c);
}

function verifyCsrf(req) {
  const c = req.cookies.ng_csrf;
  const t = req.body && req.body._csrf;
  if (!c || typeof t !== 'string') return false;
  return safeEq(hmac('csrf:' + c), t);
}

/** Signed timestamp used as a time-trap (bots submit instantly). */
const issueTs = () => { const t = Date.now(); return `${t}.${hmac('ts:' + t)}`; };
function checkTs(v) {
  if (typeof v !== 'string') return false;
  const [t, sig] = v.split('.');
  if (!/^\d{10,15}$/.test(t || '') || !sig || !safeEq(hmac('ts:' + t), sig)) return false;
  const age = Date.now() - Number(t);
  return age >= 2500 && age <= 6 * 60 * 60 * 1000;
}

/** Reject cross-site POSTs by checking Origin/Referer against our own host. */
function sameOrigin(req) {
  const src = req.get('origin') || req.get('referer');
  if (!src) return !config.isProd; // browsers always send Origin on POST
  try {
    const u = new URL(src);
    const host = req.get('host');
    return u.host === host || u.origin === config.siteUrl;
  } catch { return false; }
}

const ipHash = (req) => crypto.createHash('sha256').update(config.sessionSecret + '|' + (req.ip || '')).digest('hex').slice(0, 32);

async function verifyTurnstile(token, ip) {
  if (!config.turnstileSecret) return true;
  if (typeof token !== 'string' || !token || token.length > 2048) return false;
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret: config.turnstileSecret, response: token, remoteip: ip || '' }),
      signal: AbortSignal.timeout(5000),
    });
    return (await r.json()).success === true;
  } catch { return false; }
}

// ---- Upload content verification (extension + magic bytes) ----
const SIGS = {
  pdf: [[0x25, 0x50, 0x44, 0x46]],
  jpg: [[0xff, 0xd8, 0xff]], jpeg: [[0xff, 0xd8, 0xff]],
  png: [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  webp: [[0x52, 0x49, 0x46, 0x46]],
  docx: [[0x50, 0x4b, 0x03, 0x04]], xlsx: [[0x50, 0x4b, 0x03, 0x04]],
  doc: [[0xd0, 0xcf, 0x11, 0xe0]], xls: [[0xd0, 0xcf, 0x11, 0xe0]],
};
function checkUpload(file) {
  const ext = (file.originalname.split('.').pop() || '').toLowerCase();
  const sigs = SIGS[ext];
  if (!sigs || file.size < 8) return null;
  const buf = file.buffer;
  if (!sigs.some((s) => s.every((b, i) => buf[i] === b))) return null;
  if (ext === 'webp' && buf.slice(8, 12).toString('ascii') !== 'WEBP') return null;
  return ext;
}

const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp']);
function checkImageUpload(file) {
  const ext = checkUpload(file);
  return ext && IMAGE_EXTS.has(ext) ? ext : null;
}

const makeRef = () => {
  const d = new Date();
  const ymd = `${String(d.getUTCFullYear()).slice(2)}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = ''; for (const b of crypto.randomBytes(5)) s += alphabet[b % alphabet.length];
  return `NG-${ymd}-${s}`;
};

module.exports = { parseCookies, cookieBase, csrfToken, verifyCsrf, issueTs, checkTs, sameOrigin, ipHash, verifyTurnstile, checkUpload, checkImageUpload, makeRef, safeEq, hmac };
