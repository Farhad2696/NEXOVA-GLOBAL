'use strict';
const { h, raw, icon } = require('./views/html');
const charts = require('./views/charts');
const { ROLE_LABELS } = require('./admin-auth');

const STATUSES = ['new', 'in-progress', 'quoted', 'won', 'closed', 'spam'];
const STATUS_LABELS = {
  new: '1. Received (New)',
  'in-progress': '2. Sourcing & Reviewing',
  quoted: '3. Quoted (Quotation Ready)',
  won: '4. Confirmed / Active Order',
  closed: '5. Completed / Closed',
  spam: 'Spam',
};
const QUOTE_STATUS_LABELS = {
  draft: 'Draft', pending_review: 'Awaiting Review', manager_reviewed: 'Manager Reviewed',
  approved: 'Approved', rejected: 'Rejected', revision_needed: 'Needs Revision',
};
const EXPENSE_CATEGORIES = ['Salaries', 'Office & Rent', 'Travel & Factory Visits', 'Shipping & Samples', 'Marketing', 'Software & IT', 'Inspection & Compliance', 'Other'];
const INVOICE_STATUSES = ['unpaid', 'partial', 'paid', 'overdue', 'cancelled'];

const fmtMoney = (v, cur = 'USD') => `${cur} ${Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function navForRole(role) {
  if (role === 'owner') {
    return [
      { id: 'dashboard', href: '/admin', label: 'Owner Dashboard', ic: 'activity' },
      { id: 'inquiries', href: '/admin/inquiries', label: 'Enquiries & Projects', ic: 'mail' },
      { id: 'quotations', href: '/admin/quotations', label: 'Quotations', ic: 'file' },
      { id: 'finance', href: '/admin/finance', label: 'Revenue & Expenses', ic: 'briefcase' },
      { id: 'employees', href: '/admin/employees', label: 'Team & Users', ic: 'users' },
      { id: 'reports', href: '/admin/reports', label: 'Reports', ic: 'layers' },
      { id: 'activity', href: '/admin/activity', label: 'Activity Log', ic: 'clipboard' },
      { id: 'settings', href: '/admin/settings', label: 'System Settings', ic: 'cog' },
    ];
  }
  if (role === 'manager') {
    return [
      { id: 'dashboard', href: '/admin', label: 'Manager Dashboard', ic: 'activity' },
      { id: 'inquiries', href: '/admin/inquiries', label: 'Enquiries & Tasks', ic: 'mail' },
      { id: 'quotations', href: '/admin/quotations', label: 'Review Quotations', ic: 'file' },
      { id: 'employees', href: '/admin/employees', label: 'Team Workload', ic: 'users' },
    ];
  }
  return [
    { id: 'dashboard', href: '/admin', label: 'My Dashboard', ic: 'activity' },
    { id: 'inquiries', href: '/admin/inquiries', label: 'My Assigned Tasks', ic: 'mail' },
    { id: 'quotations', href: '/admin/quotations', label: 'My Quotations', ic: 'file' },
  ];
}

const themeToggleBtn = () => raw(`<button type="button" class="theme-toggle" data-theme-toggle aria-label="Switch to day mode" title="Day / Night mode"><svg class="ic-sun" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"></path></svg><svg class="ic-moon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg></button>`);

function page(title, content, session, activeNav = '') {
  if (!session) {
    return h`<!DOCTYPE html><html lang="en" data-theme="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>${title} | NEXOVA GLOBAL</title><link rel="icon" href="/img/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/css/admin.css?v=16"><script src="/js/admin.js?v=7" defer></script></head>
