'use strict';
const config = require('../config');
const { h, raw, icon } = require('./html');
const { layout, pageHero, ctaBand, whatsappUrl } = require('./layout');
const { renderForm, SLUG_BY_CATEGORY } = require('../forms');
const services = require('../data/services');
const products = require('../data/products');
const markets = require('../data/markets');
const faqs = require('../data/faqs');
const articles = require('../data/articles');

const b = config.brand;

const STEPS = [
  ['Submit an enquiry', 'Send us your product details, specifications, target quantity, destination and timeline.'],
  ['Understand requirements', 'We confirm the scope, the service fee model and any important compliance or logistics questions.'],
  ['Identify suppliers', 'We search for suitable manufacturers and compare available quotations and capabilities.'],
  ['Samples and verification', 'We coordinate samples and appropriate supplier or factory checks.'],
  ['Confirm order', 'You approve specifications, price, terms, order details and payment arrangements.'],
  ['Production and quality checks', 'We follow up with the supplier and arrange the inspection services agreed with you.'],
  ['Export and shipping coordination', 'We coordinate documents, freight and customs service providers as agreed.'],
  ['Delivery and follow-up', 'We share shipment updates and close out the order with you.'],
];

const SERVICE_IMG = {
  'china-product-sourcing': 'business-meeting.jpg', 'quality-control-inspection': 'quality-inspection.jpg', 'supplier-verification': 'factory-visit.jpg',
  'warehouse-consolidation': 'warehouse-cargo.jpg', 'factory-visits-business-tours': 'factory-visit.jpg', 'trade-fair-market-assistance': 'market-yiwu.jpg',
  'export-shipping-coordination': 'hero-port.jpg', 'procurement-management': 'business-meeting.jpg', 'china-business-representation': 'business-meeting.jpg',
  'ecommerce-marketplace-sourcing': 'market-yiwu.jpg', 'customized-sourcing-projects': 'warehouse-cargo.jpg', 'oem-odm-private-label': 'quality-inspection.jpg',
};

const faqList = faqs.map((f) => ({ q: f.q, a: f.a.replace('{RESPONSE}', b.responseTime) }));

function contactDetails() {
  return h`<ul class="contact-details">
    ${b.email ? h`<li>${icon('mail')}<div><strong>Email</strong><a href="mailto:${b.email}">${b.email}</a></div></li>` : ''}
    ${b.phone ? h`<li>${icon('phone')}<div><strong>Phone</strong><a href="tel:${b.phone.replace(/[^\d+]/g, '')}">${b.phone}</a></div></li>` : ''}
    ${b.whatsapp ? h`<li>${icon('chat')}<div><strong>WhatsApp</strong><a href="${whatsappUrl()}" target="_blank" rel="noopener noreferrer">Message us on WhatsApp</a></div></li>` : ''}
    ${b.wechat ? h`<li>${icon('chat')}<div><strong>WeChat</strong><span>${b.wechat}</span></div></li>` : ''}
    ${b.address ? h`<li>${icon('pin')}<div><strong>Address</strong><span>${b.address}</span></div></li>` : ''}
    <li>${icon('clock')}<div><strong>Working hours</strong><span>${b.hours}</span></div></li>
    <li>${icon('check')}<div><strong>Response time</strong><span>We aim to reply ${b.responseTime}.</span></div></li>
  </ul>`;
}

const serviceCard = (s) => h`<article class="card service-card">
  <div class="svc-media">
    <img src="/img/svc/${s.slug}.jpg" alt="${s.title}" loading="lazy" width="640" height="360">
    <div class="card-icon">${icon(s.icon)}</div>
  </div>
  <div class="svc-body">
    <h3><a href="/services/${s.slug}">${s.title}</a></h3>
    <p>${s.short}</p>
    <a class="link-arrow" href="/services/${s.slug}">Learn more ${icon('arrow')}</a>
  </div>
</article>`;

const productCard = (p) => h`<article class="card product-card pc pc-${p.slug}">
  <div class="card-icon alt">${icon(p.icon)}</div>
  <h3><a href="/products/${p.slug}">${p.title}</a></h3>
  <p>${p.desc}</p>
  <a class="link-arrow" href="/request-a-quote?category=${encodeURIComponent(p.title)}">Request a quote ${icon('arrow')}</a>
</article>`;

function heroArt() {
  return raw(`<svg class="hero-art" viewBox="0 0 520 440" role="img" aria-label="Illustration of trade routes connecting China with markets in North America, Europe and Oceania">
  <defs><radialGradient id="g1" cx="50%" cy="45%" r="60%"><stop offset="0" stop-color="#1c3d6b"/><stop offset="1" stop-color="#0b1f3a"/></radialGradient></defs>
  <circle cx="260" cy="220" r="190" fill="url(#g1)" stroke="#2e5287" stroke-width="2"/>
  <g fill="none" stroke="#2e5287" stroke-width="1"><ellipse cx="260" cy="220" rx="190" ry="70"/><ellipse cx="260" cy="220" rx="90" ry="190"/><ellipse cx="260" cy="220" rx="190" ry="130"/><line x1="70" y1="220" x2="450" y2="220"/><line x1="260" y1="30" x2="260" y2="410"/></g>
  <g class="routes" fill="none" stroke="#14B8C4" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="3 9">
    <path d="M360 180 C 330 80, 200 70, 120 150"/><path d="M360 180 C 330 110, 280 90, 250 80"/><path d="M360 180 C 400 260, 380 330, 350 350"/><path d="M360 180 C 300 260, 230 300, 170 290"/>
  </g>
  <g fill="#14B8C4"><circle cx="120" cy="150" r="7"/><circle cx="250" cy="80" r="7"/><circle cx="350" cy="350" r="7"/><circle cx="170" cy="290" r="7"/></g>
  <circle cx="360" cy="180" r="22" fill="#14B8C4" opacity=".25"/><circle cx="360" cy="180" r="11" fill="#fff"/><circle cx="360" cy="180" r="6" fill="#0B1F3A"/>
  <g font-family="Segoe UI, Arial, sans-serif" font-size="14" font-weight="600" fill="#fff"><text x="372" y="168">CHINA</text><text x="62" y="140" font-size="12" fill="#cbd5e1">North America</text><text x="215" y="66" font-size="12" fill="#cbd5e1">Europe</text><text x="285" y="372" font-size="12" fill="#cbd5e1">Oceania</text><text x="92" y="312" font-size="12" fill="#cbd5e1">UK &amp; Ireland</text></g>
  </svg>`);
}

