'use strict';
const config = require('../config');
const { h, raw, esc, icon } = require('./html');
const services = require('../data/services');

const b = config.brand;

const NAV = [
  { href: '/about', label: 'About' },
  { href: '/services', label: 'Services', children: true },
  { href: '/products', label: 'Products' },
  { href: '/factory-visits', label: 'Factory Visits' },
  { href: '/how-it-works', label: 'How It Works' },
  { href: '/markets', label: 'Markets' },
  { href: '/insights', label: 'Insights' },
  { href: '/faqs', label: 'FAQs' },
  { href: '/contact', label: 'Contact' },
];

function logo(light = false) {
  return h`<svg class="logo-mark" viewBox="0 0 40 40" width="38" height="38" aria-hidden="true" focusable="false"><path d="M20 2 36 11v18L20 38 4 29V11z" fill="${light ? '#14B8C4' : '#0B1F3A'}"/><path d="M12 28V12h3.2l9.6 11.2V12H28v16h-3.2L15.2 16.8V28z" fill="#fff"/><circle cx="31" cy="9" r="3" fill="#14B8C4"/></svg>`;
}

function brandLink(light) {
  return h`<a class="brand" href="/" aria-label="${b.name} - home">${logo(light)}<span class="brand-text"><strong>NEXOVA</strong> <span>GLOBAL</span></span></a>`;
}

function whatsappUrl(text) {
  if (!b.whatsapp) return '';
  return `https://wa.me/${b.whatsapp}${text ? '?text=' + encodeURIComponent(text) : ''}`;
}

function header(path) {
  const active = (href) => (path === href || (href !== '/' && path.startsWith(href + '/')) ? 'aria-current="page"' : '');
  return h`
<a class="skip-link" href="#main">Skip to main content</a>
<header class="site-header">
  <div class="topbar"><div class="container topbar-in">
    <span>${icon('clock')} ${b.hours}</span>
    <span class="topbar-links">
      <a href="/track-request">${icon('search')} Track Request</a>
      ${b.email ? h`<a href="mailto:${b.email}">${icon('mail')} ${b.email}</a>` : ''}
      ${b.phone ? h`<a href="tel:${b.phone.replace(/[^\d+]/g, '')}">${icon('phone')} ${b.phone}</a>` : ''}
    </span>
  </div></div>
  <div class="container nav-wrap">
    ${brandLink(false)}
    <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="primary-nav" aria-label="Open menu">${icon('menu', 'i-open')}${icon('x', 'i-close')}</button>
    <nav id="primary-nav" class="primary-nav" aria-label="Primary">
      <ul>
        ${NAV.map((n) => n.children
    ? h`<li class="has-sub"><a href="${n.href}" ${raw(active(n.href))}>${n.label}</a>
          <button class="sub-toggle" type="button" aria-expanded="false" aria-label="Show services menu">${icon('chevron')}</button>
          <ul class="sub">${services.map((s) => h`<li><a href="/services/${s.slug}">${s.title}</a></li>`)}</ul></li>`
    : h`<li><a href="${n.href}" ${raw(active(n.href))}>${n.label}</a></li>`)}
      </ul>
      <button type="button" class="theme-toggle" data-theme-toggle aria-label="Switch to day mode" title="Day / Night mode">
        <svg class="ic-sun" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"></path></svg>
        <svg class="ic-moon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>
      </button>
      <a class="btn btn-accent nav-cta" href="/request-a-quote">Request a Quote</a>
    </nav>
  </div>
</header>`;
}