<body class="auth-body"><header class="adm-topbar"><strong>NEXOVA GLOBAL | Internal Portal</strong>${themeToggleBtn()}</header>
<main class="adm-shell">${content}</main></body></html>`.s;
  }

  const navItems = navForRole(session.role);
  const roleLabel = ROLE_LABELS[session.role] || session.role;
  const inqBadge = session.notifs && session.notifs.inquiriesBadge ? session.notifs.inquiriesBadge : 0;
  const quoteBadge = session.notifs && session.notifs.quotationsBadge ? session.notifs.quotationsBadge : 0;
  const badgeFor = (id) => (id === 'inquiries' ? inqBadge : id === 'quotations' ? quoteBadge : 0);

  return h`<!DOCTYPE html><html lang="en" data-theme="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>${title} | NEXOVA Portal</title><link rel="icon" href="/img/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/css/admin.css?v=16"><script src="/js/admin.js?v=7" defer></script></head>
<body class="crm-body">
<div class="crm-layout">
  <aside class="crm-sidebar" id="crm-sidebar">
    <div class="crm-brand">
      <span class="crm-logo">N</span>
      <div><strong>NEXOVA GLOBAL</strong><small>${roleLabel} Portal</small></div>
    </div>
    <div class="crm-user-box">
      <strong>${session.full_name || session.username}</strong>
      <span class="badge role-${session.role}">${roleLabel}</span>
    </div>
    <nav class="crm-nav" aria-label="Portal navigation">
      ${navItems.map((n) => {
        const b = badgeFor(n.id);
        return h`<a href="${n.href}" data-nav-id="${n.id}" class="${activeNav === n.id ? 'active' : ''}">${icon(n.ic)}<span class="nav-lbl">${n.label}</span>${b > 0 ? h`<span class="nav-notif" aria-label="${b} new notifications">${b}</span>` : ''}</a>`;
      })}
    </nav>
    <div class="crm-side-foot">
      ${session.role === 'owner' ? h`<a href="/admin/export.csv">${icon('file')}<span>Export Enquiries CSV</span></a>` : ''}
      ${session.role === 'owner' ? h`<a href="/admin/employees/export.csv">${icon('users')}<span>Export Team CSV</span></a>` : ''}
      <a href="/" target="_blank" rel="noopener">${icon('globe')}<span>View Public Site</span></a>
      <form method="post" action="/admin/logout" class="logout-form"><input type="hidden" name="_csrf" value="${session.csrf}"><button type="submit">${icon('lock')}<span>Log out (${session.username})</span></button></form>
    </div>
  </aside>
  <div class="crm-main-wrap">
    <header class="crm-header">
      <button type="button" class="crm-menu-btn" id="crm-menu-btn" aria-label="Toggle menu" aria-expanded="false">${icon('menu')}</button>
      <div class="crm-header-title"><h1>${title}</h1></div>
      <div class="crm-header-actions">
        ${themeToggleBtn()}
        ${session.role === 'owner' ? h`<a class="btn btn-sm btn-accent" href="/admin/employees/new">+ Add Staff</a>` : ''}
        ${session.role === 'owner' || session.role === 'manager' ? h`<a class="btn btn-sm btn-primary" href="/admin/inquiries/new">+ New Customer Record</a>` : ''}
      </div>
    </header>
    <main class="crm-content">${content}</main>
  </div>
</div>
</body></html>`.s;
}

// ---------- OWNER DASHBOARD ----------
function renderOwnerDashboard(data, cur = 'USD') {
  const { kpis, finance } = data;
  const donutSegments = STATUSES.map((s) => ({ key: s, label: STATUS_LABELS[s], value: data.byStatus[s] || 0 }));
  return h`
