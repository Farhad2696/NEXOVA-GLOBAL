'use strict';
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const multer = require('multer');
const rateLimit = require('express-rate-limit');

const config = require('./src/config');
const db = require('./src/db');
const sec = require('./src/security');
const { SCHEMAS, validate } = require('./src/forms');
const { sendInquiryEmails } = require('./src/mailer');
const pages = require('./src/views/pages');
const legal = require('./src/views/legal');
const adminRouter = require('./src/admin');
const services = require('./src/data/services');
const products = require('./src/data/products');
const articles = require('./src/data/articles');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', /^\d+$/.test(config.trustProxy) ? parseInt(config.trustProxy, 10) : config.trustProxy === 'true' ? true : false);
app.set('etag', false);

// ---------- HTTPS enforcement ----------
if (config.forceHttps) {
  app.use((req, res, next) => {
    if (req.secure) return next();
    const host = req.get('host');
    if (!host || !/^[a-z0-9.\-:]+$/i.test(host)) return res.sendStatus(400);
    res.redirect(308, `https://${host}${req.originalUrl}`);
  });
}

// ---------- Security headers ----------
const script = ["'self'"]; const connect = ["'self'"]; const frame = ["https://lottie.host"]; const img = ["'self'", 'data:'];
if (config.gaId) { script.push('https://www.googletagmanager.com'); connect.push('https://*.google-analytics.com', 'https://*.analytics.google.com', 'https://*.googletagmanager.com'); img.push('https://*.google-analytics.com', 'https://*.googletagmanager.com'); }
if (config.turnstileSiteKey) { script.push('https://challenges.cloudflare.com'); frame.push('https://challenges.cloudflare.com'); }
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"], scriptSrc: script, styleSrc: ["'self'"], imgSrc: img, fontSrc: ["'self'"], connectSrc: connect,
      frameSrc: frame, objectSrc: ["'none'"], baseUri: ["'self'"], formAction: ["'self'"], frameAncestors: ["'none'"],
      ...(config.isProd ? { upgradeInsecureRequests: [] } : {}),
    },
  },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  hsts: config.isProd ? { maxAge: 31536000, includeSubDomains: true, preload: false } : false,
  crossOriginEmbedderPolicy: false,
  crossOriginOpenerPolicy: { policy: 'same-origin' },
  crossOriginResourcePolicy: { policy: 'same-origin' },
}));
app.use((req, res, next) => {
  res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()');
  next();
});
app.use(compression());

// ---------- Static assets ----------
app.use(express.static(path.join(__dirname, 'public'), {
  maxAge: config.isProd ? '7d' : 0, index: false, dotfiles: 'ignore',
  setHeaders: (res, p) => { if (/\.(html?)$/.test(p)) res.set('Cache-Control', 'no-cache'); },
}));

// ---------- Parsers (small limits) ----------
app.use((req, res, next) => {
  req.cookies = sec.parseCookies(req);
  res.locals.theme = req.cookies.ng_theme === 'light' ? 'light' : 'dark';
  next();
});
app.use(express.urlencoded({ extended: false, limit: '64kb', parameterLimit: 100 }));

const sendHtml = (res, html, { form = false, status = 200 } = {}) => {
  const theme = res.locals && res.locals.theme === 'light' ? 'light' : 'dark';
  const out = typeof html === 'string'
    ? html.replace('<html lang="en" data-theme="dark">', `<html lang="en" data-theme="${theme}">`)
    : html;
  res.status(status).set('Content-Type', 'text/html; charset=utf-8');
  res.set('Cache-Control', form ? 'no-store' : 'public, max-age=0, must-revalidate');
  res.send(out);
};
const formCtx = (req, res) => ({ csrf: sec.csrfToken(req, res), ts: sec.issueTs() });
const page = (fn, { form = false } = {}) => (req, res) => sendHtml(res, fn(form ? formCtx(req, res) : {}, req), { form });