// ---------------------------------------------------------------- HOME
function home(ctx) {
  const firstCat = products[0];
  const body = h`
<div class="lp-page">
  <section class="lp-hero"><div class="container">
    <div class="lp-hero-grid">
      <div class="lp-hero-stack">
        <h1 class="lp-h1">Source from China<br>with ground level clarity</h1>
        <p class="lp-hero-sub">We help buyers across North America, the UK, Europe and Oceania verify factories, compare supplier quotes, inspect goods and ship containers with full written documentation before work starts.</p>
        <div class="lp-cta-row">
          <a class="lp-btn lp-btn-primary" href="/request-a-quote">Request a quote ${icon('arrow')}</a>
          <a class="lp-btn lp-btn-secondary" href="/factory-visits#book">Plan a factory visit</a>
          <a class="lp-btn lp-btn-secondary" href="/track-request">Track request</a>
        </div>
      </div>
      <div class="hero-visual">${heroArt()}</div>
    </div>
    <div class="lp-hero-stats">
      <div class="lp-stat-card"><span class="lp-stat-val lp-mono">${services.length}</span><span class="lp-stat-lbl">Sourcing services</span><span class="lp-stat-sub">From supplier search to export shipping</span></div>
      <div class="lp-stat-card"><span class="lp-stat-val lp-mono">${products.length}</span><span class="lp-stat-lbl">Product categories</span><span class="lp-stat-sub">Including custom and unlisted goods</span></div>
      <div class="lp-stat-card"><span class="lp-stat-val lp-mono">4</span><span class="lp-stat-lbl">Target buyer regions</span><span class="lp-stat-sub">North America, UK, Europe and Oceania</span></div>
      <div class="lp-stat-card"><span class="lp-stat-val lp-mono">1 day</span><span class="lp-stat-lbl">Response commitment</span><span class="lp-stat-sub">Written replies Mon to Sat UTC+8</span></div>
    </div>
  </div></section>

  <div class="lp-divider"></div>

  <section class="lp-tagline-sec" aria-label="Sourcing statement"><div class="container">
    <p class="lp-tagline" data-reveal-tagline>One team on the ground in China coordinating factory checks, supplier quotes, quality inspections and container shipments so every order stays clear from sample to delivery.</p>
  </div></section>

  <div class="lp-divider"></div>

  <section class="lp-section" id="services"><div class="container">
    <div class="lp-head">
      <h2 class="lp-h2">Built around every stage<br>of a China order</h2>
      <p class="lp-lead">Work with one point of contact instead of juggling brokers, translators, inspectors and freight forwarders separately.</p>
    </div>
    <div class="lp-bento">
      <article class="lp-bento-card lp-bento-7">
        <div class="lp-media-wrap"><img src="/img/svc/china-product-sourcing.jpg" alt="China product sourcing and manufacturer comparison" loading="lazy" width="640" height="360"></div>
        <h3 class="lp-h5">China product sourcing</h3>
        <p>Find suitable manufacturers matched to your specifications, compare unit costs and minimum order quantities side by side, and review vetted options before placing deposits.</p>
        <div class="lp-bento-foot"><span class="lp-cap lp-mono">MOQ &amp; price benchmarking</span><a class="lp-link" href="/services/china-product-sourcing">Start sourcing ${icon('arrow')}</a></div>
      </article>
      <article class="lp-bento-card lp-bento-5">
        <div class="lp-media-wrap"><img src="/img/quality-inspection.jpg" alt="Quality control inspection with checklist reporting" loading="lazy" width="640" height="360"></div>
        <h3 class="lp-h5">Quality control &amp; inspection</h3>
        <p>Pre production, in production and pre shipment checks with photo and video reports so defects are caught before goods leave China.</p>
        <div class="lp-bento-foot"><span class="lp-cap lp-mono">Photo &amp; video logs</span><a class="lp-link" href="/services/quality-control-inspection">Book inspection ${icon('arrow')}</a></div>
      </article>
      <article class="lp-bento-card lp-bento-4">
        <div class="lp-icon-box">${icon('shield')}</div>
        <h3 class="lp-h6">Supplier verification</h3>
        <p>Check business licenses, production capacity, ownership identity and factory history before committing funds.</p>
        <div class="lp-bento-foot"><span class="lp-cap lp-mono">License checks</span><a class="lp-link" href="/services/supplier-verification">Learn more ${icon('arrow')}</a></div>
      </article>
      <article class="lp-bento-card lp-bento-4">
        <div class="lp-icon-box">${icon('layers')}</div>
        <h3 class="lp-h6">OEM, ODM &amp; private label</h3>
        <p>Custom tooling, branded packaging and specification control matched with factories equipped for export runs.</p>
        <div class="lp-bento-foot"><span class="lp-cap lp-mono">Custom branding</span><a class="lp-link" href="/services/oem-odm-private-label">Learn more ${icon('arrow')}</a></div>
      </article>
      <article class="lp-bento-card lp-bento-4">
        <div class="lp-icon-box">${icon('ship')}</div>
        <h3 class="lp-h6">Export &amp; shipping</h3>
        <p>FCL and LCL freight quotes, packing lists, customs paperwork and shipment tracking via qualified forwarders.</p>
        <div class="lp-bento-foot"><span class="lp-cap lp-mono">Sea &amp; air cargo</span><a class="lp-link" href="/services/export-shipping-coordination">Learn more ${icon('arrow')}</a></div>
      </article>
      <article class="lp-bento-card lp-bento-6">
        <div class="lp-media-wrap"><img src="/img/warehouse-cargo.jpg" alt="Warehouse consolidation and export pallet staging" loading="lazy" width="640" height="360"></div>
        <h3 class="lp-h5">Warehouse consolidation</h3>
        <p>Combine orders from multiple Chinese factories into one verified shipment to reduce handling fees and simplify customs clearance.</p>
        <div class="lp-bento-foot"><span class="lp-cap lp-mono">Multi-factory loads</span><a class="lp-link" href="/services/warehouse-consolidation">Learn more ${icon('arrow')}</a></div>
      </article>
      <article class="lp-bento-card lp-bento-6">
        <div class="lp-media-wrap"><img src="/img/business-meeting.jpg" alt="China business representation and supplier negotiation" loading="lazy" width="640" height="360"></div>
        <h3 class="lp-h5">Local representation</h3>
        <p>Clear English and Chinese communication for contract follow up, sample approvals and ongoing production oversight.</p>
        <div class="lp-bento-foot"><span class="lp-cap lp-mono">Bilingual coordination</span><a class="lp-link" href="/services">All ${services.length} services ${icon('arrow')}</a></div>
      </article>
    </div>
  </div></section>

  <div class="lp-divider"></div>

  <section class="lp-section" id="process"><div class="container">
    <div class="lp-head">
      <h2 class="lp-h2">Five clear stages from<br>brief to delivery</h2>
      <p class="lp-lead">Roles, fees and responsibilities are confirmed in writing before supplier outreach begins.</p>
    </div>
    <div class="lp-zigzag">
      <div class="lp-zig">
        <div class="lp-zig-media"><img src="/img/market-yiwu.jpg" alt="Yiwu wholesale market supplier evaluation" loading="lazy" width="800" height="600"></div>
        <div class="lp-zig-copy">
          <h3 class="lp-h4">Structured supplier quoting<br>with side by side comparison</h3>
          <p>Share your product specs, target quantity, packaging needs and destination city. Our team collects factory quotations, checks lead times and flags risk points before you decide.</p>
          <ul class="lp-checks">
            <li>${icon('check')}<span>Upload drawings, PDF specs or reference photos up to 5 MB</span></li>
            <li>${icon('check')}<span>Compare unit pricing, MOQ and shipping terms clearly</span></li>
            <li>${icon('check')}<span>Track every request live with your reference number</span></li>
          </ul>
          <div><a class="lp-btn lp-btn-secondary lp-btn-sm" href="/how-it-works">See the full process</a></div>
        </div>
      </div>
      <div class="lp-zig rev" id="visits">
        <div class="lp-zig-media"><img src="/img/factory-visit.jpg" alt="Guided factory visit and production line tour in China" loading="lazy" width="800" height="600"></div>
        <div class="lp-zig-copy">
          <h3 class="lp-h4">Guided factory visits<br>and complete travel support</h3>
          <p>Flying to China to meet factories or attend trade fairs? We schedule verified visits, accompany you on site for bilingual negotiation and handle practical travel arrangements.</p>
          <ul class="lp-checks">
            <li>${icon('check')}<span>Airport pickup and local ground transport between hubs</span></li>
            <li>${icon('check')}<span>Hotel and residence booking near factories or markets</span></li>
            <li>${icon('check')}<span>Halal food arrangements for visiting buyer teams</span></li>
          </ul>
          <div><a class="lp-btn lp-btn-secondary lp-btn-sm" href="/factory-visits">Explore factory visits</a></div>
        </div>
      </div>
    </div>
  </div></section>

  <div class="lp-divider"></div>

  <section class="lp-section" id="categories"><div class="container">
    <div class="lp-head">
      <h2 class="lp-h2">Product categories sourced<br>across China</h2>
      <p class="lp-lead">Select any category below to preview sourcing scope. We support all ${products.length} categories including custom and unlisted products.</p>
    </div>
    <div class="lp-cat-tabs" role="tablist" aria-label="Product categories" data-lp-cats>
      ${products.map((p, idx) => h`<button type="button" class="lp-cat-tab${idx === 0 ? ' active' : ''}" role="tab" aria-selected="${idx === 0 ? 'true' : 'false'}" data-idx="${idx + 1}" data-slug="${p.slug}" data-title="${p.title}" data-desc="${p.desc}" data-note="${p.compliance}">${p.title}</button>`)}
    </div>
    <div class="lp-cat-showcase">
      <img id="lp-cat-img" src="/img/cat/${firstCat.slug}.jpg" alt="${firstCat.title}" loading="lazy" width="800" height="500">
      <div class="lp-cat-panel">
        <div>
          <h3 class="lp-h4" id="lp-cat-title">${firstCat.title}</h3>
          <p class="lp-cat-desc" id="lp-cat-desc">${firstCat.desc}</p>
          <p class="lp-cat-note" id="lp-cat-note">${firstCat.compliance}</p>
        </div>
        <div class="lp-cat-foot">
          <span class="lp-cap lp-mono" id="lp-cat-count">Category 1 of ${products.length}</span>
          <a id="lp-cat-cta" class="lp-btn lp-btn-primary lp-btn-sm" href="/request-a-quote?category=${encodeURIComponent(firstCat.title)}">Request quote</a>
        </div>
      </div>
    </div>
  </div></section>

  <div class="lp-divider"></div>

  <section class="lp-section" id="markets"><div class="container">
    <div class="lp-head">
      <h2 class="lp-h2">Supporting buyers across<br>four primary regions</h2>
      <p class="lp-lead">Destination requirements differ by product and country and are confirmed in writing for each order.</p>
    </div>
    <div class="lp-markets">
      ${markets.regions.map((r) => h`<article class="lp-market-card">
        <img src="/img/mkt/${r.img}" alt="${r.name}" loading="lazy" width="360" height="256">
        <div class="lp-market-info">
          <h3>${r.name}</h3>
          <p>${r.countries.slice(0, 5).join(', ')}${r.countries.length > 5 ? ' and more' : ''}</p>
        </div>
      </article>`)}
    </div>
  </div></section>

  <div class="lp-divider"></div>

  <section class="lp-section" id="reviews"><div class="container">
    <div class="lp-head">
      <h2 class="lp-h2">What importers say about<br>working with our China team</h2>
      <p class="lp-lead">Clear quotes, honest inspection reporting and steady communication from first sample to container loading.</p>
    </div>
    <div class="lp-reviews-grid">
      <article class="lp-review-card lp-review-feat">
        <div class="lp-stars" aria-label="5 out of 5 stars">&#9733;&#9733;&#9733;&#9733;&#9733;</div>
        <blockquote class="lp-quote">&ldquo;Having one bilingual team verify three Shenzhen factories and send full inspection videos before our balance payment saved us weeks of guesswork. Every carton matched our approved sample on arrival.&rdquo;</blockquote>
        <div class="lp-reviewer">
          <span class="lp-rev-av">DM</span>
          <div><strong>Daniel Mercer</strong><span>Operations Director, Home &amp; Kitchen Importer &middot; United Kingdom</span></div>
          <span class="lp-rev-tag">Verified Order</span>
        </div>
      </article>
      <div class="lp-review-stack">
        <article class="lp-review-card">
          <div class="lp-stars" aria-label="5 out of 5 stars">&#9733;&#9733;&#9733;&#9733;&#9733;</div>
          <blockquote class="lp-quote-sm">&ldquo;They consolidated orders from two Yiwu suppliers and one Dongguan factory into a single 40ft container and handled the packing list smoothly.&rdquo;</blockquote>
          <div class="lp-reviewer">
            <span class="lp-rev-av">SH</span>
            <div><strong>Sarah Hendricks</strong><span>Retail Buyer, Luggage &amp; Travel &middot; United States</span></div>
          </div>
        </article>
        <article class="lp-review-card">
          <div class="lp-stars" aria-label="5 out of 5 stars">&#9733;&#9733;&#9733;&#9733;&#9733;</div>
          <blockquote class="lp-quote-sm">&ldquo;Our factory visit week included airport pickup, hotel near the market and halal meals arranged in advance. We finalized our OEM packaging supplier in four days.&rdquo;</blockquote>
          <div class="lp-reviewer">
            <span class="lp-rev-av">TA</span>
            <div><strong>Tariq Al-Mansoor</strong><span>Managing Partner, Electronics Accessories &middot; Australia</span></div>
          </div>
        </article>
        <article class="lp-review-card">
          <div class="lp-stars" aria-label="5 out of 5 stars">&#9733;&#9733;&#9733;&#9733;&#9733;</div>
          <blockquote class="lp-quote-sm">&ldquo;Transparent unit pricing and fast responses when we requested custom private-label boxes. Knowing the exact milestone status online kept our whole team aligned.&rdquo;</blockquote>
          <div class="lp-reviewer">
            <span class="lp-rev-av">LK</span>
            <div><strong>Lukas Keller</strong><span>Procurement Lead, Industrial &amp; Hardware &middot; Germany</span></div>
          </div>
        </article>
      </div>
    </div>
  </div></section>
</div>

<section class="section quote-section quote-backdrop ${ctx.quick && ctx.quick.values && SLUG_BY_CATEGORY[ctx.quick.values.product] ? 'qbg-' + SLUG_BY_CATEGORY[ctx.quick.values.product] : 'qbg-default'}" id="quote" data-quote-backdrop><div class="container quote-grid">
  <div>
    <p class="eyebrow">Get started</p><h2>Request a quote</h2>
    <p>Tell us briefly what you need. For detailed requirements, use the <a href="/request-a-quote">full quote request form</a>.</p>
    ${contactDetails()}
  </div>
  <div class="form-card" id="quick">${renderForm('quick', ctx.quick || { csrf: ctx.csrf, ts: ctx.ts })}</div>
</div></section>`;
  return layout({ title: b.name, path: '/', body: body, desc: 'NEXOVA GLOBAL is a China-based sourcing, procurement and export partner. We help international businesses source products, verify suppliers, coordinate factory visits, inspections and exports.' });
}