<section class="kpi-grid">
  <a class="kpi-card" href="/admin/inquiries"><div class="kpi-top"><span>Total Enquiries</span>${icon('mail')}</div><strong>${kpis.total}</strong><small>${kpis.last7} in 7d &middot; ${kpis.last30} in 30d</small></a>
  <a class="kpi-card kpi-teal" href="/admin/inquiries?status=in-progress"><div class="kpi-top"><span>Active Sourcing Projects</span>${icon('layers')}</div><strong>${finance.activeProjects}</strong><small>${kpis.newCount} new &middot; ${kpis.unassigned} unassigned</small></a>
  <a class="kpi-card kpi-amber" href="/admin/quotations?status=pending_review"><div class="kpi-top"><span>Pending Quotations</span>${icon('file')}</div><strong>${finance.pendingQuotations}</strong><small>Awaiting review / approval</small></a>
  <a class="kpi-card kpi-green" href="/admin/inquiries?status=won"><div class="kpi-top"><span>Completed Projects</span>${icon('check')}</div><strong>${finance.completedProjects}</strong><small>${kpis.winRate}% win rate</small></a>
</section>

<section class="kpi-grid">
  <a class="kpi-card kpi-green" href="/admin/finance"><div class="kpi-top"><span>Total Revenue</span>${icon('briefcase')}</div><strong class="kpi-money">${fmtMoney(finance.totalRevenue, cur)}</strong><small>Collected payments</small></a>
  <a class="kpi-card kpi-amber" href="/admin/finance"><div class="kpi-top"><span>Outstanding Payments</span>${icon('clock')}</div><strong class="kpi-money">${fmtMoney(finance.outstandingPayments, cur)}</strong><small>Unpaid / partial invoices</small></a>
  <a class="kpi-card kpi-red" href="/admin/finance#expenses"><div class="kpi-top"><span>Company Expenses</span>${icon('cart')}</div><strong class="kpi-money">${fmtMoney(finance.totalExpenses, cur)}</strong><small>Recorded operating costs</small></a>
  <a class="kpi-card kpi-teal" href="/admin/reports"><div class="kpi-top"><span>Estimated Profit</span>${icon('activity')}</div><strong class="kpi-money">${fmtMoney(finance.estimatedProfit, cur)}</strong><small>Revenue minus expenses</small></a>
</section>

<section class="dash-grid dash-2-1">
  <div class="panel"><div class="panel-head"><h2>Enquiry Volume (Last 30 Days)</h2><span class="pill">${kpis.last30} in 30d</span></div>${charts.areaChart(data.trend30)}</div>
  <div class="panel"><div class="panel-head"><h2>Pipeline Breakdown</h2><a href="/admin/inquiries">Open CRM &rarr;</a></div>${charts.donutChart(donutSegments, kpis.total)}</div>
</section>

<section class="dash-grid dash-2">
  <div class="panel"><div class="panel-head"><h2>Financial Overview (${cur})</h2><a href="/admin/finance">Manage Finance &rarr;</a></div>${charts.hbarChart(finance.financeChart, '#10b981')}</div>
  <div class="panel"><div class="panel-head"><h2>Expenses by Category (${cur})</h2><a href="/admin/finance#expenses">Add Expense &rarr;</a></div>${charts.hbarChart(finance.expenseChart, '#ef4444')}</div>
</section>

<section class="dash-grid dash-2">
  <div class="panel"><div class="panel-head"><h2>Manager Performance (Team Quotations)</h2><a href="/admin/employees">Manage Team &rarr;</a></div>${finance.mgrPerf.length ? charts.hbarChart(finance.mgrPerf, '#0B1F3A') : h`<p class="empty-chart">No managers added yet. <a href="/admin/employees/new">Add a Manager</a>.</p>`}</div>
  <div class="panel"><div class="panel-head"><h2>Employee Performance (Quotations Submitted)</h2><a href="/admin/employees">Manage Team &rarr;</a></div>${finance.empPerf.length ? charts.hbarChart(finance.empPerf, '#14B8C4') : h`<p class="empty-chart">No team members added yet. <a href="/admin/employees/new">Add a Team Member</a>.</p>`}</div>
</section>

