(function () {
  'use strict';

  // ---- Mobile navigation ----
  var toggle = document.querySelector('.nav-toggle');
  var nav = document.getElementById('primary-nav');
  if (toggle && nav) {
    toggle.addEventListener('click', function () {
      var open = nav.classList.toggle('open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && nav.classList.contains('open')) { nav.classList.remove('open'); toggle.setAttribute('aria-expanded', 'false'); toggle.focus(); }
    });
  }
  var sub = document.querySelector('.sub-toggle');
  if (sub) {
    sub.addEventListener('click', function () {
      var li = sub.closest('.has-sub');
      var open = li.classList.toggle('open');
      sub.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }

  // ---- Cookie consent (analytics only loads after explicit consent) ----
  var banner = document.getElementById('cookie-banner');
  var gaMeta = document.querySelector('meta[name="ga-id"]');
  function loadAnalytics() {
    if (!gaMeta) return;
    var id = gaMeta.getAttribute('content');
    if (!/^G-[A-Z0-9]+$/.test(id) || window.__gaLoaded) return;
    window.__gaLoaded = true;
    var s = document.createElement('script');
    s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(id);
    document.head.appendChild(s);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
    window.gtag('config', id, { anonymize_ip: true });
  }
  function getConsent() { try { return localStorage.getItem('ng_consent'); } catch (e) { return null; } }
  function setConsent(v) { try { localStorage.setItem('ng_consent', v); } catch (e) { /* ignore */ } }
  var stored = getConsent();
  if (stored === 'accept') loadAnalytics();
  if (banner && !stored) banner.hidden = false;
  if (banner) {
    banner.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-consent]');
      if (!btn) return;
      var v = btn.getAttribute('data-consent');
      setConsent(v); banner.hidden = true;
      if (v === 'accept') loadAnalytics();
    });
  }

  // ---- Live category background swap on quote / enquiry forms ----
  document.querySelectorAll('[data-quote-backdrop]').forEach(function (sec) {
    var sel = sec.querySelector('select[name="product"]');
    if (!sel) return;
    sel.addEventListener('change', function () {
      var opt = sel.options[sel.selectedIndex];
      var slug = opt && opt.getAttribute('data-cat-slug');
      var nextCls = slug ? 'qbg-' + slug : 'qbg-default';
      Array.from(sec.classList).forEach(function (c) {
        if (c.indexOf('qbg-') === 0) sec.classList.remove(c);
      });
      sec.classList.add(nextCls);
    });
  });

  // ---- Forms: client-side convenience validation (server always re-validates) ----
  var MAX = 5 * 1024 * 1024;
  document.querySelectorAll('form[data-form]').forEach(function (form) {
    var file = form.querySelector('input[type=file]');
    if (file) {
      file.addEventListener('change', function () {
        var f = file.files && file.files[0];
        var hint = form.querySelector('#f-attachment-hint');
        if (f && f.size > MAX) { file.value = ''; alert('The file is larger than 5 MB. Please choose a smaller file.'); }
        else if (hint && f) { hint.textContent = 'Selected: ' + f.name; }
      });
    }
    form.addEventListener('submit', function (e) {
      var firstBad = null;
      form.querySelectorAll('[required]').forEach(function (el) {
        var bad = el.type === 'checkbox' ? !el.checked : !el.value.trim();
        if (!bad && el.type === 'email') bad = !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(el.value);
        el.setAttribute('aria-invalid', bad ? 'true' : 'false');
        var wrap = el.closest('.field');
        if (wrap) wrap.classList.toggle('has-error', bad);
        if (bad && !firstBad) firstBad = el;
      });
      if (firstBad) { e.preventDefault(); firstBad.focus(); return; }
      var btn = form.querySelector('button[type=submit]');
      if (btn) { btn.disabled = true; btn.textContent = 'Sending...'; }
    });
  });
})();