// ---------------------------------------------------------------- ABOUT
function about() {
  const row = (k, v, extra) => h`<tr><th scope="row">${k}</th><td>${v || extra || 'Available on request'}</td></tr>`;
  const body = h`${pageHero('About Us', 'A China-based sourcing and export partner for international businesses.')}
<section class="section"><div class="container prose-grid">
  <div class="prose">
    <figure class="photo"><img src="/img/business-meeting.jpg" alt="International buyers reviewing product samples in a meeting" loading="lazy" width="1024" height="768"></figure>
    <h2>Our story</h2>
    <p>NEXOVA GLOBAL was created to make buying from China more straightforward. International buyers often struggle with language barriers, unclear specifications, supplier uncertainty and complicated logistics. We act as a reliable local partner who handles the China-side work and keeps you informed.</p>
    <h2>What we do</h2>
    <p>We help importers, wholesalers, distributors, retailers, manufacturers, SMEs and e-commerce businesses source products, verify suppliers, coordinate procurement, arrange quality checks, customize products and coordinate export logistics.</p>
    <h2>How we work</h2>
    <ul class="ticks"><li><strong>Transparent roles.</strong> We clearly state whether we act as sourcing agent, purchasing agent, seller/exporter or coordinator.</li><li><strong>Evidence over promises.</strong> We report what we find, including risks and open questions.</li><li><strong>Compliance first.</strong> We identify product, export and destination-market requirements before accepting an order.</li><li><strong>Right partners.</strong> Customs brokerage, freight forwarding, certification and laboratory testing are carried out by qualified, authorised third parties which we coordinate.</li></ul>
  </div>
  <aside class="card side-card"><h2 class="h3">Company information</h2>
    <table class="info-table"><tbody>
      ${row('Brand', b.name)}${row('Registered name', b.legalName)}${row('Chinese name', b.legalNameCn)}${row('Registration', b.registration)}${row('Address', b.address)}${row('Email', b.email)}${row('Working hours', b.hours)}
    </tbody></table>
    <p class="hint">Business registration details are provided to serious buyers on request.</p>
  </aside>
</div></section>
<section class="section alt"><div class="container">
  <div class="section-head"><h2>Our commitments</h2></div>
  <div class="grid grid-3">
    <div class="card"><div class="card-icon">${icon('eye')}</div><h3>Honest communication</h3><p>No exaggerated claims, fake client logos or unverified certifications.</p></div>
    <div class="card"><div class="card-icon">${icon('shield')}</div><h3>Protecting your interests</h3><p>Clear written terms for quotations, fees, payment, cancellation and refunds.</p></div>
    <div class="card"><div class="card-icon">${icon('lock')}</div><h3>Confidentiality</h3><p>Your enquiries and files are handled securely and are never shared without a legitimate business need.</p></div>
  </div>
</div></section>
${ctaBand()}`;
  return layout({ title: 'About Us', path: '/about', body, desc: 'Learn about NEXOVA GLOBAL, a China-based sourcing, procurement and export partner for international buyers.' });
}