<section class="dash-grid dash-2-1">
  <div class="panel"><div class="panel-head"><h2>Latest Enquiries</h2><a href="/admin/inquiries">View all &rarr;</a></div>
    <div class="tablewrap"><table><thead><tr><th>Ref</th><th>Buyer</th><th>Product</th><th>Assigned</th><th>Priority</th><th>Status</th></tr></thead><tbody>
      ${data.recentInquiries.length ? data.recentInquiries.map((r) => h`<tr>
        <td><a href="/admin/inquiries/${r.id}"><strong>${r.ref}</strong></a></td>
        <td>${r.name}<br><small>${r.company || r.country || ''}</small></td>
        <td>${r.product || r.type}</td>
        <td>${r.assigned_to && data.empMap[r.assigned_to] ? data.empMap[r.assigned_to].full_name : h`<span class="muted">Unassigned</span>`}</td>
        <td><span class="badge p-${r.priority || 'normal'}">${r.priority || 'normal'}</span></td>
        <td><span class="badge s-${r.status}">${r.status}</span></td>
      </tr>`) : h`<tr><td colspan="6">No enquiries yet.</td></tr>`}
    </tbody></table></div>
  </div>
  <div class="panel"><div class="panel-head"><h2>Recent Activity</h2><a href="/admin/activity">Full log &rarr;</a></div>
    ${data.recentActivity.length ? h`<ul class="activity-list">${data.recentActivity.map((a) => h`<li><div class="act-dot"></div><div><strong>${a.actor}</strong> ${a.action} <span class="muted">${a.entity}${a.entity_id ? ' #' + a.entity_id : ''}</span>${a.detail ? h`<p>${a.detail}</p>` : ''}<small>${a.created_at} UTC</small></div></li>`)}</ul>` : h`<p class="empty-chart">No activity yet.</p>`}
  </div>
</section>`;
}

// ---------- MANAGER DASHBOARD ----------
function renderManagerDashboard(data) {
  const { kpis } = data;
  return h`
<section class="kpi-grid">
  <a class="kpi-card kpi-amber" href="/admin/inquiries?status=new"><div class="kpi-top"><span>New Enquiries Received</span>${icon('mail')}</div><strong>${kpis.newEnquiries}</strong><small>Ready for triage</small></a>
  <a class="kpi-card kpi-red" href="/admin/inquiries?assigned=unassigned"><div class="kpi-top"><span>Unassigned Enquiries</span>${icon('users')}</div><strong>${kpis.unassigned}</strong><small>Need team assignment</small></a>
  <a class="kpi-card kpi-teal" href="/admin/inquiries?status=in-progress"><div class="kpi-top"><span>Tasks In Progress</span>${icon('activity')}</div><strong>${kpis.inProgress}</strong><small>${kpis.assignedToTeam} total assigned to team</small></a>
  <a class="kpi-card" href="/admin/quotations?status=pending_review"><div class="kpi-top"><span>Quotations Awaiting Review</span>${icon('file')}</div><strong>${kpis.quotesAwaiting}</strong><small>${kpis.overdue} overdue &middot; ${kpis.pendingCustomer} pending customer</small></a>
</section>

<section class="dash-grid dash-2">
  <div class="panel"><div class="panel-head"><h2>Employee Workload (Open Tasks)</h2><a href="/admin/employees">View team &rarr;</a></div>
    ${data.empWorkload.length ? charts.hbarChart(data.empWorkload, '#14B8C4') : h`<p class="empty-chart">No active team members yet.</p>`}
  </div>
  <div class="panel"><div class="panel-head"><h2>Quotations Awaiting Review</h2><a href="/admin/quotations">Open queue &rarr;</a></div>
    ${data.quotesAwaitingList.length
    ? h`<ul class="mini-list">${data.quotesAwaitingList.map((q) => h`<li><div><a href="/admin/inquiries/${q.inquiry_id}"><strong>${q.supplier_name}</strong></a><br><small>By ${q.created_by_name} &middot; ${q.currency} ${q.supplier_total || '—'}</small></div><span class="badge s-new">Review</span></li>`)}</ul>`
    : h`<p class="empty-chart">No quotations awaiting review right now.</p>`}
  </div>
