'use strict';
const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');
const config = require('./config');

const MIME_BY_EXT = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

const fmtDate = (v) => {
  if (!v) return '';
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(String(v))) return String(v);
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? String(v) : d.toISOString().replace('T', ' ').slice(0, 19);
};

const normRow = (r) => {
  if (!r) return null;
  const out = { ...r };
  if (out.created_at) out.created_at = fmtDate(out.created_at);
  if (out.extra && typeof out.extra === 'object') out.extra = JSON.stringify(out.extra);
  return out;
};

const useSupabase = Boolean(config.supabase.url && (config.supabase.secretKey || config.supabase.publishableKey));

let repo;

if (useSupabase) {
  const apiKey = config.supabase.secretKey || config.supabase.publishableKey;
  const usesServiceAccount = !config.supabase.secretKey;
  const sb = createClient(config.supabase.url, apiKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  let currentSession = null;
  let authInFlight = null;

  async function ensureClient() {
    if (!usesServiceAccount) return sb;
    const now = Date.now();
    if (currentSession && currentSession.expires_at * 1000 - now > 60_000) return sb;
    if (authInFlight) { await authInFlight; return sb; }

    authInFlight = (async () => {
      try {
        if (currentSession && currentSession.refresh_token) {
          const { data, error } = await sb.auth.refreshSession({ refresh_token: currentSession.refresh_token });
          if (!error && data && data.session) { currentSession = data.session; return; }
        }
        if (!config.supabase.serverEmail || !config.supabase.serverPassword) {
          throw new Error('Supabase requires either SUPABASE_SECRET_KEY or SUPABASE_SERVER_EMAIL + SUPABASE_SERVER_PASSWORD');
        }
        const { data, error } = await sb.auth.signInWithPassword({
          email: config.supabase.serverEmail,
          password: config.supabase.serverPassword,
        });
        if (error || !data.session) throw new Error('Supabase server auth failed: ' + (error ? error.message : 'no session'));
        currentSession = data.session;
      } finally {
        authInFlight = null;
      }
    })();

    await authInFlight;
    return sb;
  }

  const bucket = config.supabase.bucket;

  repo = {
    mode: 'supabase',

    async uploadAttachment(storedName, buffer, ext) {
      const client = await ensureClient();
      const contentType = MIME_BY_EXT[ext] || 'application/octet-stream';
      const { error } = await client.storage.from(bucket).upload(storedName, buffer, {
        contentType,
        upsert: false,
      });
      if (error) throw new Error('Storage upload failed: ' + error.message);
    },

    async downloadAttachment(storedName) {
      const client = await ensureClient();
      const { data, error } = await client.storage.from(bucket).download(storedName);
      if (error || !data) return null;
      return Buffer.from(await data.arrayBuffer());
    },

    async deleteAttachment(storedName) {
      if (!storedName || !/^[a-f0-9]{32}\.[a-z]{3,4}$/.test(storedName)) return;
      const client = await ensureClient();
      await client.storage.from(bucket).remove([storedName]);
    },

    async insertInquiry(record) {
      const client = await ensureClient();
      const payload = { ...record };
      if (typeof payload.extra === 'string') {
        try { payload.extra = JSON.parse(payload.extra); } catch { /* leave as is */ }
      }
      const { data, error } = await client.from('inquiries').insert(payload).select('id, ref').single();
      if (error) {
        if (error.code === '23505' || /duplicate|unique/i.test(error.message)) {
          const dup = new Error('UNIQUE constraint failed: inquiries.ref');
          dup.code = 'UNIQUE';
          throw dup;
        }
        throw new Error('DB insert failed: ' + error.message);
      }
      return data;
    },

    async listInquiries({ status = '', type = '', q = '', page = 1, pageSize = 25 }) {
      const client = await ensureClient();
      let query = client
        .from('inquiries')
        .select('id, ref, type, created_at, name, company, email, country, product, status, file_name', { count: 'exact' })
        .order('id', { ascending: false });

      if (status) query = query.eq('status', status);
      if (type) query = query.eq('type', type);
      const safeQ = String(q || '').replace(/[,()"%\\*']/g, '').trim();
      if (safeQ) {
        query = query.or(
          `name.ilike.*${safeQ}*,company.ilike.*${safeQ}*,email.ilike.*${safeQ}*,ref.ilike.*${safeQ}*,product.ilike.*${safeQ}*`,
        );
      }

      const from = (page - 1) * pageSize;
      const to = from + pageSize - 1;
      const [{ data: rows, count, error }, { data: allStatuses, error: statusErr }] = await Promise.all([
        query.range(from, to),
        client.from('inquiries').select('status'),
      ]);
      if (error) throw new Error('DB list failed: ' + error.message);
      if (statusErr) throw new Error('DB status count failed: ' + statusErr.message);

      const counts = {};
      for (const r of allStatuses || []) counts[r.status] = (counts[r.status] || 0) + 1;
      return { rows: (rows || []).map(normRow), total: count || 0, counts };
    },

    async getInquiry(id) {
      const client = await ensureClient();
      const { data, error } = await client.from('inquiries').select('*').eq('id', id).maybeSingle();
      if (error) throw new Error('DB getInquiry failed: ' + error.message);
      return normRow(data);
    },

    async updateInquiry(id, { status, notes }) {
      const client = await ensureClient();
      const { error } = await client.from('inquiries').update({ status, notes }).eq('id', id);
      if (error) throw new Error('DB updateInquiry failed: ' + error.message);
    },

    async deleteInquiry(id) {
      const client = await ensureClient();
      const { data } = await client.from('inquiries').select('file_stored').eq('id', id).maybeSingle();
      if (data && data.file_stored) await repo.deleteAttachment(data.file_stored);
      const { error } = await client.from('inquiries').delete().eq('id', id);
      if (error) throw new Error('DB deleteInquiry failed: ' + error.message);
    },

    async exportInquiries(cols) {
      const client = await ensureClient();
      const { data, error } = await client.from('inquiries').select(cols.join(',')).order('id', { ascending: false });
      if (error) throw new Error('DB export failed: ' + error.message);
      return (data || []).map(normRow);
    },

    async getSession(hashedId) {
      const client = await ensureClient();
      const { data, error } = await client.from('sessions').select('id, csrf, expires_at').eq('id', hashedId).maybeSingle();
      if (error || !data) return null;
      return { id: data.id, csrf: data.csrf, expires_at: new Date(data.expires_at).getTime() };
    },

    async createSession(hashedId, csrf, expiresAtMs) {
      const client = await ensureClient();
      const { error } = await client.from('sessions').insert({
        id: hashedId,
        csrf,
        expires_at: new Date(expiresAtMs).toISOString(),
      });
      if (error) throw new Error('DB createSession failed: ' + error.message);
    },

    async deleteSession(hashedId) {
      const client = await ensureClient();
      await client.from('sessions').delete().eq('id', hashedId);
    },

    async getLoginAttempt(ipHash) {
      const client = await ensureClient();
      const { data, error } = await client.from('login_attempts').select('fails, locked_until').eq('ip_hash', ipHash).maybeSingle();
      if (error || !data) return null;
      return { fails: data.fails, locked_until: new Date(data.locked_until).getTime() };
    },

    async recordLoginFail(ipHash, fails, lockedUntilMs) {
      const client = await ensureClient();
      const { error } = await client.from('login_attempts').upsert({
        ip_hash: ipHash,
        fails,
        locked_until: new Date(lockedUntilMs || 0).toISOString(),
      }, { onConflict: 'ip_hash' });
      if (error) throw new Error('DB recordLoginFail failed: ' + error.message);
    },

    async clearLoginAttempt(ipHash) {
      const client = await ensureClient();
      await client.from('login_attempts').delete().eq('ip_hash', ipHash);
    },

    async cleanupExpired() {
      const client = await ensureClient();
      const nowIso = new Date().toISOString();
      await client.from('sessions').delete().lt('expires_at', nowIso);
      await client.from('login_attempts').delete().lt('locked_until', nowIso).eq('fails', 0);
    },

    async getLatestInquiryByEmail(email) {
      const client = await ensureClient();
      const { data, error } = await client.from('inquiries').select('*').eq('email', email).order('id', { ascending: false }).limit(1).maybeSingle();
      if (error) throw new Error(error.message);
      return normRow(data);
    },

    async deleteInquiriesByEmail(email) {
      const client = await ensureClient();
      const { data } = await client.from('inquiries').select('id, file_stored').eq('email', email);
      for (const r of data || []) {
        if (r.file_stored) await repo.deleteAttachment(r.file_stored);
      }
      await client.from('inquiries').delete().eq('email', email);
    },
  };
} else if (process.env.VERCEL) {
  // Serverless environment without SUPABASE_URL configured yet: do not touch read-only disk or crash at cold start
  const missing = async () => {
    throw new Error('Supabase is not configured on Vercel yet. Add SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SERVER_EMAIL and SUPABASE_SERVER_PASSWORD in Vercel Settings -> Environment Variables.');
  };
  repo = {
    mode: 'unconfigured',
    uploadAttachment: missing,
    downloadAttachment: missing,
    deleteAttachment: async () => {},
    insertInquiry: missing,
    listInquiries: missing,
    getInquiry: missing,
    updateInquiry: missing,
    deleteInquiry: missing,
    exportInquiries: missing,
    getSession: async () => null,
    createSession: missing,
    deleteSession: async () => {},
    getLoginAttempt: missing,
    recordLoginFail: missing,
    clearLoginAttempt: async () => {},
    cleanupExpired: async () => {},
    getLatestInquiryByEmail: missing,
    deleteInquiriesByEmail: async () => {},
  };
} else {
  // Local offline fallback (only used locally when SUPABASE_URL is not configured)
  const { DatabaseSync } = require('node:sqlite');
  const uploadDir = path.join(config.dataDir, 'uploads');
  fs.mkdirSync(uploadDir, { recursive: true });
  const sqlite = new DatabaseSync(path.join(config.dataDir, 'nexova.db'));
  sqlite.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS inquiries (
      id INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT NOT NULL UNIQUE, type TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')), name TEXT NOT NULL, company TEXT, email TEXT NOT NULL,
      phone TEXT, country TEXT, city TEXT, product TEXT, details TEXT, quantity TEXT, budget TEXT,
      timeline TEXT, shipping TEXT, comments TEXT, extra TEXT, file_name TEXT, file_stored TEXT,
      file_size INTEGER, ip_hash TEXT, status TEXT NOT NULL DEFAULT 'new', notes TEXT
    );
    CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, csrf TEXT NOT NULL, expires_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS login_attempts (ip_hash TEXT PRIMARY KEY, fails INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0);
  `);

  repo = {
    mode: 'sqlite',
    async uploadAttachment(storedName, buffer) { fs.writeFileSync(path.join(uploadDir, storedName), buffer, { mode: 0o600 }); },
    async downloadAttachment(storedName) {
      const p = path.join(uploadDir, storedName);
      return fs.existsSync(p) ? fs.readFileSync(p) : null;
    },
    async deleteAttachment(storedName) {
      if (storedName && /^[a-f0-9]{32}\.[a-z]{3,4}$/.test(storedName)) fs.rmSync(path.join(uploadDir, storedName), { force: true });
    },
    async insertInquiry(record) {
      const cols = ['ref', 'type', 'name', 'company', 'email', 'phone', 'country', 'city', 'product', 'details', 'quantity', 'budget', 'timeline', 'shipping', 'comments', 'extra', 'file_name', 'file_stored', 'file_size', 'ip_hash'];
      const r = sqlite.prepare(`INSERT INTO inquiries (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...cols.map((c) => record[c] ?? null));
      return { id: Number(r.lastInsertRowid), ref: record.ref };
    },
    async listInquiries({ status = '', type = '', q = '', page = 1, pageSize = 25 }) {
      const where = []; const params = [];
      if (status) { where.push('status = ?'); params.push(status); }
      if (type) { where.push('type = ?'); params.push(type); }
      if (q) { where.push('(name LIKE ? OR company LIKE ? OR email LIKE ? OR ref LIKE ? OR product LIKE ?)'); const l = `%${q.replace(/[%_\\]/g, '')}%`; params.push(l, l, l, l, l); }
      const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
      const total = sqlite.prepare(`SELECT COUNT(*) c FROM inquiries ${w}`).get(...params).c;
      const rows = sqlite.prepare(`SELECT id, ref, type, created_at, name, company, email, country, product, status, file_name FROM inquiries ${w} ORDER BY id DESC LIMIT ? OFFSET ?`).all(...params, pageSize, (page - 1) * pageSize);
      const counts = Object.fromEntries(sqlite.prepare('SELECT status, COUNT(*) c FROM inquiries GROUP BY status').all().map((r) => [r.status, r.c]));
      return { rows, total, counts };
    },
    async getInquiry(id) { return sqlite.prepare('SELECT * FROM inquiries WHERE id = ?').get(id) || null; },
    async updateInquiry(id, { status, notes }) { sqlite.prepare('UPDATE inquiries SET status = ?, notes = ? WHERE id = ?').run(status, notes, id); },
    async deleteInquiry(id) {
      const r = sqlite.prepare('SELECT file_stored FROM inquiries WHERE id = ?').get(id);
      if (r && r.file_stored) await repo.deleteAttachment(r.file_stored);
      sqlite.prepare('DELETE FROM inquiries WHERE id = ?').run(id);
    },
    async exportInquiries(cols) { return sqlite.prepare(`SELECT ${cols.join(',')} FROM inquiries ORDER BY id DESC`).all(); },
    async getSession(hashedId) { return sqlite.prepare('SELECT id, csrf, expires_at FROM sessions WHERE id = ?').get(hashedId) || null; },
    async createSession(hashedId, csrf, expiresAtMs) { sqlite.prepare('INSERT INTO sessions (id, csrf, expires_at) VALUES (?,?,?)').run(hashedId, csrf, expiresAtMs); },
    async deleteSession(hashedId) { sqlite.prepare('DELETE FROM sessions WHERE id = ?').run(hashedId); },
    async getLoginAttempt(ipHash) { return sqlite.prepare('SELECT fails, locked_until FROM login_attempts WHERE ip_hash = ?').get(ipHash) || null; },
    async recordLoginFail(ipHash, fails, lockedUntilMs) {
      sqlite.prepare('INSERT INTO login_attempts (ip_hash, fails, locked_until) VALUES (?,?,?) ON CONFLICT(ip_hash) DO UPDATE SET fails=?, locked_until=?')
        .run(ipHash, fails, lockedUntilMs, fails, lockedUntilMs);
    },
    async clearLoginAttempt(ipHash) { sqlite.prepare('DELETE FROM login_attempts WHERE ip_hash = ?').run(ipHash); },
    async cleanupExpired() {
      sqlite.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
      sqlite.prepare('DELETE FROM login_attempts WHERE locked_until < ? AND fails = 0').run(Date.now());
    },
    async getLatestInquiryByEmail(email) { return sqlite.prepare('SELECT * FROM inquiries WHERE email = ? ORDER BY id DESC LIMIT 1').get(email) || null; },
    async deleteInquiriesByEmail(email) { sqlite.prepare('DELETE FROM inquiries WHERE email = ?').run(email); },
  };
}

module.exports = repo;