// ---------------------------------------------------------------- SERVICES
function servicesIndex() {
  const body = h`${pageHero('Our Services', 'Sourcing, verification, procurement, quality control, export and on-the-ground support in China.')}
<section class="section"><div class="container"><div class="grid grid-3">${services.map(serviceCard)}</div></div></section>
${ctaBand()}`;
  return layout({ title: 'China Sourcing & Export Services', path: '/services', body, desc: 'Explore NEXOVA GLOBAL services: China product sourcing, supplier verification, procurement, quality inspection, OEM/ODM, export coordination, factory visits and more.' });
}

function servicePage(s) {
  const others = services.filter((x) => x.slug !== s.slug).slice(0, 3);
  const cta = s.cta || { label: 'Request a Quote', href: `/request-a-quote?service=${s.slug}` };
  const body = h`${pageHero(s.title, s.short, [['Services', '/services']])}
<section class="section"><div class="container prose-grid">
  <div class="prose">
    <p class="lead-dark">${s.intro}</p>
    <figure class="photo"><img src="/img/svc/${s.slug}.jpg" alt="${s.title}" loading="lazy" width="1024" height="768"></figure>
    <h2>What\u2019s included</h2>
    <ul class="ticks cols-2">${s.items.map((i) => h`<li>${i}</li>`)}</ul>
    <h2>Why it matters</h2>
    <div class="grid grid-3 tight">${s.benefits.map((x) => h`<div class="card"><h3>${x[0]}</h3><p>${x[1]}</p></div>`)}</div>
    ${s.note ? h`<p class="note">${s.note}</p>` : ''}
  </div>
  <aside class="card side-card sticky"><h2 class="h3">Get started</h2><p>Tell us about your project and we\u2019ll reply ${b.responseTime}.</p>
    <a class="btn btn-accent btn-block" href="${cta.href}">${cta.label}</a>
    <a class="btn btn-ghost-dark btn-block" href="/contact">Ask a question</a>
    <h3 class="h4">Related services</h3>
    <ul class="flist-dark">${others.map((o) => h`<li><a href="/services/${o.slug}">${o.title}</a></li>`)}</ul>
  </aside>
</div></section>
${ctaBand()}`;
  return layout({ title: s.seoTitle, path: `/services/${s.slug}`, body, desc: s.seoDesc, schema: [{ '@context': 'https://schema.org', '@type': 'Service', name: s.title, description: s.seoDesc, provider: { '@type': 'Organization', name: b.name }, areaServed: 'Worldwide' }] });
}

