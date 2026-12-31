(function () {
  'use strict';
  function syncThemeLabel(mode) {
    var btn = document.querySelector('[data-theme-toggle]');
    if (!btn) return;
    var isDark = mode !== 'light';
    btn.setAttribute('aria-label', isDark ? 'Switch to day mode' : 'Switch to night mode');
    btn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
    btn.setAttribute('title', isDark ? 'Switch to day mode' : 'Switch to night mode');
  }
  syncThemeLabel(document.documentElement.getAttribute('data-theme') || 'dark');

  document.addEventListener('click', function (e) {
    var themeBtn = e.target.closest('[data-theme-toggle]');
    if (themeBtn) {
      var next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', next);
      document.cookie = 'ng_theme=' + next + '; Path=/; Max-Age=31536000; SameSite=Lax';
      syncThemeLabel(next);
      return;
    }
    var confirmEl = e.target.closest('[data-confirm]');
    if (confirmEl && !window.confirm(confirmEl.getAttribute('data-confirm'))) {
      e.preventDefault();
      return;
    }
    var toggleBtn = e.target.closest('[data-toggle-pw]');
    if (toggleBtn) {
      var input = document.getElementById(toggleBtn.getAttribute('data-toggle-pw'));
      if (input) {
        var showing = input.type === 'text';
        input.type = showing ? 'password' : 'text';
        toggleBtn.textContent = showing ? 'Show' : 'Hide';
      }
      return;
    }
    var copyBtn = e.target.closest('[data-copy]');
    if (copyBtn) {
      var val = copyBtn.getAttribute('data-copy') || '';
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(val).then(function () {
          var prev = copyBtn.textContent;
          copyBtn.textContent = 'Copied!';
          setTimeout(function () { copyBtn.textContent = prev; }, 1400);
        });
      }
      return;
    }
    var menuBtn = e.target.closest('#crm-menu-btn');
    var sidebar = document.getElementById('crm-sidebar');
    if (menuBtn && sidebar) {
      var open = sidebar.classList.toggle('open');
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      return;
    }
    if (sidebar && sidebar.classList.contains('open') && !e.target.closest('#crm-sidebar')) {
      sidebar.classList.remove('open');
      var btn = document.getElementById('crm-menu-btn');
      if (btn) btn.setAttribute('aria-expanded', 'false');
    }
  });

  function setNavBadge(navId, count) {
    var link = document.querySelector('[data-nav-id="' + navId + '"]');
    if (!link) return;
    var badge = link.querySelector('.nav-notif');
    if (count > 0) {
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'nav-notif';
        link.appendChild(badge);
      }
      badge.textContent = String(count);
      badge.setAttribute('aria-label', count + ' new notifications');
    } else if (badge) {
      badge.remove();
    }
  }

  function syncSidebarBadges() {
    if (!document.getElementById('crm-sidebar') || document.hidden) return;
    fetch('/admin/api/notifications', {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        if (!data) return;
        setNavBadge('inquiries', Number(data.inquiriesBadge) || 0);
        setNavBadge('quotations', Number(data.quotationsBadge) || 0);
      })
      .catch(function () {});
  }

  if (document.getElementById('crm-sidebar')) {
    window.addEventListener('focus', syncSidebarBadges);
    document.addEventListener('visibilitychange', syncSidebarBadges);
    setInterval(syncSidebarBadges, 12000);
  }

  // Show Lottie animation overlay while signing in on /admin/login
  var loginForm = document.querySelector('form[data-login-form]');
  var loginLoader = document.getElementById('login-loader');
  if (loginForm && loginLoader) {
    loginForm.addEventListener('submit', function () {
      var u = loginForm.querySelector('input[name="username"]');
      var p = loginForm.querySelector('input[name="password"]');
      if (!u || !p || !u.value.trim() || !p.value) return;
      loginLoader.classList.add('open');
      loginLoader.setAttribute('aria-hidden', 'false');
      var btn = loginForm.querySelector('button[type="submit"]');
      if (btn) { btn.disabled = true; btn.textContent = 'Signing in...'; }
    });
    window.addEventListener('pageshow', function () {
      loginLoader.classList.remove('open');
      loginLoader.setAttribute('aria-hidden', 'true');
      var btn = loginForm.querySelector('button[type="submit"]');
      if (btn) { btn.disabled = false; btn.textContent = 'Login to Portal'; }
    });
  }
})();