</section>

<section class="dash-grid dash-2">
  <div class="panel"><div class="panel-head"><h2>Unassigned Enquiries</h2><a href="/admin/inquiries?assigned=unassigned">Assign now &rarr;</a></div>
    ${data.unassignedList.length
    ? h`<ul class="mini-list">${data.unassignedList.map((r) => h`<li><div><a href="/admin/inquiries/${r.id}"><strong>${r.ref}</strong> &mdash; ${r.name}</a><br><small>${r.product || r.type} &middot; ${r.country || ''}</small></div><span class="badge p-${r.priority || 'normal'}">${r.priority || 'normal'}</span></li>`)}</ul>`
    : h`<p class="empty-chart">All open enquiries are assigned!</p>`}
  </div>
  <div class="panel"><div class="panel-head"><h2>Overdue Tasks</h2><span class="pill">${data.overdueList.length} overdue</span></div>
    ${data.overdueList.length
    ? h`<ul class="mini-list">${data.overdueList.map((r) => h`<li><div><a href="/admin/inquiries/${r.id}"><strong>${r.ref}</strong> &mdash; ${r.name}</a><br><small>${r.assigned_to && data.empMap[r.assigned_to] ? data.empMap[r.assigned_to].full_name : 'Unassigned'}</small></div><span class="badge p-urgent">${r.follow_up_date}</span></li>`)}</ul>`
    : h`<p class="empty-chart">No overdue tasks.</p>`}
  </div>
</section>`;
}

// ---------- TEAM MEMBER (EMPLOYEE) DASHBOARD ----------
function renderEmployeeDashboard(data) {
  const { kpis } = data;
  return h`
<section class="kpi-grid">
  <a class="kpi-card" href="/admin/inquiries"><div class="kpi-top"><span>My Assigned Tasks</span>${icon('mail')}</div><strong>${kpis.assigned}</strong><small>${kpis.open} currently open</small></a>
  <a class="kpi-card kpi-teal" href="/admin/inquiries?status=in-progress"><div class="kpi-top"><span>In Progress</span>${icon('activity')}</div><strong>${kpis.inProgress}</strong><small>Active sourcing work</small></a>
  <a class="kpi-card kpi-amber" href="/admin/quotations"><div class="kpi-top"><span>My Quotations</span>${icon('file')}</div><strong>${kpis.totalQuotes}</strong><small>${kpis.pendingQuotes} pending review / revision</small></a>
  <a class="kpi-card kpi-red" href="/admin/inquiries"><div class="kpi-top"><span>Overdue Tasks</span>${icon('clock')}</div><strong>${kpis.overdue}</strong><small>Past follow-up date</small></a>
</section>