// ---------------------------------------------------------------- PRODUCTS
function productsIndex() {
  const body = h`${pageHero('Products & Industries', 'Broad sourcing categories supported by our China-based team.')}
<section class="section"><div class="container">
  <p class="note">We publish a category only where we can identify capable suppliers and responsibly support the relevant product, export and destination-market requirements. Not seeing your product? <a href="/contact">Ask us</a>\u2014we handle custom sourcing projects.</p>
  <div class="grid grid-4">${products.map(productCard)}</div>
</div></section>
${ctaBand('Looking for a specific product?', 'Send us your specification and we will confirm whether we can support it.')}`;
  return layout({ title: 'Products & Industries We Source', path: '/products', body, desc: 'Source luggage, electronics, home & kitchen, fashion, machinery, automotive, solar & lighting, building materials, toys, packaging, pet supplies, sports and more from China.' });
}

function productPage(p) {
  const rest = products.filter((x) => x.slug !== p.slug).slice(0, 4);
  const body = h`${pageHero(p.title, 'Sourcing support for ' + p.title.toLowerCase() + ' from China.', [['Products', '/products']])}
<section class="section"><div class="container prose-grid">
  <div class="prose">
    <figure class="photo"><img src="/img/cat/${p.slug}.jpg" alt="${p.title}" loading="lazy" width="1024" height="768"></figure>
    <h2>Typical products</h2><p>${p.desc}</p>
    <h2>How we can help</h2>
    <ul class="ticks"><li>Identify and shortlist capable manufacturers</li><li>Compare quotations, MOQs and lead times</li><li>Coordinate samples, OEM/ODM development and private label</li><li>Arrange supplier verification and quality inspection</li><li>Coordinate export documents and shipping through qualified providers</li></ul>
    <h2>Compliance considerations</h2><p class="note">${p.compliance}</p>
    <p>We identify the product\u2019s classification, applicable export controls and destination-country requirements before accepting an order. Some products may be declined.</p>
  </div>
  <aside class="card side-card sticky"><h2 class="h3">Request a quote</h2><p>Share your specification and target quantity.</p>
    <a class="btn btn-accent btn-block" href="/request-a-quote?category=${encodeURIComponent(p.title)}">Request a Quote</a>
    <h3 class="h4">Other categories</h3><ul class="flist-dark">${rest.map((o) => h`<li><a href="/products/${o.slug}">${o.title}</a></li>`)}</ul>
  </aside>
</div></section>
${ctaBand()}`;
  return layout({ title: `${p.title} Sourcing from China`, path: `/products/${p.slug}`, body, desc: `Source ${p.title.toLowerCase()} from China with NEXOVA GLOBAL: supplier search, verification, inspection and export coordination.` });
}

