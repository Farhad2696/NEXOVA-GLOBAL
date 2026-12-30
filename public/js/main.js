(function () {
  'use strict';

  // ---- Site-wide Day / Night theme toggle (default: dark / night) ----
  var themeBtn = document.querySelector('[data-theme-toggle]');
  var htmlRoot = document.documentElement;
  function syncThemeLabel(mode) {
    if (!themeBtn) return;
    var isDark = mode !== 'light';
    themeBtn.setAttribute('aria-label', isDark ? 'Switch to day mode' : 'Switch to night mode');
    themeBtn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
    themeBtn.setAttribute('title', isDark ? 'Switch to day mode' : 'Switch to night mode');
  }
  syncThemeLabel(htmlRoot.getAttribute('data-theme') || 'dark');
  if (themeBtn) {
    themeBtn.addEventListener('click', function () {
      var next = htmlRoot.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
      htmlRoot.setAttribute('data-theme', next);
      document.cookie = 'ng_theme=' + next + '; Path=/; Max-Age=31536000; SameSite=Lax';
      syncThemeLabel(next);
    });
  }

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

  // ---- Landing page: word-by-word scroll reveal tagline ----
  var tagEl = document.querySelector('[data-reveal-tagline]');
  if (tagEl) {
    var words = tagEl.textContent.trim().split(/\s+/);
    tagEl.textContent = '';
    var spans = words.map(function (w) {
      var s = document.createElement('span');
      s.className = 'reveal-word';
      s.textContent = w;
      tagEl.appendChild(s);
      return s;
    });
    function updateReveal() {
      var rect = tagEl.getBoundingClientRect();
      var vh = window.innerHeight || 800;
      var start = vh * 0.88;
      var end = vh * 0.25;
      var progress = Math.max(0, Math.min(1, (start - rect.top) / (start - end)));
      var litCount = Math.round(progress * spans.length);
      for (var i = 0; i < spans.length; i++) spans[i].classList.toggle('lit', i < litCount);
    }
    window.addEventListener('scroll', updateReveal, { passive: true });
    window.addEventListener('resize', updateReveal);
    updateReveal();
  }

  // ---- Landing page: interactive 5-milestone switcher ----
  var msWrap = document.querySelector('[data-lp-milestones]');
  if (msWrap) {
    var msTitle = document.getElementById('lp-ms-title');
    var msDesc = document.getElementById('lp-ms-desc');
    var msBtns = msWrap.querySelectorAll('.lp-ms-tab');
    msWrap.addEventListener('click', function (e) {
      var btn = e.target.closest('.lp-ms-tab');
      if (!btn) return;
      msBtns.forEach(function (b) { b.classList.remove('active'); b.setAttribute('aria-selected', 'false'); });
      btn.classList.add('active');
      btn.setAttribute('aria-selected', 'true');
      if (msTitle) msTitle.textContent = btn.getAttribute('data-ms-title') || '';
      if (msDesc) msDesc.textContent = btn.getAttribute('data-ms-desc') || '';
    });
  }

  // ---- Landing page: interactive 23-category switcher ----
  var catWrap = document.querySelector('[data-lp-cats]');
  if (catWrap) {
    var catImg = document.getElementById('lp-cat-img');
    var catTitle = document.getElementById('lp-cat-title');
    var catDesc = document.getElementById('lp-cat-desc');
    var catNote = document.getElementById('lp-cat-note');
    var catCount = document.getElementById('lp-cat-count');
    var catCta = document.getElementById('lp-cat-cta');
    var buttons = catWrap.querySelectorAll('.lp-cat-tab');
    catWrap.addEventListener('click', function (e) {
      var btn = e.target.closest('.lp-cat-tab');
      if (!btn) return;
      buttons.forEach(function (b) { b.classList.remove('active'); b.setAttribute('aria-selected', 'false'); });
      btn.classList.add('active');
      btn.setAttribute('aria-selected', 'true');
      var slug = btn.getAttribute('data-slug');
      var title = btn.getAttribute('data-title');
      if (catImg) { catImg.src = '/img/cat/' + slug + '.jpg'; catImg.alt = title; }
      if (catTitle) catTitle.textContent = title;
      if (catDesc) catDesc.textContent = btn.getAttribute('data-desc') || '';
      if (catNote) catNote.textContent = btn.getAttribute('data-note') || '';
      if (catCount) catCount.textContent = 'Category ' + btn.getAttribute('data-idx') + ' of ' + buttons.length;
      if (catCta) catCta.href = '/request-a-quote?category=' + encodeURIComponent(title);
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
