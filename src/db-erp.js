'use strict';
// ERP & RBAC repository extensions attached to src/db.js when Supabase is active.
const MIME_BY_EXT = {
  pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

module.exports = function attachErpMethods(repo, { ensureClient, bucket, normRow }) {
  Object.assign(repo, {
    // ---------- Auth & User Lookup ----------
    async getEmployeeByUsername(username) {
      const client = await ensureClient();
      const { data, error } = await client
        .from('employees')
        .select('*')
        .ilike('username', String(username || '').trim())
        .maybeSingle();
      if (error) throw new Error('DB getEmployeeByUsername failed: ' + error.message);
      return normRow(data);
    },

    async deleteSessionsForEmployee(employeeId) {
      if (!employeeId) return;
      const client = await ensureClient();
      await client.from('sessions').delete().eq('employee_id', employeeId);
    },

    // ---------- Settings ----------
    async getSettings() {
      const client = await ensureClient();
      const { data } = await client.from('app_settings').select('key, value');
      const map = { manager_can_approve_quotes: 'false', default_currency: 'USD' };
      for (const r of data || []) map[r.key] = r.value;
      return map;
    },

    async setSetting(key, value) {
      const client = await ensureClient();
      const { error } = await client.from('app_settings').upsert(
        { key, value: String(value), updated_at: new Date().toISOString() },
        { onConflict: 'key' },
      );
      if (error) throw new Error('DB setSetting failed: ' + error.message);
    },

    // ---------- Project Files & Progress Notes ----------
    async uploadProjectFile(folder, storedName, buffer, ext) {
      const client = await ensureClient();
      const contentType = MIME_BY_EXT[ext] || 'application/octet-stream';
      const { error } = await client.storage.from(bucket).upload(`${folder}/${storedName}`, buffer, { contentType, upsert: false });
      if (error) throw new Error('Storage upload failed: ' + error.message);
    },

    async downloadProjectFile(folder, storedName) {
      const client = await ensureClient();
      const { data, error } = await client.storage.from(bucket).download(`${folder}/${storedName}`);
      if (error || !data) return null;
      return Buffer.from(await data.arrayBuffer());
    },

    async deleteProjectFile(folder, storedName) {
      if (!storedName || !/^[a-f0-9]{32}\.[a-z]{3,4}$/.test(storedName)) return;
      const client = await ensureClient();
      await client.storage.from(bucket).remove([`${folder}/${storedName}`]);
    },

    async listInquiryNotes(inquiryId) {
      const client = await ensureClient();
      const { data, error } = await client.from('inquiry_notes').select('*').eq('inquiry_id', inquiryId).order('id', { ascending: false });
      if (error) throw new Error('DB listInquiryNotes failed: ' + error.message);
      return (data || []).map(normRow);
    },

    async addInquiryNote({ inquiry_id, author_name, author_role, note }) {
      const client = await ensureClient();
      const { error } = await client.from('inquiry_notes').insert({ inquiry_id, author_name, author_role, note });
      if (error) throw new Error('DB addInquiryNote failed: ' + error.message);
    },

    async listInquiryFiles(inquiryId) {
      const client = await ensureClient();
      const { data, error } = await client.from('inquiry_files').select('*').eq('inquiry_id', inquiryId).order('id', { ascending: false });
      if (error) throw new Error('DB listInquiryFiles failed: ' + error.message);
      return (data || []).map(normRow);
    },

    async getInquiryFile(id) {
      const client = await ensureClient();
      const { data, error } = await client.from('inquiry_files').select('*').eq('id', id).maybeSingle();
      if (error) throw new Error('DB getInquiryFile failed: ' + error.message);
      return normRow(data);
    },

    async addInquiryFile(rec) {
      const client = await ensureClient();
      const { error } = await client.from('inquiry_files').insert(rec);
      if (error) throw new Error('DB addInquiryFile failed: ' + error.message);
    },

    async deleteInquiryFile(id) {
      const client = await ensureClient();
      const { data } = await client.from('inquiry_files').select('file_stored').eq('id', id).maybeSingle();
      if (data && data.file_stored) await repo.deleteProjectFile('projects', data.file_stored);
      await client.from('inquiry_files').delete().eq('id', id);
    },

    // ---------- Quotations ----------
    async listQuotations({ inquiryId = null, status = '', createdBy = null } = {}) {
      const client = await ensureClient();
      let q = client.from('quotations').select('*').order('id', { ascending: false }).limit(200);
      if (inquiryId) q = q.eq('inquiry_id', inquiryId);
      if (status) q = q.eq('status', status);
      if (createdBy) q = q.eq('created_by', createdBy);
      const { data, error } = await q;
      if (error) throw new Error('DB listQuotations failed: ' + error.message);
      return (data || []).map(normRow);
    },

    async getQuotation(id) {
      const client = await ensureClient();
      const { data, error } = await client.from('quotations').select('*').eq('id', id).maybeSingle();
      if (error) throw new Error('DB getQuotation failed: ' + error.message);
      return normRow(data);
    },

    async createQuotation(rec) {
      const client = await ensureClient();
      const { data, error } = await client.from('quotations').insert(rec).select('*').single();
      if (error) throw new Error('DB createQuotation failed: ' + error.message);
      return normRow(data);
    },

    async updateQuotation(id, patch) {
      const client = await ensureClient();
      const { error } = await client.from('quotations').update(patch).eq('id', id);
      if (error) throw new Error('DB updateQuotation failed: ' + error.message);
    },

    async deleteQuotation(id) {
      const client = await ensureClient();
      const { data } = await client.from('quotations').select('file_stored').eq('id', id).maybeSingle();
      if (data && data.file_stored) await repo.deleteProjectFile('quotes', data.file_stored);
      await client.from('quotations').delete().eq('id', id);
    },

    // ---------- Sidebar Red-Dot Notifications ----------
    async getSidebarNotifications(user) {
      const empty = { inquiriesBadge: 0, quotationsBadge: 0, unreadInquiryIds: new Set(), unreadQuoteIds: new Set() };
      try {
        const client = await ensureClient();
        let qRows = [];
        let tRows = [];
        if (user.role === 'manager') {
          const [qRes, tRes] = await Promise.all([
            client.from('quotations').select('id, inquiry_id').eq('status', 'pending_review'),
            client.from('inquiries').select('id').eq('manager_inq_unread', true),
          ]);
          qRows = qRes.data || [];
          tRows = tRes.data || [];
        } else if (user.role === 'owner') {
          const [qRes, tRes] = await Promise.all([
            client.from('quotations').select('id, inquiry_id').in('status', ['pending_review', 'manager_reviewed']),
            client.from('inquiries').select('id').eq('owner_inq_unread', true),
          ]);
          qRows = qRes.data || [];
          tRows = tRes.data || [];
        } else {
          const empId = user.employee_id || -1;
          const [qRes, tRes] = await Promise.all([
            client.from('quotations').select('id, inquiry_id').eq('created_by', empId).eq('employee_unread', true),
            client.from('inquiries').select('id').eq('assigned_to', empId).eq('employee_task_unread', true),
          ]);
          qRows = qRes.data || [];
          tRows = tRes.data || [];
        }
        const qInqIds = new Set(qRows.map((r) => Number(r.inquiry_id)));
        const tInqIds = new Set(tRows.map((r) => Number(r.id)));
        const extraInq = tRows.filter((r) => !qInqIds.has(Number(r.id))).length;
        return {
          inquiriesBadge: qRows.length + extraInq,
          quotationsBadge: qRows.length,
          unreadInquiryIds: new Set([...qInqIds, ...tInqIds]),
          unreadQuoteIds: new Set(qRows.map((r) => Number(r.id))),
        };
      } catch {
        return empty;
      }
    },

    async markInquiryNotificationsRead(user, inquiryId) {
      try {
        const client = await ensureClient();
        if (user.role === 'manager') {
          await Promise.all([
            client.from('quotations').update({ manager_unread: false }).eq('inquiry_id', inquiryId).eq('manager_unread', true),
            client.from('inquiries').update({ manager_inq_unread: false }).eq('id', inquiryId).eq('manager_inq_unread', true),
          ]);
        } else if (user.role === 'owner') {
          await Promise.all([
            client.from('quotations').update({ owner_unread: false }).eq('inquiry_id', inquiryId).eq('owner_unread', true),
            client.from('inquiries').update({ owner_inq_unread: false }).eq('id', inquiryId).eq('owner_inq_unread', true),
          ]);
        } else if (user.role === 'employee' && user.employee_id) {
          await Promise.all([
            client.from('quotations').update({ employee_unread: false }).eq('inquiry_id', inquiryId).eq('created_by', user.employee_id).eq('employee_unread', true),
            client.from('inquiries').update({ employee_task_unread: false }).eq('id', inquiryId).eq('assigned_to', user.employee_id).eq('employee_task_unread', true),
          ]);
        }
      } catch { /* best-effort */ }
    },

    // ---------- Owner-only Finance: Invoices & Expenses ----------
    async listInvoices({ status = '' } = {}) {
      const client = await ensureClient();
      let q = client.from('invoices').select('*').order('id', { ascending: false }).limit(300);
      if (status) q = q.eq('status', status);
      const { data, error } = await q;
      if (error) throw new Error('DB listInvoices failed: ' + error.message);
      return (data || []).map(normRow);
    },

    async createInvoice(rec) {
      const client = await ensureClient();
      const { data, error } = await client.from('invoices').insert(rec).select('*').single();
      if (error) throw new Error('DB createInvoice failed: ' + error.message);
      return normRow(data);
    },

    async updateInvoice(id, patch) {
      const client = await ensureClient();
      const { error } = await client.from('invoices').update(patch).eq('id', id);
      if (error) throw new Error('DB updateInvoice failed: ' + error.message);
    },

    async deleteInvoice(id) {
      const client = await ensureClient();
      await client.from('invoices').delete().eq('id', id);
    },

    async listExpenses({ category = '' } = {}) {
      const client = await ensureClient();
      let q = client.from('expenses').select('*').order('expense_date', { ascending: false }).order('id', { ascending: false }).limit(300);
      if (category) q = q.eq('category', category);
      const { data, error } = await q;
      if (error) throw new Error('DB listExpenses failed: ' + error.message);
      return (data || []).map(normRow);
    },

    async createExpense(rec) {
      const client = await ensureClient();
      const { data, error } = await client.from('expenses').insert(rec).select('*').single();
      if (error) throw new Error('DB createExpense failed: ' + error.message);
      return normRow(data);
    },

    async deleteExpense(id) {
      const client = await ensureClient();
      await client.from('expenses').delete().eq('id', id);
    },

    // ---------- Role-Specific Dashboards ----------
    async getRoleDashboard(user) {
      const client = await ensureClient();
      const todayStr = new Date().toISOString().slice(0, 10);

      if (user.role === 'employee') {
        const [inqRes, quoteRes] = await Promise.all([
          client.from('inquiries')
            .select('id, ref, type, created_at, name, company, country, product, status, priority, follow_up_date')
            .eq('assigned_to', user.employee_id || -1)
            .order('id', { ascending: false })
            .limit(200),
          client.from('quotations')
            .select('id, inquiry_id, supplier_name, status, unit_price, customer_price, currency, notes, approved_by, reviewed_by, created_at')
            .eq('created_by', user.employee_id || -1)
            .order('id', { ascending: false })
            .limit(100),
        ]);
        const tasks = (inqRes.data || []).map(normRow);
        const myQuotes = (quoteRes.data || []).map(normRow);
        const openTasks = tasks.filter((t) => !['won', 'closed', 'spam'].includes(t.status));
        const inProgress = tasks.filter((t) => t.status === 'in-progress').length;
        const overdue = openTasks.filter((t) => t.follow_up_date && t.follow_up_date < todayStr);
        const pendingQuotes = myQuotes.filter((q) => ['pending_review', 'revision_needed'].includes(q.status)).length;
        return {
          role: 'employee',
          kpis: { assigned: tasks.length, open: openTasks.length, inProgress, overdue: overdue.length, pendingQuotes, totalQuotes: myQuotes.length },
          tasks,
          myQuotes: myQuotes.slice(0, 10),
        };
      }

      if (user.role === 'manager') {
        const [inqRes, empRes, quoteRes] = await Promise.all([
          client.from('inquiries')
            .select('id, ref, type, created_at, name, company, country, product, status, priority, assigned_to, follow_up_date')
            .order('id', { ascending: false })
            .limit(1000),
          client.from('employees')
            .select('id, full_name, department, role, status, job_title, photo_stored')
            .eq('role', 'employee')
            .order('full_name', { ascending: true }),
          client.from('quotations')
            .select('id, inquiry_id, supplier_name, created_by_name, supplier_total, customer_price, currency, status, created_at')
            .order('id', { ascending: false })
            .limit(200),
        ]);
        const allInq = (inqRes.data || []).map(normRow);
        const emps = (empRes.data || []).map(normRow);
        const quotes = (quoteRes.data || []).map(normRow);
        const empMap = Object.fromEntries(emps.map((e) => [e.id, e]));

        const newEnquiries = allInq.filter((r) => r.status === 'new');
        const unassigned = allInq.filter((r) => !r.assigned_to && !['won', 'closed', 'spam'].includes(r.status));
        const assignedToTeam = allInq.filter((r) => r.assigned_to && !['won', 'closed', 'spam'].includes(r.status));
        const inProgress = allInq.filter((r) => r.status === 'in-progress');
        const pendingCustomer = allInq.filter((r) => r.status === 'quoted');
        const overdue = allInq.filter((r) => r.follow_up_date && r.follow_up_date < todayStr && !['won', 'closed', 'spam'].includes(r.status));
        const quotesAwaiting = quotes.filter((q) => q.status === 'pending_review');

        const wl = {};
        for (const r of assignedToTeam) wl[r.assigned_to] = (wl[r.assigned_to] || 0) + 1;
        const empWorkload = emps.filter((e) => e.status === 'active').map((e) => ({ label: e.full_name, value: wl[e.id] || 0 })).sort((a, b) => b.value - a.value);

        return {
          role: 'manager',
          kpis: {
            newEnquiries: newEnquiries.length,
            unassigned: unassigned.length,
            assignedToTeam: assignedToTeam.length,
            inProgress: inProgress.length,
            quotesAwaiting: quotesAwaiting.length,
            overdue: overdue.length,
            pendingCustomer: pendingCustomer.length,
          },
          empWorkload,
          unassignedList: unassigned.slice(0, 8),
          quotesAwaitingList: quotesAwaiting.slice(0, 8),
          overdueList: overdue.slice(0, 8),
          empMap,
        };
      }

      // OWNER DASHBOARD: Full Operations + Finance + Manager & Employee Performance
      const [base, quoteRes, invRes, expRes, allEmpRes] = await Promise.all([
        repo.getDashboardAnalytics(),
        client.from('quotations').select('id, inquiry_id, status, created_by, supplier_total, customer_price').limit(1000),
        client.from('invoices').select('id, amount, paid_amount, status').limit(1000),
        client.from('expenses').select('id, amount, category').limit(1000),
        client.from('employees').select('id, full_name, role, department, status, salary').order('full_name', { ascending: true }),
      ]);

      const quotes = quoteRes.data || [];
      const invoices = (invRes.data || []).filter((i) => i.status !== 'cancelled');
      const expenses = expRes.data || [];
      const allEmps = allEmpRes.data || [];

      const pendingQuotations = quotes.filter((q) => ['pending_review', 'manager_reviewed'].includes(q.status)).length;
      const totalRevenue = invoices.reduce((s, i) => s + num(i.paid_amount), 0);
      const totalBilled = invoices.reduce((s, i) => s + num(i.amount), 0);
      const outstandingPayments = Math.max(0, totalBilled - totalRevenue);
      const totalExpenses = expenses.reduce((s, e) => s + num(e.amount), 0);
      const estimatedProfit = totalRevenue - totalExpenses;

      // Expense breakdown by category
      const expByCat = {};
      for (const e of expenses) expByCat[e.category] = (expByCat[e.category] || 0) + num(e.amount);
      const expenseChart = Object.entries(expByCat).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([label, value]) => ({ label, value: Math.round(value) }));

      // Employee & Manager performance (completed/won + quotes submitted)
      const empQuotes = {};
      for (const q of quotes) if (q.created_by) empQuotes[q.created_by] = (empQuotes[q.created_by] || 0) + 1;

      const empPerf = allEmps.filter((e) => e.role === 'employee').map((e) => ({
        label: e.full_name,
        value: empQuotes[e.id] || 0,
      })).sort((a, b) => b.value - a.value).slice(0, 6);

      const mgrPerf = allEmps.filter((e) => e.role === 'manager').map((m) => ({
        label: `${m.full_name} (${m.department})`,
        value: allEmps.filter((e) => e.manager_id === m.id).reduce((s, e) => s + (empQuotes[e.id] || 0), 0) + (empQuotes[m.id] || 0),
      })).sort((a, b) => b.value - a.value).slice(0, 6);

      return {
        role: 'owner',
        ...base,
        finance: {
          activeProjects: base.kpis.openCount,
          pendingQuotations,
          completedProjects: base.kpis.wonCount + (base.byStatus.closed || 0),
          totalRevenue,
          outstandingPayments,
          totalExpenses,
          estimatedProfit,
          financeChart: [
            { label: 'Revenue Collected', value: Math.round(totalRevenue) },
            { label: 'Outstanding Due', value: Math.round(outstandingPayments) },
            { label: 'Company Expenses', value: Math.round(totalExpenses) },
            { label: 'Estimated Profit', value: Math.max(0, Math.round(estimatedProfit)) },
          ],
          expenseChart,
          empPerf,
          mgrPerf,
        },
      };
    },
  });
};
