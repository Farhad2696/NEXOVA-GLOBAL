(function () {
  'use strict';
  document.addEventListener('click', function (e) {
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
})();