// ---------- Public pages ----------
app.get('/', page(pages.home, { form: true }));
app.get('/about', page(pages.about));
app.get('/services', page(pages.servicesIndex));
app.get('/services/:slug', (req, res, next) => { const s = services.find((x) => x.slug === req.params.slug); return s ? sendHtml(res, pages.servicePage(s)) : next(); });
app.get('/products', page(pages.productsIndex));
app.get('/products/:slug', (req, res, next) => { const p = products.find((x) => x.slug === req.params.slug); return p ? sendHtml(res, pages.productPage(p)) : next(); });
app.get('/factory-visits', page(pages.factoryVisits, { form: true }));
app.get('/how-it-works', page(pages.howItWorks));
app.get('/markets', page(pages.marketsPage));
app.get('/insights', page(pages.insights));
app.get('/insights/:slug', (req, res, next) => { const a = articles.find((x) => x.slug === req.params.slug); return a ? sendHtml(res, pages.article(a)) : next(); });
app.get('/faqs', page(pages.faqPage));
app.get('/contact', page(pages.contact, { form: true }));
app.get('/request-a-quote', (req, res) => {
  const prefill = {};
  if (typeof req.query.category === 'string' && SCHEMAS.quote.fields.find((f) => f.name === 'product').options.includes(req.query.category)) prefill.product = req.query.category;
  const svc = services.find((s) => s.slug === req.query.service);
  if (svc) prefill.comments = `Service of interest: ${svc.title}`;
  sendHtml(res, pages.quote({ ...formCtx(req, res), prefill, serviceSlug: svc ? svc.slug : '' }), { form: true });
});
app.get('/privacy-policy', (req, res) => sendHtml(res, legal.privacy()));
app.get('/terms-and-conditions', (req, res) => sendHtml(res, legal.terms()));
app.get('/cookie-policy', (req, res) => sendHtml(res, legal.cookies()));
app.get('/disclaimer', (req, res) => sendHtml(res, legal.disclaimer()));
app.get('/thank-you', (req, res) => {
  const ref = typeof req.query.ref === 'string' && /^NG-\d{6}-[A-Z2-9]{5}$/.test(req.query.ref) ? req.query.ref : '';
  sendHtml(res, pages.thankYou(ref));
});

const trackLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 40, standardHeaders: true, legacyHeaders: false,
  handler: (req, res) => sendHtml(res, pages.trackRequest({ error: 'Too many status checks. Please wait a few minutes and try again.' }), { status: 429 }),
});

app.get('/track-request', trackLimiter, async (req, res, next) => {
  try {
    const rawRef = typeof req.query.ref === 'string' ? req.query.ref.trim().toUpperCase() : '';
    if (!rawRef) return sendHtml(res, pages.trackRequest({}));
    if (!/^NG-\d{6}-[A-Z0-9]{5}$/.test(rawRef)) {
      return sendHtml(res, pages.trackRequest({ ref: rawRef, error: 'Please enter a valid reference number in the format NG-YYMMDD-XXXXX.' }), { status: 400 });
    }
    const result = await db.getInquiryPublicStatus(rawRef);
    if (!result) {
      return sendHtml(res, pages.trackRequest({ ref: rawRef, error: 'No matching request was found for that reference number. Please double-check the number and try again.' }), { status: 404 });
    }
    sendHtml(res, pages.trackRequest({ ref: rawRef, result }));
  } catch (err) {
    next(err);
  }
});