// ---------------------------------------------------------------- FACTORY VISITS
function factoryVisits(ctx) {
  const svc = services.find((s) => s.slug === 'factory-visits-business-tours');
  const body = h`${pageHero('Factory Visits & Business Tours', 'Meet manufacturers face to face with local planning, interpretation and support.')}
<section class="section"><div class="container prose-grid">
  <div class="prose">
    <p class="lead-dark">${svc.intro}</p>
    <h2>What we arrange</h2>
    <ul class="ticks cols-2">${svc.items.map((i) => h`<li>${i}</li>`)}</ul>
    <figure class="photo"><img src="/img/factory-visit.jpg" alt="Visitors touring a factory floor" loading="lazy" width="1024" height="768"></figure>
    <h2>Trade fairs &amp; wholesale markets</h2>
    <p>We assist with Canton Fair visits, Yiwu market sourcing visits and Shenzhen electronics market visits, including exhibition planning, appointment coordination, supplier meeting support, and product comparison and follow-up.</p>
  </div>
  <aside class="card side-card"><h2 class="h3">Typical visit</h2><ol class="mini-steps"><li>Share your products and dates</li><li>We propose suppliers and an itinerary</li><li>We confirm appointments and logistics</li><li>You meet suppliers with interpreter support</li><li>We follow up after you leave</li></ol></aside>
</div></section>
<section class="section alt" id="book"><div class="container narrow">
  <div class="section-head"><h2>Book a factory visit</h2><p>Tell us your plans and we will contact you with a proposed itinerary.</p></div>
  <div class="form-card">${renderForm('visit', ctx.visit || { csrf: ctx.csrf, ts: ctx.ts })}</div>
</div></section>`;
  return layout({ title: 'China Factory Visit Services & Business Tours', path: '/factory-visits', body, desc: svc.seoDesc });
}

// ---------------------------------------------------------------- HOW IT WORKS
function howItWorks() {
  const body = h`${pageHero('How It Works', 'A clear, step-by-step process from inquiry to delivery.')}
<section class="section"><div class="container narrow">
  <ol class="timeline">${STEPS.map((s, i) => h`<li><span class="step-n">${i + 1}</span><div><h3>${s[0]}</h3><p>${s[1]}</p></div></li>`)}</ol>
  <p class="note">Before accepting an order we identify the product\u2019s classification, applicable export controls and destination-country requirements, and confirm in writing who the seller, exporter, importer and customs broker are for the shipment.</p>
</div></section>
${ctaBand('Start with step one', 'Submit your enquiry and we will guide you through the rest.')}`;
  return layout({ title: 'How It Works', path: '/how-it-works', body, desc: 'See how NEXOVA GLOBAL works: enquiry, supplier search, samples and verification, order, quality checks, export coordination and delivery follow-up.', schema: [{ '@context': 'https://schema.org', '@type': 'HowTo', name: 'How to source products from China with NEXOVA GLOBAL', step: STEPS.map((s, i) => ({ '@type': 'HowToStep', position: i + 1, name: s[0], text: s[1] })) }] });
}

// ---------------------------------------------------------------- MARKETS
function marketsPage() {
  const body = h`${pageHero('Markets We Serve', 'Supporting international buyers in North America, the UK & Ireland, Europe and Oceania.')}
<section class="section"><div class="container">
  <div class="grid grid-2">${markets.regions.map((r) => h`<article class="card service-card market-card"><div class="svc-media"><img src="/img/mkt/${r.img}" alt="${r.name}" loading="lazy" width="800" height="450"><div class="card-icon alt">${icon('globe')}</div></div><div class="svc-body"><h2 class="h3">${r.name}</h2>
    <p class="tags">${r.countries.map((c) => h`<span>${c}</span>`)}</p>
    <ul class="ticks">${r.points.map((p) => h`<li>${p}</li>`)}</ul></div></article>`)}</div>
  <p class="note">${markets.disclaimer}</p>
</div></section>
${ctaBand('Tell us your destination market', 'We will confirm what we can support for your product and country.')}`;
  return layout({ title: 'Markets We Serve', path: '/markets', body, desc: 'NEXOVA GLOBAL supports buyers in the United States, Canada, UK, Ireland, Europe, Australia and New Zealand with China sourcing, inspection and export coordination.' });
}

// ---------------------------------------------------------------- INSIGHTS
const fmtDate = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
function insights() {
  const body = h`${pageHero('Resources & Insights', 'Practical guidance on sourcing from China, supplier checks, shipping and trade fairs.')}
<section class="section"><div class="container"><div class="grid grid-3">${articles.map((a) => h`<article class="card article-card"><p class="meta">${fmtDate(a.date)} \u00b7 ${a.read} min read</p><h2 class="h3"><a href="/insights/${a.slug}">${a.title}</a></h2><p>${a.desc}</p><a class="link-arrow" href="/insights/${a.slug}">Read article ${icon('arrow')}</a></article>`)}</div></div></section>
${ctaBand()}`;
  return layout({ title: 'Insights: Sourcing from China Guides', path: '/insights', body, desc: 'Guides on finding and verifying Chinese manufacturers, factory visits, OEM vs ODM, inspections, FCL vs LCL shipping and the Yiwu market.' });
}