<section class="dash-grid dash-2-1">
  <div class="panel"><div class="panel-head"><h2>My Assigned Tasks</h2><a href="/admin/inquiries">View all &rarr;</a></div>
    <div class="tablewrap"><table><thead><tr><th>Ref</th><th>Buyer / Country</th><th>Product</th><th>Priority</th><th>Follow-up</th><th>Status</th></tr></thead><tbody>
      ${data.tasks.length ? data.tasks.map((r) => h`<tr>
        <td><a href="/admin/inquiries/${r.id}"><strong>${r.ref}</strong></a></td>
        <td>${r.name}<br><small>${r.country || r.company || ''}</small></td>
        <td>${r.product || r.type}</td>
        <td><span class="badge p-${r.priority || 'normal'}">${r.priority || 'normal'}</span></td>
        <td><small>${r.follow_up_date || '—'}</small></td>
        <td><span class="badge s-${r.status}">${r.status}</span></td>
      </tr>`) : h`<tr><td colspan="6">No tasks assigned to you yet.</td></tr>`}
    </tbody></table></div>
  </div>
  <div class="panel"><div class="panel-head"><h2>My Recent Supplier Quotations</h2><a href="/admin/quotations">All &rarr;</a></div>
    ${data.myQuotes.length
    ? h`<ul class="mini-list">${data.myQuotes.map((q) => h`<li class="quote-mini-item">
        <div>
          <a href="/admin/inquiries/${q.inquiry_id}"><strong>${q.supplier_name}</strong></a>
          <br><small>${q.currency} ${q.unit_price || '—'}/unit${q.status === 'approved' && q.customer_price ? h` &middot; <strong>Approved Customer Price: ${q.currency} ${q.customer_price}</strong>` : ''}</small>
          ${q.notes ? h`<div class="review-msg msg-${q.status}"><strong>${q.approved_by || q.reviewed_by || 'Reviewer'}:</strong> ${q.notes}</div>` : ''}
        </div>
        <span class="badge q-${q.status}">${QUOTE_STATUS_LABELS[q.status] || q.status}</span>
      </li>`)}</ul>`
    : h`<p class="empty-chart">Open any assigned task to submit supplier details and quotations.</p>`}
  </div>
</section>`;
}

// ---------- OWNER FINANCE PAGE ----------
function renderFinancePage({ invoices, expenses, inquiries, csrf, currency = 'USD' }) {
  const validInv = invoices.filter((i) => i.status !== 'cancelled');
  const totalRev = validInv.reduce((s, i) => s + Number(i.paid_amount || 0), 0);
  const totalBilled = validInv.reduce((s, i) => s + Number(i.amount || 0), 0);
  const outstanding = Math.max(0, totalBilled - totalRev);
  const totalExp = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
  const profit = totalRev - totalExp;

  return h`
<section class="kpi-grid">
  <div class="kpi-card kpi-green"><div class="kpi-top"><span>Total Revenue Collected</span></div><strong class="kpi-money">${fmtMoney(totalRev, currency)}</strong><small>Across ${validInv.length} invoices</small></div>
  <div class="kpi-card kpi-amber"><div class="kpi-top"><span>Outstanding Payments</span></div><strong class="kpi-money">${fmtMoney(outstanding, currency)}</strong><small>Total billed: ${fmtMoney(totalBilled, currency)}</small></div>
  <div class="kpi-card kpi-red"><div class="kpi-top"><span>Company Expenses</span></div><strong class="kpi-money">${fmtMoney(totalExp, currency)}</strong><small>${expenses.length} recorded entries</small></div>
  <div class="kpi-card kpi-teal"><div class="kpi-top"><span>Estimated Net Profit</span></div><strong class="kpi-money">${fmtMoney(profit, currency)}</strong><small>Revenue minus expenses</small></div>
</section>

