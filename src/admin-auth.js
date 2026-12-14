'use strict';
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const config = require('./config');
const db = require('./db');
const sec = require('./security');

const DUMMY_HASH = '$2b$12$kOdJiQkmvv2u6crOQkifXuNXzzn9D3eemBe1mt5Y6nNpMiX8vqO6C';
const ROLE_LABELS = { owner: 'Owner', manager: 'Manager', employee: 'Team Member' };

function generatePassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  let out = '';
  for (const b of crypto.randomBytes(14)) out += chars[b % chars.length];
  return out;
}

async function generateUniqueUsername(fullName, requested) {
  let base = String(requested || fullName || 'user')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 28);
  if (base.length < 3) base = 'user.' + crypto.randomBytes(2).toString('hex');
  if (base === config.adminUser.toLowerCase()) base += '.staff';

  let candidate = base;
  for (let i = 0; i < 10; i++) {
    const existing = await db.getEmployeeByUsername(candidate);
    if (!existing) return candidate;
    candidate = `${base.slice(0, 22)}${Math.floor(10 + Math.random() * 89)}`;
  }
  return `${base.slice(0, 20)}.${crypto.randomBytes(2).toString('hex')}`;
}

/** Authenticates either the .env Super-Owner OR an active employee in Supabase. */
async function authenticateUser(username, password) {
  const u = String(username || '').trim().slice(0, 64);
  const p = String(password || '').slice(0, 200);
  if (!u || !p) return null;

  // 1. Check .env super-owner
  const envUserMatch = sec.safeEq(sec.hmac('u:' + u.toLowerCase()), sec.hmac('u:' + config.adminUser.toLowerCase()));
  if (envUserMatch && config.adminPasswordHash) {
    const ok = await bcrypt.compare(p, config.adminPasswordHash);
    if (ok) {
      return {
        employee_id: null,
        username: config.adminUser,
        role: 'owner',
        department: 'Management',
        full_name: 'Owner (' + config.adminUser + ')',
      };
    }
    return null;
  }

  // 2. Check employees table (owner / manager / employee)
  const emp = await db.getEmployeeByUsername(u);
  const hash = emp && emp.password_hash ? emp.password_hash : DUMMY_HASH;
  const passOk = await bcrypt.compare(p, hash);
  if (emp && passOk && emp.login_enabled !== false && emp.status === 'active') {
    return {
      employee_id: emp.id,
      username: emp.username,
      role: emp.role || 'employee',
      department: emp.department || 'Other',
      full_name: emp.full_name,
    };
  }
  return null;
}

function canAccessInquiry(session, inquiry) {
  if (!session || !inquiry) return false;
  if (session.role === 'owner' || session.role === 'manager') return true;
  return Boolean(session.employee_id && inquiry.assigned_to === session.employee_id);
}

/** Encrypted one-time credential flash stored in a short-lived HttpOnly cookie (never persisted in DB). */
function setCredentialFlash(res, payload) {
  const key = crypto.createHash('sha256').update('cred-flash:' + config.sessionSecret).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  const token = Buffer.concat([iv, tag, enc]).toString('base64url');
  res.cookie('ng_cred_once', token, { ...sec.cookieBase(), sameSite: 'strict', maxAge: 3 * 60 * 1000, path: '/admin' });
}

function consumeCredentialFlash(req, res) {
  const token = req.cookies && req.cookies.ng_cred_once;
  if (!token) return null;
  res.clearCookie('ng_cred_once', { path: '/admin' });
  try {
    const buf = Buffer.from(token, 'base64url');
    if (buf.length < 29) return null;
    const key = crypto.createHash('sha256').update('cred-flash:' + config.sessionSecret).digest();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12));
    decipher.setAuthTag(buf.subarray(12, 28));
    const json = Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString('utf8');
    return JSON.parse(json);
  } catch {
    return null;
  }
}

/** AES-256-GCM encryption for Owner-viewable employee passwords (never stored in plaintext in DB). */
function pwKey() {
  return crypto.createHash('sha256').update('emp-pw-vault:' + config.sessionSecret).digest();
}

function encryptPassword(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', pwKey(), iv);
  const enc = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, enc]).toString('base64url');
}

function decryptPassword(token) {
  if (!token || typeof token !== 'string') return null;
  try {
    const buf = Buffer.from(token, 'base64url');
    if (buf.length < 29) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', pwKey(), buf.subarray(0, 12));
    decipher.setAuthTag(buf.subarray(12, 28));
    return Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

module.exports = {
  ROLE_LABELS,
  generatePassword,
  generateUniqueUsername,
  authenticateUser,
  canAccessInquiry,
  setCredentialFlash,
  consumeCredentialFlash,
  encryptPassword,
  decryptPassword,
};