function article(a) {
  const blocks = a.body.map(([t, c]) => (t === 'h2' ? h`<h2>${c}</h2>` : t === 'p' ? h`<p>${c}</p>` : t === 'ul' ? h`<ul>${c.map((i) => h`<li>${i}</li>`)}</ul>` : h`<ol>${c.map((i) => h`<li>${i}</li>`)}</ol>`));
  const others = articles.filter((x) => x.slug !== a.slug).slice(0, 3);
  const body = h`${pageHero(a.title, '', [['Insights', '/insights']])}
<section class="section"><div class="container prose-grid">
  <article class="prose article"><p class="meta">${fmtDate(a.date)} \u00b7 ${a.read} min read \u00b7 By ${b.name}</p>${blocks}
    <div class="note">This article is general information and does not constitute legal, customs or financial advice.</div></article>
  <aside class="card side-card sticky"><h2 class="h3">Need help sourcing?</h2><p>Our China-based team can support you from supplier search to shipment.</p><a class="btn btn-accent btn-block" href="/request-a-quote">Request a Quote</a>
  <h3 class="h4">More articles</h3><ul class="flist-dark">${others.map((o) => h`<li><a href="/insights/${o.slug}">${o.title}</a></li>`)}</ul></aside>
</div></section>`;
  return layout({ title: a.title, path: `/insights/${a.slug}`, body, desc: a.desc, ogType: 'article', schema: [{ '@context': 'https://schema.org', '@type': 'Article', headline: a.title, description: a.desc, datePublished: a.date, dateModified: a.date, author: { '@type': 'Organization', name: b.name }, publisher: { '@type': 'Organization', name: b.name }, mainEntityOfPage: `${config.siteUrl}/insights/${a.slug}` }] });
}

// ---------------------------------------------------------------- FAQ
function faqPage() {
  const body = h`${pageHero('Frequently Asked Questions', 'Fees, MOQs, samples, shipping, inspection and buyer responsibilities.')}
<section class="section"><div class="container narrow faq-list">
  ${faqList.map((f) => h`<details class="faq"><summary>${f.q}</summary><div class="faq-a"><p>${f.a}</p></div></details>`)}
  <p class="center">Still have a question? <a href="/contact">Contact us</a>.</p>
</div></section>
${ctaBand()}`;
  return layout({ title: 'FAQs', path: '/faqs', body, desc: 'Answers about NEXOVA GLOBAL fees, MOQs, samples, shipping, inspection, payments and buyer responsibilities when sourcing from China.', schema: [{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faqList.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }] });
}

// ---------------------------------------------------------------- CONTACT / QUOTE
function contact(ctx) {
  const body = h`${pageHero('Contact Us', 'Speak with our China-based team about sourcing, inspections, factory visits or exports.')}
<section class="section"><div class="container quote-grid">
  <div><h2 class="h3">Business contact details</h2>${contactDetails()}
  ${b.visitsEmail || b.sourcingEmail || b.salesEmail || b.exportEmail ? h`<h3 class="h4">Departments</h3><ul class="flist-dark">${b.salesEmail ? h`<li>New enquiries: <a href="mailto:${b.salesEmail}">${b.salesEmail}</a></li>` : ''}${b.sourcingEmail ? h`<li>Sourcing: <a href="mailto:${b.sourcingEmail}">${b.sourcingEmail}</a></li>` : ''}${b.exportEmail ? h`<li>Export: <a href="mailto:${b.exportEmail}">${b.exportEmail}</a></li>` : ''}${b.visitsEmail ? h`<li>Factory visits: <a href="mailto:${b.visitsEmail}">${b.visitsEmail}</a></li>` : ''}</ul>` : ''}
  <p class="note">For detailed product enquiries, please use the <a href="/request-a-quote">Request a Quote</a> form.</p></div>
  <div class="form-card">${renderForm('contact', ctx.contact || { csrf: ctx.csrf, ts: ctx.ts })}</div>
</div></section>`;
  return layout({ title: 'Contact Us', path: '/contact', body, desc: 'Contact NEXOVA GLOBAL for China sourcing, supplier verification, factory visits and export coordination.', schema: [{ '@context': 'https://schema.org', '@type': 'ContactPage', name: 'Contact NEXOVA GLOBAL', url: config.siteUrl + '/contact' }] });
}

function quote(ctx) {
  const selectedProduct = (ctx.quote && ctx.quote.values && ctx.quote.values.product) || (ctx.prefill && ctx.prefill.product) || '';
  const catSlug = SLUG_BY_CATEGORY[selectedProduct];
  const bgCls = catSlug ? `qbg-${catSlug}` : (ctx.serviceSlug ? `qbg-svc-${ctx.serviceSlug}` : 'qbg-default');
  const body = h`${pageHero('Request a Quote', 'Share your product requirements and we will respond ' + b.responseTime + '.')}
<section class="section quote-backdrop ${bgCls}" data-quote-backdrop><div class="container quote-grid wide-form">
  <div class="form-card">${renderForm('quote', ctx.quote || { csrf: ctx.csrf, ts: ctx.ts, values: ctx.prefill })}</div>
  <aside class="card side-card sticky"><h2 class="h3">What happens next?</h2>
    <ol class="mini-steps"><li>We review your request and confirm scope and fee model.</li><li>We identify suppliers and compare quotations.</li><li>You receive a clear proposal with options.</li></ol>
    <h3 class="h4">Prefer to talk?</h3>${contactDetails()}</aside>
</div></section>`;
  return layout({ title: 'Request a Quote', path: '/request-a-quote', body, desc: 'Request a sourcing quote from NEXOVA GLOBAL. Share your product, quantity, destination and timeline and receive a response from our China-based team.' });
}