<section class="dash-grid dash-2-1">
  <div class="panel">
    <div class="panel-head"><h2>Invoices &amp; Customer Payments</h2></div>
    <div class="tablewrap"><table><thead><tr><th>Invoice #</th><th>Customer</th><th>Amount</th><th>Paid</th><th>Due</th><th>Status</th><th>Action</th></tr></thead><tbody>
      ${invoices.length ? invoices.map((inv) => h`<tr>
        <td><strong>${inv.invoice_no}</strong>${inv.inquiry_id ? h`<br><a href="/admin/inquiries/${inv.inquiry_id}"><small>Project #${inv.inquiry_id}</small></a>` : ''}</td>
        <td>${inv.customer_name}</td>
        <td>${fmtMoney(inv.amount, inv.currency)}</td>
        <td>${fmtMoney(inv.paid_amount, inv.currency)}</td>
        <td><small>${inv.due_date || '—'}</small></td>
        <td><span class="badge inv-${inv.status}">${inv.status}</span></td>
        <td>
          <form method="post" action="/admin/finance/invoices/${inv.id}/status" class="inline-form">
            <input type="hidden" name="_csrf" value="${csrf}">
            <select name="status">${INVOICE_STATUSES.map((s) => h`<option value="${s}"${s === inv.status ? raw(' selected') : ''}>${s}</option>`)}</select>
            <input type="number" step="0.01" min="0" name="paid_amount" value="${inv.paid_amount}" class="input-sm" aria-label="Paid amount">
            <button class="btn btn-sm btn-primary" type="submit">Update</button>
          </form>
        </td>
      </tr>`) : h`<tr><td colspan="7">No invoices created yet.</td></tr>`}
    </tbody></table></div>
  </div>
  <form method="post" action="/admin/finance/invoices" class="panel stack-form">
    <input type="hidden" name="_csrf" value="${csrf}">
    <h2>+ Create Invoice</h2>
    <label>Customer Name *<input name="customer_name" required maxlength="160"></label>
    <label>Linked Enquiry / Project (optional)<select name="inquiry_id"><option value="">— None —</option>${inquiries.map((r) => h`<option value="${r.id}">${r.ref} — ${r.name}</option>`)}</select></label>
    <label>Invoice Amount (${currency}) *<input type="number" step="0.01" min="0" name="amount" required></label>
    <label>Paid Amount (${currency})<input type="number" step="0.01" min="0" name="paid_amount" value="0"></label>
    <label>Status<select name="status">${INVOICE_STATUSES.map((s) => h`<option value="${s}">${s}</option>`)}</select></label>
    <label>Due Date<input type="date" name="due_date"></label>
    <label>Notes<textarea name="notes" rows="2" maxlength="2000"></textarea></label>
    <button class="btn btn-primary" type="submit">Save Invoice</button>
  </form>
</section>

<section class="dash-grid dash-2-1" id="expenses">
  <div class="panel">
    <div class="panel-head"><h2>Company Expenses</h2></div>
    <div class="tablewrap"><table><thead><tr><th>Date</th><th>Category</th><th>Description</th><th>Amount</th><th>Recorded By</th><th></th></tr></thead><tbody>
      ${expenses.length ? expenses.map((ex) => h`<tr>
        <td><small>${ex.expense_date}</small></td>
        <td><span class="badge">${ex.category}</span></td>
        <td>${ex.description}</td>
        <td><strong>${fmtMoney(ex.amount, ex.currency)}</strong></td>
        <td><small>${ex.recorded_by}</small></td>
        <td><form method="post" action="/admin/finance/expenses/${ex.id}/delete"><input type="hidden" name="_csrf" value="${csrf}"><button class="btn btn-sm btn-danger" type="submit" data-confirm="Delete this expense record?">Delete</button></form></td>
      </tr>`) : h`<tr><td colspan="6">No company expenses recorded yet.</td></tr>`}
    </tbody></table></div>
  </div>
  <form method="post" action="/admin/finance/expenses" class="panel stack-form">
    <input type="hidden" name="_csrf" value="${csrf}">
    <h2>+ Record Expense</h2>
    <label>Date<input type="date" name="expense_date" value="${new Date().toISOString().slice(0, 10)}"></label>
    <label>Category<select name="category">${EXPENSE_CATEGORIES.map((c) => h`<option value="${c}">${c}</option>`)}</select></label>
    <label>Description *<input name="description" required maxlength="300" placeholder="e.g. Guangzhou office rent, QC inspection fee"></label>
    <label>Amount (${currency}) *<input type="number" step="0.01" min="0" name="amount" required></label>
    <button class="btn btn-primary" type="submit">Add Expense</button>
  </form>
</section>`;
}

module.exports = {
  STATUSES,
  STATUS_LABELS,
  QUOTE_STATUS_LABELS,
  EXPENSE_CATEGORIES,
  INVOICE_STATUSES,
  fmtMoney,
  page,
  renderOwnerDashboard,
  renderManagerDashboard,
  renderEmployeeDashboard,
  renderFinancePage,
};