function footer() {
  const socials = [['LinkedIn', b.linkedin], ['YouTube', b.youtube], ['Instagram', b.instagram], ['Facebook', b.facebook]].filter((s) => s[1]);
  return h`
<footer class="site-footer">
  <div class="container footer-grid">
    <div>
      ${brandLink(true)}
      <p class="footer-tag">${b.tagline}</p>
      <p class="muted-light">A China-based sourcing and export partner helping international businesses connect with manufacturers, coordinate procurement, arrange factory and quality checks, customize products and manage export logistics.</p>
      ${socials.length ? h`<ul class="social">${socials.map((s) => h`<li><a href="${s[1]}" rel="noopener noreferrer" target="_blank">${s[0]}</a></li>`)}</ul>` : ''}
    </div>
    <div>
      <h2 class="footer-h">Services</h2>
      <ul class="flist">${services.slice(0, 8).map((s) => h`<li><a href="/services/${s.slug}">${s.title}</a></li>`)}<li><a href="/services">All services</a></li></ul>
    </div>
    <div>
      <h2 class="footer-h">Company</h2>
      <ul class="flist">
        <li><a href="/about">About Us</a></li><li><a href="/products">Products &amp; Industries</a></li><li><a href="/factory-visits">Factory Visits</a></li>
        <li><a href="/how-it-works">How It Works</a></li><li><a href="/markets">Markets We Serve</a></li><li><a href="/insights">Insights</a></li>
        <li><a href="/faqs">FAQs</a></li><li><a href="/contact">Contact Us</a></li><li><a href="/request-a-quote">Request a Quote</a></li><li><a href="/track-request">Track Request Status</a></li>
      </ul>
    </div>
    <div>
      <h2 class="footer-h">Contact</h2>
      <ul class="flist contact-list">
        ${b.email ? h`<li>${icon('mail')} <a href="mailto:${b.email}">${b.email}</a></li>` : ''}
        ${b.phone ? h`<li>${icon('phone')} <a href="tel:${b.phone.replace(/[^\d+]/g, '')}">${b.phone}</a></li>` : ''}
        ${b.whatsapp ? h`<li>${icon('chat')} <a href="${whatsappUrl()}" rel="noopener noreferrer" target="_blank">WhatsApp</a></li>` : ''}
        ${b.wechat ? h`<li>${icon('chat')} WeChat: ${b.wechat}</li>` : ''}
        ${b.address ? h`<li>${icon('pin')} ${b.address}</li>` : ''}
        <li>${icon('clock')} ${b.hours}</li>
      </ul>
    </div>
  </div>
  <div class="container footer-legal">
    <p>NEXOVA GLOBAL provides sourcing, procurement and coordination services. Customs brokerage, freight forwarding, certification and laboratory testing are performed by independent, qualified third-party providers. Product availability, export eligibility and import compliance vary by product and destination.</p>
    <div class="footer-bottom">
      <span>&copy; ${new Date().getFullYear()} ${b.legalName || b.name}. All rights reserved.</span>
      <ul class="legal-links">
        <li><a href="/privacy-policy">Privacy Policy</a></li><li><a href="/terms-and-conditions">Terms &amp; Conditions</a></li>
        <li><a href="/cookie-policy">Cookie Policy</a></li><li><a href="/disclaimer">Disclaimer</a></li>
        <li><a href="/sitemap.xml">Sitemap</a></li>
      </ul>
    </div>
  </div>
</footer>
${b.whatsapp ? h`<a class="wa-float" href="${whatsappUrl('Hello NEXOVA GLOBAL, I would like to discuss a sourcing enquiry.')}" target="_blank" rel="noopener noreferrer" aria-label="Chat with us on WhatsApp">${icon('chat')}<span>WhatsApp</span></a>` : ''}
<div class="cookie-banner" id="cookie-banner" role="dialog" aria-live="polite" aria-label="Cookie notice" hidden>
  <p>We use essential cookies to keep this site secure and working${config.gaId ? ', and optional analytics cookies to understand how it is used' : ''}. See our <a href="/cookie-policy">Cookie Policy</a>.</p>
  <div class="cookie-actions">
    ${config.gaId ? h`<button type="button" class="btn btn-sm btn-ghost-dark" data-consent="decline">Essential only</button><button type="button" class="btn btn-sm btn-accent" data-consent="accept">Accept analytics</button>` : h`<button type="button" class="btn btn-sm btn-accent" data-consent="accept">OK</button>`}
  </div>
</div>`;
}

/**
 * page: { title, desc, path, body, schema, noindex, ogType }
 */
function layout(page) {
  const canonical = config.siteUrl + (page.path === '/' ? '/' : page.path);
  const title = page.title === b.name ? `${b.name} | ${b.tagline}` : `${page.title} | ${b.name}`;
  const desc = page.desc || 'NEXOVA GLOBAL is a China-based sourcing, procurement and export partner helping international businesses work with reliable Chinese manufacturers.';
  const orgSchema = {
    '@context': 'https://schema.org', '@type': 'Organization', name: b.name, url: config.siteUrl,
    description: 'China-based global sourcing, procurement and export solutions.',
    ...(b.email ? { email: b.email } : {}), ...(b.phone ? { telephone: b.phone } : {}),
    logo: config.siteUrl + '/img/logo.svg',
  };
  const schemas = [orgSchema, ...(page.schema || [])];
  return h`<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${desc}">
<link rel="canonical" href="${canonical}">
${page.noindex ? raw('<meta name="robots" content="noindex, nofollow">') : raw('<meta name="robots" content="index, follow, max-image-preview:large">')}
<meta name="theme-color" content="#0B1F3A">
<meta property="og:type" content="${page.ogType || 'website'}">
<meta property="og:site_name" content="${b.name}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${desc}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${config.siteUrl}/img/og-image.svg">
<meta name="twitter:card" content="summary_large_image">
${config.googleVerification ? h`<meta name="google-site-verification" content="${config.googleVerification}">` : ''}
${config.gaId ? h`<meta name="ga-id" content="${config.gaId}">` : ''}
<link rel="icon" href="/img/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/css/style.css?v=5">
<link rel="stylesheet" href="/css/categories.css?v=6">
<link rel="stylesheet" href="/css/landing.css?v=1">
<link rel="stylesheet" href="/css/theme.css?v=1">
${schemas.map((s) => raw(`<script type="application/ld+json">${JSON.stringify(s).replace(/</g, '\\u003c')}</script>`))}
</head>
<body>
${header(page.path)}
<main id="main" tabindex="-1">
${page.body}
</main>
${footer()}
<script src="/js/main.js?v=4" defer></script>
</body>
</html>`.s;
}

function pageHero(title, lead, crumbs = []) {
  return h`<section class="page-hero"><div class="container">
    <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a>${crumbs.map((c) => h` <span aria-hidden="true">/</span> <a href="${c[1]}">${c[0]}</a>`)} <span aria-hidden="true">/</span> <span aria-current="page">${title}</span></nav>
    <h1>${title}</h1>${lead ? h`<p class="lead">${lead}</p>` : ''}
  </div></section>`;
}

function ctaBand(title = 'Ready to source from China with confidence?', text = 'Tell us what you need and our team will respond ' + config.brand.responseTime + '.') {
  return h`<section class="cta-band"><div class="container cta-in">
    <div><h2>${title}</h2><p>${text}</p></div>
    <div class="cta-btns"><a class="btn btn-accent" href="/request-a-quote">Request a Quote</a><a class="btn btn-outline-light" href="/contact">Contact Us</a></div>
  </div></section>`;
}

module.exports = { layout, pageHero, ctaBand, whatsappUrl, logo };