// ---------- robots / sitemap ----------
app.get('/robots.txt', (req, res) => {
  res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /thank-you\nDisallow: /track-request\n\nSitemap: ${config.siteUrl}/sitemap.xml\n`);
});
app.get('/sitemap.xml', (req, res) => {
  const urls = ['/', '/about', '/services', '/products', '/factory-visits', '/how-it-works', '/markets', '/insights', '/faqs', '/contact', '/request-a-quote',
    ...services.map((s) => `/services/${s.slug}`), ...products.map((p) => `/products/${p.slug}`), ...articles.map((a) => `/insights/${a.slug}`),
    '/privacy-policy', '/terms-and-conditions', '/cookie-policy', '/disclaimer'];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${config.siteUrl}${u === '/' ? '/' : u}</loc></url>`).join('\n')}\n</urlset>\n`;
  res.type('application/xml').send(xml);
});
app.get('/.well-known/security.txt', (req, res) => {
  res.type('text/plain').send(`Contact: mailto:${config.brand.email}\nExpires: 2027-12-31T00:00:00.000Z\nPreferred-Languages: en\nCanonical: ${config.siteUrl}/.well-known/security.txt\n`);
});

// ---------- Form handling ----------
const formLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false,
  handler: (req, res) => sendHtml(res, pages.serverError(), { status: 429 }),
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.uploadMaxBytes, files: 1, fields: 40, fieldSize: 16 * 1024, parts: 50 },
});
const uploadSingle = upload.single('attachment');

const PAGE_FOR = { quick: 'home', contact: 'contact', visit: 'factoryVisits', quote: 'quote' };
function rerender(req, res, type, state, status = 422) {
  const ctx = { ...formCtx(req, res) };
  ctx[type] = { ...ctx, ...state };
  const fn = pages[PAGE_FOR[type]];
  sendHtml(res, fn(ctx), { form: true, status });
}

const DB_COLS = ['name', 'company', 'email', 'phone', 'country', 'city', 'product', 'details', 'quantity', 'budget', 'timeline', 'shipping', 'comments'];

function formRoute(type) {
  const schema = SCHEMAS[type];
  const handler = async (req, res) => {
    req.body = req.body || {};
    if (!sec.sameOrigin(req) || !sec.verifyCsrf(req)) {
      return rerender(req, res, type, { values: validate(type, req.body).values, errors: {}, formError: 'Your session has expired or the request could not be verified. Please try submitting again.' }, 403);
    }
    // Honeypot: bots fill hidden fields. Pretend success, store nothing.
    if (typeof req.body.website === 'string' && req.body.website.trim() !== '') return res.redirect(303, '/thank-you');
    const { values, errors, ok } = validate(type, req.body);
    if (!sec.checkTs(req.body._ts)) {
      return rerender(req, res, type, { values, errors, formError: 'That was submitted too quickly or the form expired. Please check your details and submit again.' });
    }
    if (!(await sec.verifyTurnstile(req.body['cf-turnstile-response'], req.ip))) {
      return rerender(req, res, type, { values, errors, formError: 'Spam check failed. Please try again.' });
    }
    // File validation
    let fileInfo = null;
    if (req.file) {
      const ext = sec.checkUpload(req.file);
      if (!ext) errors.attachment = 'Unsupported or invalid file. Allowed: PDF, JPG, PNG, WebP, DOC(X), XLS(X).';
      else fileInfo = { ext, name: req.file.originalname.replace(/[^\w.\- ]/g, '_').slice(0, 120), size: req.file.size, buf: req.file.buffer };
    }
    if (!ok || errors.attachment) return rerender(req, res, type, { values, errors });

    const row = {};
    for (const f of schema.fields) if (f.col) row[f.col] = values[f.name] || null;
    const extra = {};
    for (const f of schema.fields) if (!f.col && f.type === 'checkboxes' && values[f.name].length) extra[f.name] = values[f.name];
    row.extra = Object.keys(extra).length ? JSON.stringify(extra) : null;

    let stored = null;
    if (fileInfo) {
      stored = crypto.randomBytes(16).toString('hex') + '.' + fileInfo.ext;
      await db.uploadAttachment(stored, fileInfo.buf, fileInfo.ext);
    }
    let ref = null;
    try {
      for (let i = 0; i < 5 && !ref; i++) {
        const candidate = sec.makeRef();
        try {
          const payload = {
            ref: candidate,
            type,
            ...Object.fromEntries(DB_COLS.map((c) => [c, row[c] ?? null])),
            extra: row.extra,
            file_name: fileInfo ? fileInfo.name : null,
            file_stored: stored,
            file_size: fileInfo ? fileInfo.size : null,
            ip_hash: sec.ipHash(req),
          };
          await db.insertInquiry(payload);
          ref = candidate;
        } catch (e) { if (e.code !== 'UNIQUE' && !/UNIQUE/i.test(String(e.message))) throw e; }
      }
      if (!ref) throw new Error('Could not allocate reference');
    } catch (e) {
      if (stored) await db.deleteAttachment(stored).catch(() => {});
      throw e;
    }
    // Email is best-effort and must never block the visitor
    sendInquiryEmails({ ...row, ref, file_name: fileInfo && fileInfo.name }, schema.title).catch(() => {});
    res.redirect(303, `/thank-you?ref=${ref}`);
  };
  const chain = [formLimiter];
  if (schema.file) {
    chain.push((req, res, next) => uploadSingle(req, res, (err) => {
      if (!err) return next();
      const msg = err.code === 'LIMIT_FILE_SIZE' ? 'The uploaded file is larger than 5 MB.' : 'The submission could not be processed.';
      req.body = req.body || {};
      return rerender(req, res, type, { values: validate(type, req.body || {}).values, errors: err.code === 'LIMIT_FILE_SIZE' ? { attachment: msg } : {}, formError: err.code === 'LIMIT_FILE_SIZE' ? null : msg }, 400);
    }));
  }
  chain.push((req, res, next) => Promise.resolve(handler(req, res)).catch(next));
  app.post(schema.path, ...chain);
}
['quick', 'contact', 'visit', 'quote'].forEach(formRoute);

// ---------- Admin ----------
app.use('/admin', adminRouter);

// ---------- 404 & errors ----------
app.use((req, res) => sendHtml(res, pages.notFound(), { status: 404 }));
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return;
  if (err.type === 'entity.too.large') return res.status(413).send('Payload too large');
  sendHtml(res, pages.serverError(), { status: 500 });
});

if (require.main === module) {
  app.listen(config.port, () => console.log(`NEXOVA GLOBAL website running on ${config.siteUrl.startsWith('http://localhost') ? `http://localhost:${config.port}` : config.siteUrl} (port ${config.port}, ${config.isProd ? 'production' : 'development'})`));
}
module.exports = app;
