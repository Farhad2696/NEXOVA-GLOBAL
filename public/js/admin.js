(function () {
  'use strict';
  document.addEventListener('click', function (e) {
    var confirmEl = e.target.closest('[data-confirm]');
    if (confirmEl && !window.confirm(confirmEl.getAttribute('data-confirm'))) {
      e.preventDefault();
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
