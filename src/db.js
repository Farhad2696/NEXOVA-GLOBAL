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

function computeAnalytics(inquiries, employees, activities) {
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const ms7d = now.getTime() - 7 * 86400000;
  const ms30d = now.getTime() - 30 * 86400000;

  const byStatus = { new: 0, 'in-progress': 0, quoted: 0, won: 0, closed: 0, spam: 0 };
  const byType = { quote: 0, quick: 0, contact: 0, visit: 0 };
  const byCountry = {};
  const byProduct = {};
  const workload = {};

  // Build 30-day date buckets
  const dayBuckets = {};
  const dayKeys = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86400000);
    const key = d.toISOString().slice(0, 10);
    dayKeys.push(key);
    dayBuckets[key] = 0;
  }

  let last7 = 0;
  let last30 = 0;
  let unassigned = 0;
  let urgentOpen = 0;
  const followUps = [];

  for (const r of inquiries) {
    if (r.status in byStatus) byStatus[r.status]++;
    if (r.type in byType) byType[r.type]++;

    const ts = new Date(String(r.created_at || '').replace(' ', 'T') + (String(r.created_at || '').includes('T') ? '' : 'Z')).getTime();
    if (!Number.isNaN(ts)) {
      if (ts >= ms7d) last7++;
      if (ts >= ms30d) last30++;
      const dk = new Date(ts).toISOString().slice(0, 10);
      if (dk in dayBuckets) dayBuckets[dk]++;
    }

    const country = (r.country || '').trim();
    if (country) byCountry[country] = (byCountry[country] || 0) + 1;

    const product = (r.product || '').trim();
    if (product) byProduct[product] = (byProduct[product] || 0) + 1;

    const isOpen = !['won', 'closed', 'spam'].includes(r.status);
    if (isOpen) {
      if (!r.assigned_to) unassigned++;
      else workload[r.assigned_to] = (workload[r.assigned_to] || 0) + 1;
      if (r.priority === 'urgent' || r.priority === 'high') urgentOpen++;
    }
    if (r.follow_up_date && isOpen) {
      followUps.push({ ...normRow(r), overdue: r.follow_up_date < todayStr });
    }
  }

  followUps.sort((a, b) => String(a.follow_up_date).localeCompare(String(b.follow_up_date)));

  const total = inquiries.length;
  const validLeads = Math.max(0, total - byStatus.spam);
  const winRate = validLeads > 0 ? Math.round((byStatus.won / validLeads) * 100) : 0;

  const topEntries = (obj, limit = 6) => Object.entries(obj)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([label, value]) => ({ label, value }));

  const empMap = Object.fromEntries(employees.map((e) => [e.id, e]));
  const empWorkload = employees
    .filter((e) => e.status === 'active')
    .map((e) => ({ label: e.full_name, value: workload[e.id] || 0 }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 6);

  const trend30 = dayKeys.map((k) => ({ label: k.slice(5), value: dayBuckets[k] }));
  const typeLabels = { quote: 'Full RFQ', quick: 'Quick Enquiry', contact: 'Contact', visit: 'Factory Visit' };
  const typeChart = Object.entries(byType).map(([k, v]) => ({ label: typeLabels[k] || k, value: v }));

  return {
    kpis: {
      total,
      newCount: byStatus.new,
      openCount: byStatus.new + byStatus['in-progress'] + byStatus.quoted,
      wonCount: byStatus.won,
      winRate,
      last7,
      last30,
      unassigned,
      urgentOpen,
      activeEmployees: employees.filter((e) => e.status === 'active').length,
      totalEmployees: employees.length,
      dueFollowUps: followUps.length,
    },
    byStatus,
    trend30,
    typeChart,
    topCountries: topEntries(byCountry, 6),
    topProducts: topEntries(byProduct, 6),
    empWorkload,
    followUps: followUps.slice(0, 8),
    recentInquiries: inquiries.slice(0, 6).map(normRow),
    recentActivity: activities.slice(0, 12).map(normRow),
    empMap,
  };
}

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
      const { error } = await client.storage.from(bucket).upload(storedName, buffer, { contentType, upsert: false });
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
      const payload = { manager_inq_unread: true, owner_inq_unread: true, ...record };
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

    async listInquiries({ status = '', type = '', priority = '', assignedTo = '', q = '', page = 1, pageSize = 25 }) {
      const client = await ensureClient();
      let query = client
        .from('inquiries')
        .select('id, ref, type, created_at, name, company, email, country, product, status, priority, assigned_to, follow_up_date, file_name', { count: 'exact' })
        .order('id', { ascending: false });

      if (status) query = query.eq('status', status);
      if (type) query = query.eq('type', type);
      if (priority) query = query.eq('priority', priority);
      if (assignedTo === 'unassigned') query = query.is('assigned_to', null);
      else if (/^\d+$/.test(String(assignedTo))) query = query.eq('assigned_to', parseInt(assignedTo, 10));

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

    async getInquiryPublicStatus(ref) {
      const client = await ensureClient();
      const { data, error } = await client
        .from('inquiries')
        .select('ref, type, created_at, product, status, follow_up_date')
        .eq('ref', String(ref || '').trim().toUpperCase())
        .neq('status', 'spam')
        .maybeSingle();
      if (error) throw new Error('DB getInquiryPublicStatus failed: ' + error.message);
      return normRow(data);
    },

    async updateInquiry(id, { status, notes, priority, assigned_to, follow_up_date, employee_task_unread, manager_inq_unread, owner_inq_unread, extra }) {
      const client = await ensureClient();
      const patch = {};
      if (status !== undefined) patch.status = status;
      if (notes !== undefined) patch.notes = notes;
      if (priority !== undefined) patch.priority = priority;
      if (assigned_to !== undefined) patch.assigned_to = assigned_to;
      if (follow_up_date !== undefined) patch.follow_up_date = follow_up_date;
      if (employee_task_unread !== undefined) patch.employee_task_unread = employee_task_unread;
      if (manager_inq_unread !== undefined) patch.manager_inq_unread = manager_inq_unread;
      if (owner_inq_unread !== undefined) patch.owner_inq_unread = owner_inq_unread;
      if (extra !== undefined) {
        patch.extra = typeof extra === 'string' ? JSON.parse(extra) : extra;
      }
      const { error } = await client.from('inquiries').update(patch).eq('id', id);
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

    // ---------- Employees ----------
    async listEmployees({ status = '', department = '', q = '' } = {}) {
      const client = await ensureClient();
      let query = client.from('employees').select('*').order('full_name', { ascending: true });
      if (status) query = query.eq('status', status);
      if (department) query = query.eq('department', department);
      const safeQ = String(q || '').replace(/[,()"%\\*']/g, '').trim();
      if (safeQ) {
        query = query.or(`full_name.ilike.*${safeQ}*,email.ilike.*${safeQ}*,job_title.ilike.*${safeQ}*,location.ilike.*${safeQ}*`);
      }
      const { data, error } = await query;
      if (error) throw new Error('DB listEmployees failed: ' + error.message);
      return (data || []).map(normRow);
    },

    async getEmployee(id) {
      const client = await ensureClient();
      const { data, error } = await client.from('employees').select('*').eq('id', id).maybeSingle();
      if (error) throw new Error('DB getEmployee failed: ' + error.message);
      return normRow(data);
    },

    async createEmployee(emp) {
      const client = await ensureClient();
      const { data, error } = await client.from('employees').insert(emp).select('*').single();
      if (error) throw new Error('DB createEmployee failed: ' + error.message);
      return normRow(data);
    },

    async updateEmployee(id, emp) {
      const client = await ensureClient();
      const { error } = await client.from('employees').update(emp).eq('id', id);
      if (error) throw new Error('DB updateEmployee failed: ' + error.message);
    },

    async deleteEmployee(id) {
      const client = await ensureClient();
      const { data } = await client.from('employees').select('photo_stored').eq('id', id).maybeSingle();
      if (data && data.photo_stored) await repo.deleteEmployeePhoto(data.photo_stored);
      const { error } = await client.from('employees').delete().eq('id', id);
      if (error) throw new Error('DB deleteEmployee failed: ' + error.message);
    },

    async uploadEmployeePhoto(storedName, buffer, ext) {
      const client = await ensureClient();
      const contentType = MIME_BY_EXT[ext] || 'image/jpeg';
      const { error } = await client.storage.from(bucket).upload('employees/' + storedName, buffer, { contentType, upsert: false });
      if (error) throw new Error('Employee photo upload failed: ' + error.message);
    },

    async downloadEmployeePhoto(storedName) {
      const client = await ensureClient();
      const { data, error } = await client.storage.from(bucket).download('employees/' + storedName);
      if (error || !data) return null;
      return Buffer.from(await data.arrayBuffer());
    },

    async deleteEmployeePhoto(storedName) {
      if (!storedName || !/^[a-f0-9]{32}\.(jpg|jpeg|png|webp)$/.test(storedName)) return;
      const client = await ensureClient();
      await client.storage.from(bucket).remove(['employees/' + storedName]);
    },

    async getEmployeeOpenCounts() {
      const client = await ensureClient();
      const { data } = await client
        .from('inquiries')
        .select('assigned_to, status')
        .not('assigned_to', 'is', null);
      const counts = {};
      for (const r of data || []) {
        if (!['won', 'closed', 'spam'].includes(r.status)) {
          counts[r.assigned_to] = (counts[r.assigned_to] || 0) + 1;
        }
      }
      return counts;
    },

    // ---------- Activity Log & Analytics ----------
    async logActivity(actor, action, entity, entityId, detail) {
      try {
        const client = await ensureClient();
        await client.from('activity_log').insert({
          actor: String(actor || 'admin').slice(0, 80),
          action: String(action || '').slice(0, 80),
          entity: String(entity || '').slice(0, 60),
          entity_id: entityId == null ? null : String(entityId).slice(0, 60),
          detail: detail ? String(detail).slice(0, 1000) : null,
        });
      } catch { /* audit logging is best-effort */ }
    },

    async listActivity({ limit = 100, entity = '', entityId = '' } = {}) {
      const client = await ensureClient();
      let query = client.from('activity_log').select('*').order('id', { ascending: false }).limit(limit);
      if (entity) query = query.eq('entity', entity);
      if (entityId) query = query.eq('entity_id', String(entityId));
      const { data, error } = await query;
      if (error) throw new Error('DB listActivity failed: ' + error.message);
      return (data || []).map(normRow);
    },

    async getDashboardAnalytics() {
      const client = await ensureClient();
      const [inqRes, empRes, actRes] = await Promise.all([
        client
          .from('inquiries')
          .select('id, ref, type, created_at, name, company, country, product, status, priority, assigned_to, follow_up_date')
          .order('id', { ascending: false })
          .limit(2000),
        client.from('employees').select('id, full_name, department, status, job_title').order('full_name', { ascending: true }),
        client.from('activity_log').select('*').order('id', { ascending: false }).limit(15),
      ]);
      if (inqRes.error) throw new Error('Dashboard inquiries failed: ' + inqRes.error.message);
      return computeAnalytics(inqRes.data || [], empRes.data || [], actRes.data || []);
    },

    // ---------- Auth Sessions & Lockouts ----------
    async getSession(hashedId) {
      const client = await ensureClient();
      const { data, error } = await client
        .from('sessions')
        .select('id, csrf, expires_at, employee_id, username, role, department, full_name')
        .eq('id', hashedId)
        .maybeSingle();
      if (error || !data) return null;
      return {
        id: data.id,
        csrf: data.csrf,
        expires_at: new Date(data.expires_at).getTime(),
        employee_id: data.employee_id || null,
        username: data.username || 'admin',
        role: data.role || 'owner',
        department: data.department || null,
        full_name: data.full_name || data.username || 'Owner',
      };
    },

    async createSession(hashedId, csrf, expiresAtMs, userMeta = {}) {
      const client = await ensureClient();
      const { error } = await client.from('sessions').insert({
        id: hashedId,
        csrf,
        expires_at: new Date(expiresAtMs).toISOString(),
        employee_id: userMeta.employee_id || null,
        username: userMeta.username || 'admin',
        role: userMeta.role || 'owner',
        department: userMeta.department || null,
        full_name: userMeta.full_name || userMeta.username || 'Owner',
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
  require('./db-erp')(repo, { ensureClient, bucket, normRow });
} else if (process.env.VERCEL) {
  const missing = async () => {
    throw new Error('Supabase is not configured on Vercel yet. Add SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SERVER_EMAIL and SUPABASE_SERVER_PASSWORD in Vercel Settings -> Environment Variables.');
  };
  repo = {
    mode: 'unconfigured',
    uploadAttachment: missing, downloadAttachment: missing, deleteAttachment: async () => {},
    insertInquiry: missing, listInquiries: missing, getInquiry: missing, updateInquiry: missing, deleteInquiry: missing, exportInquiries: missing,
    listEmployees: missing, getEmployee: missing, createEmployee: missing, updateEmployee: missing, deleteEmployee: missing, getEmployeeOpenCounts: async () => ({}),
    uploadEmployeePhoto: missing, downloadEmployeePhoto: missing, deleteEmployeePhoto: async () => {},
    logActivity: async () => {}, listActivity: async () => [], getDashboardAnalytics: missing,
    getSession: async () => null, createSession: missing, deleteSession: async () => {},
    getLoginAttempt: missing, recordLoginFail: missing, clearLoginAttempt: async () => {}, cleanupExpired: async () => {},
    getLatestInquiryByEmail: missing, deleteInquiriesByEmail: async () => {},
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
    CREATE TABLE IF NOT EXISTS employees (
      id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL DEFAULT (datetime('now')),
      full_name TEXT NOT NULL, email TEXT, phone TEXT, job_title TEXT,
      department TEXT NOT NULL DEFAULT 'Other', status TEXT NOT NULL DEFAULT 'active',
      hire_date TEXT, location TEXT, languages TEXT, notes TEXT, photo_stored TEXT
    );
    CREATE TABLE IF NOT EXISTS inquiries (
      id INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT NOT NULL UNIQUE, type TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')), name TEXT NOT NULL, company TEXT, email TEXT NOT NULL,
      phone TEXT, country TEXT, city TEXT, product TEXT, details TEXT, quantity TEXT, budget TEXT,
      timeline TEXT, shipping TEXT, comments TEXT, extra TEXT, file_name TEXT, file_stored TEXT,
      file_size INTEGER, ip_hash TEXT, status TEXT NOT NULL DEFAULT 'new', notes TEXT,
      assigned_to INTEGER REFERENCES employees(id) ON DELETE SET NULL,
      priority TEXT NOT NULL DEFAULT 'normal', follow_up_date TEXT
    );
    CREATE TABLE IF NOT EXISTS activity_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL DEFAULT (datetime('now')),
      actor TEXT NOT NULL, action TEXT NOT NULL, entity TEXT NOT NULL, entity_id TEXT, detail TEXT
    );
    CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, csrf TEXT NOT NULL, expires_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS login_attempts (ip_hash TEXT PRIMARY KEY, fails INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0);
  `);

  repo = {
    mode: 'sqlite',
    async uploadAttachment(storedName, buffer) { fs.writeFileSync(path.join(uploadDir, storedName), buffer, { mode: 0o600 }); },
    async downloadAttachment(storedName) { const p = path.join(uploadDir, storedName); return fs.existsSync(p) ? fs.readFileSync(p) : null; },
    async deleteAttachment(storedName) { if (storedName && /^[a-f0-9]{32}\.[a-z]{3,4}$/.test(storedName)) fs.rmSync(path.join(uploadDir, storedName), { force: true }); },
    async insertInquiry(record) {
      const cols = ['ref', 'type', 'name', 'company', 'email', 'phone', 'country', 'city', 'product', 'details', 'quantity', 'budget', 'timeline', 'shipping', 'comments', 'extra', 'file_name', 'file_stored', 'file_size', 'ip_hash'];
      const r = sqlite.prepare(`INSERT INTO inquiries (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...cols.map((c) => record[c] ?? null));
      return { id: Number(r.lastInsertRowid), ref: record.ref };
    },
    async listInquiries({ status = '', type = '', priority = '', assignedTo = '', q = '', page = 1, pageSize = 25 }) {
      const where = []; const params = [];
      if (status) { where.push('status = ?'); params.push(status); }
      if (type) { where.push('type = ?'); params.push(type); }
      if (priority) { where.push('priority = ?'); params.push(priority); }
      if (assignedTo === 'unassigned') where.push('assigned_to IS NULL');
      else if (/^\d+$/.test(String(assignedTo))) { where.push('assigned_to = ?'); params.push(parseInt(assignedTo, 10)); }
      if (q) { where.push('(name LIKE ? OR company LIKE ? OR email LIKE ? OR ref LIKE ? OR product LIKE ?)'); const l = `%${q.replace(/[%_\\]/g, '')}%`; params.push(l, l, l, l, l); }
      const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
      const total = sqlite.prepare(`SELECT COUNT(*) c FROM inquiries ${w}`).get(...params).c;
      const rows = sqlite.prepare(`SELECT id, ref, type, created_at, name, company, email, country, product, status, priority, assigned_to, follow_up_date, file_name FROM inquiries ${w} ORDER BY id DESC LIMIT ? OFFSET ?`).all(...params, pageSize, (page - 1) * pageSize);
      const counts = Object.fromEntries(sqlite.prepare('SELECT status, COUNT(*) c FROM inquiries GROUP BY status').all().map((r) => [r.status, r.c]));
      return { rows, total, counts };
    },
    async getInquiry(id) { return sqlite.prepare('SELECT * FROM inquiries WHERE id = ?').get(id) || null; },
    async getInquiryPublicStatus(ref) {
      return sqlite.prepare("SELECT ref, type, created_at, product, status, follow_up_date FROM inquiries WHERE ref = ? AND status != 'spam'").get(String(ref || '').trim().toUpperCase()) || null;
    },
    async updateInquiry(id, { status, notes, priority = 'normal', assigned_to = null, follow_up_date = null }) {
      sqlite.prepare('UPDATE inquiries SET status = ?, notes = ?, priority = ?, assigned_to = ?, follow_up_date = ? WHERE id = ?').run(status, notes, priority, assigned_to, follow_up_date, id);
    },
    async deleteInquiry(id) {
      const r = sqlite.prepare('SELECT file_stored FROM inquiries WHERE id = ?').get(id);
      if (r && r.file_stored) await repo.deleteAttachment(r.file_stored);
      sqlite.prepare('DELETE FROM inquiries WHERE id = ?').run(id);
    },
    async exportInquiries(cols) { return sqlite.prepare(`SELECT ${cols.join(',')} FROM inquiries ORDER BY id DESC`).all(); },
    async listEmployees({ status = '', department = '', q = '' } = {}) {
      const where = []; const params = [];
      if (status) { where.push('status = ?'); params.push(status); }
      if (department) { where.push('department = ?'); params.push(department); }
      if (q) { where.push('(full_name LIKE ? OR email LIKE ? OR job_title LIKE ? OR location LIKE ?)'); const l = `%${q.replace(/[%_\\]/g, '')}%`; params.push(l, l, l, l); }
      const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
      return sqlite.prepare(`SELECT * FROM employees ${w} ORDER BY full_name ASC`).all(...params);
    },
    async getEmployee(id) { return sqlite.prepare('SELECT * FROM employees WHERE id = ?').get(id) || null; },
    async createEmployee(e) {
      const cols = ['full_name', 'email', 'phone', 'job_title', 'department', 'status', 'hire_date', 'location', 'languages', 'notes', 'photo_stored'];
      const r = sqlite.prepare(`INSERT INTO employees (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...cols.map((c) => e[c] ?? null));
      return sqlite.prepare('SELECT * FROM employees WHERE id = ?').get(Number(r.lastInsertRowid));
    },
    async updateEmployee(id, e) {
      const cols = ['full_name', 'email', 'phone', 'job_title', 'department', 'status', 'hire_date', 'location', 'languages', 'notes', 'photo_stored'];
      sqlite.prepare(`UPDATE employees SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(...cols.map((c) => e[c] ?? null), id);
    },
    async deleteEmployee(id) {
      const r = sqlite.prepare('SELECT photo_stored FROM employees WHERE id = ?').get(id);
      if (r && r.photo_stored) await repo.deleteEmployeePhoto(r.photo_stored);
      sqlite.prepare('DELETE FROM employees WHERE id = ?').run(id);
    },
    async uploadEmployeePhoto(storedName, buffer) {
      const dir = path.join(uploadDir, 'employees');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, storedName), buffer, { mode: 0o600 });
    },
    async downloadEmployeePhoto(storedName) {
      const p = path.join(uploadDir, 'employees', storedName);
      return fs.existsSync(p) ? fs.readFileSync(p) : null;
    },
    async deleteEmployeePhoto(storedName) {
      if (storedName && /^[a-f0-9]{32}\.(jpg|jpeg|png|webp)$/.test(storedName)) {
        fs.rmSync(path.join(uploadDir, 'employees', storedName), { force: true });
      }
    },
    async getEmployeeOpenCounts() {
      const rows = sqlite.prepare("SELECT assigned_to, COUNT(*) c FROM inquiries WHERE assigned_to IS NOT NULL AND status NOT IN ('won','closed','spam') GROUP BY assigned_to").all();
      return Object.fromEntries(rows.map((r) => [r.assigned_to, r.c]));
    },
    async logActivity(actor, action, entity, entityId, detail) {
      sqlite.prepare('INSERT INTO activity_log (actor, action, entity, entity_id, detail) VALUES (?,?,?,?,?)').run(actor, action, entity, entityId == null ? null : String(entityId), detail || null);
    },
    async listActivity({ limit = 100, entity = '', entityId = '' } = {}) {
      const where = []; const params = [];
      if (entity) { where.push('entity = ?'); params.push(entity); }
      if (entityId) { where.push('entity_id = ?'); params.push(String(entityId)); }
      const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
      return sqlite.prepare(`SELECT * FROM activity_log ${w} ORDER BY id DESC LIMIT ?`).all(...params, limit);
    },
    async getDashboardAnalytics() {
      const inqs = sqlite.prepare('SELECT * FROM inquiries ORDER BY id DESC LIMIT 2000').all();
      const emps = sqlite.prepare('SELECT * FROM employees ORDER BY full_name ASC').all();
      const acts = sqlite.prepare('SELECT * FROM activity_log ORDER BY id DESC LIMIT 15').all();
      return computeAnalytics(inqs, emps, acts);
    },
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