function thankYou(ref) {
  const body = h`<section class="section thanks"><div class="container narrow center">
  <div class="thanks-icon">${icon('check')}</div>
  <h1>Thank you \u2013 we\u2019ve received your request</h1>
  ${ref ? h`<p class="lead-dark">Your reference number is <strong class="ref">${ref}</strong>. Please quote it in any follow-up.</p>` : ''}
  <p>Our team will review your enquiry and respond ${b.responseTime}. A confirmation will be sent to your email if email delivery is enabled.</p>
  <p class="note">We will never ask you to pay to an unverified bank account. Confirm any payment details through our official channels.</p>
  <div class="btn-row center-row">${ref ? h`<a class="btn btn-accent" href="/track-request?ref=${encodeURIComponent(ref)}">Track Request Status</a>` : ''}<a class="btn btn-primary" href="/">Back to home</a><a class="btn btn-ghost-dark" href="/insights">Read our guides</a></div>
</div></section>`;
  return layout({ title: 'Thank You', path: '/thank-you', body, noindex: true, desc: 'Thank you for your enquiry.' });
}

const PUBLIC_STATUS_META = {
  new: { label: 'Request Received', step: 1, desc: 'We have received your request and it is queued for initial review by our sourcing team.' },
  'in-progress': { label: 'Sourcing & Reviewing', step: 2, desc: 'Our team is actively verifying requirements, contacting manufacturers and collecting quotations.' },
  quoted: { label: 'Quotation Ready', step: 3, desc: 'Your quotation or proposal has been prepared. Please check your email or contact our team to confirm next steps.' },
  won: { label: 'Confirmed / Active Order', step: 4, desc: 'Your project is confirmed and moving forward through production, inspection and shipping coordination.' },
  closed: { label: 'Completed / Closed', step: 5, desc: 'This request has been completed and closed. Reach out anytime if you would like to start a new order.' },
};

const TYPE_LABELS = { quote: 'Full Quote Request (RFQ)', quick: 'Quick Enquiry', contact: 'General Contact', visit: 'Factory Visit Request' };
const TRACK_STEPS = ['Received', 'Sourcing', 'Quoted', 'Confirmed', 'Completed'];

function trackRequest({ ref = '', result = null, error = '' } = {}) {
  const meta = result ? (PUBLIC_STATUS_META[result.status] || PUBLIC_STATUS_META.new) : null;
  const body = h`${pageHero('Track Your Request', 'Enter your reference number (for example NG-261215-JKMEK) to check the live status of your enquiry.')}
<section class="section"><div class="container narrow">
  <div class="form-card track-card">
    <form method="get" action="/track-request" class="track-form" novalidate>
      <label for="track-ref">Request / Reference Number</label>
      <div class="track-input-row">
        <input id="track-ref" name="ref" type="text" value="${ref}" placeholder="e.g. NG-261215-JKMEK" maxlength="24" autocomplete="off" spellcheck="false" required>
        <button class="btn btn-accent" type="submit">Check Status</button>
      </div>
      <p class="hint">Your reference number was shown on the confirmation page after submitting your request.</p>
    </form>
    ${error ? h`<p class="track-alert" role="alert">${error}</p>` : ''}
    ${result && meta ? h`
    <div class="track-result" role="status" aria-live="polite">
      <div class="track-head">
        <div>
          <span class="track-eyebrow">Reference Number</span>
          <strong class="track-ref">${result.ref}</strong>
        </div>
        <span class="track-badge track-s-${result.status}">${meta.label}</span>
      </div>
      <ol class="track-steps" aria-label="Request progress">
        ${TRACK_STEPS.map((label, idx) => {
          const num = idx + 1;
          const cls = num < meta.step ? 'done' : num === meta.step ? 'current' : '';
          return h`<li class="${cls}"><span class="track-dot">${num < meta.step ? icon('check') : String(num)}</span><span class="track-step-lbl">${label}</span></li>`;
        })}
      </ol>
      <p class="track-desc">${meta.desc}</p>
      <dl class="track-meta">
        <div><dt>Request Type</dt><dd>${TYPE_LABELS[result.type] || 'Enquiry'}</dd></div>
        <div><dt>Submitted (UTC)</dt><dd>${result.created_at || '—'}</dd></div>
        ${result.product ? h`<div><dt>Product / Topic</dt><dd>${result.product}</dd></div>` : ''}
        ${result.follow_up_date && result.status !== 'closed' ? h`<div><dt>Next Update Target</dt><dd>${result.follow_up_date}</dd></div>` : ''}
      </dl>
      <p class="track-privacy">For your privacy, personal contact details, internal notes and supplier pricing are never displayed on this public page.</p>
    </div>` : ''}
  </div>
  <p class="center track-foot-link">Need help with an existing request? <a href="/contact">Contact our team</a> and include your reference number.</p>
</div></section>`;
  return layout({ title: 'Track Request Status', path: '/track-request', body, noindex: true, desc: 'Check the current status of your NEXOVA GLOBAL sourcing request using your reference number.' });
}

function notFound() {
  const body = h`<section class="section"><div class="container narrow center"><p class="eyebrow dark">Error 404</p><h1>Page not found</h1><p>The page you are looking for may have moved or no longer exists.</p><div class="btn-row center-row"><a class="btn btn-primary" href="/">Go to home</a><a class="btn btn-ghost-dark" href="/contact">Contact us</a></div></div></section>`;
  return layout({ title: 'Page Not Found', path: '/404', body, noindex: true });
}

function serverError() {
  const body = h`<section class="section"><div class="container narrow center"><p class="eyebrow dark">Error 500</p><h1>Something went wrong</h1><p>We could not complete your request. Please try again shortly or contact us directly${b.email ? h` at <a href="mailto:${b.email}">${b.email}</a>` : ''}.</p><a class="btn btn-primary" href="/">Go to home</a></div></section>`;
  return layout({ title: 'Error', path: '/error', body, noindex: true });
}

module.exports = { home, about, servicesIndex, servicePage, productsIndex, productPage, factoryVisits, howItWorks, marketsPage, insights, article, faqPage, contact, quote, thankYou, trackRequest, notFound, serverError };

