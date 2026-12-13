'use strict';
// Smoke test: boots the app on a random port and exercises pages, security headers and forms.
process.env.NODE_ENV = 'development';
const assert = require('assert');
const http = require('http');
const app = require('../server');

const server = http.createServer(app).listen(0, async () => {
  const base = `http://127.0.0.1:${server.address().port}`;
  let fails = 0;
  const ok = (name, cond, extra = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${cond ? '' : extra}`); };
  try {
    const paths = ['/', '/about', '/services', '/products', '/factory-visits', '/how-it-works', '/markets', '/insights', '/faqs', '/contact', '/request-a-quote', '/privacy-policy', '/terms-and-conditions', '/cookie-policy', '/disclaimer', '/sitemap.xml', '/robots.txt', '/admin/login', '/css/style.css', '/js/main.js', '/img/logo.svg'];
    const slugs = [...require('../src/data/services').map((s) => '/services/' + s.slug), ...require('../src/data/products').map((p) => '/products/' + p.slug), ...require('../src/data/articles').map((a) => '/insights/' + a.slug)];
    for (const p of [...paths, ...slugs]) {
      const r = await fetch(base + p);
      ok(`GET ${p} -> ${r.status}`, r.status === 200);
    }
    const nf = await fetch(base + '/nope'); ok('404 page', nf.status === 404);
    const home = await fetch(base + '/');
    const html = await home.text();
    for (const hd of ['content-security-policy', 'x-content-type-options', 'referrer-policy', 'x-frame-options', 'permissions-policy']) ok(`header ${hd}`, !!home.headers.get(hd));
    ok('no x-powered-by', !home.headers.get('x-powered-by'));
    ok('no inline scripts/handlers', !/<script(?![^>]*(src=|application\/ld\+json))/i.test(html) && !/\son\w+=/i.test(html));
    ok('no style attributes', !/\sstyle=/i.test(html));

    // CSRF flow
    const get = await fetch(base + '/contact');
    const cookie = (get.headers.getSetCookie()[0] || '').split(';')[0];
    const page = await get.text();
    const csrf = page.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
    const ts = page.match(/name="_ts" value="([^"]+)"/)[1];
    const form = (o) => new URLSearchParams({ name: 'Test Buyer', email: 'buyer@example.com', details: 'I need 500 suitcases <script>alert(1)</script>', consent: 'on', _csrf: csrf, _ts: ts, website: '', ...o });
    const post = (body, ck = cookie, extra = {}) => fetch(base + '/contact', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: ck, origin: base, ...extra }, body });
    let r = await post(form({ _csrf: 'bad' })); ok('bad CSRF rejected (403)', r.status === 403);
    r = await post(form(), cookie, { origin: 'https://evil.example' }); ok('cross-origin rejected (403)', r.status === 403);
    r = await post(form()); ok('too-fast submission rejected (422)', r.status === 422);
    r = await post(form({ website: 'http://spam' })); ok('honeypot silently ignored', r.status === 303 && r.headers.get('location') === '/thank-you');
    await new Promise((res) => setTimeout(res, 3000));
    r = await post(form({ email: 'not-an-email' })); ok('invalid email -> 422', r.status === 422);
    r = await post(form()); const loc = r.headers.get('location') || '';
    ok('valid submission -> thank-you with ref', r.status === 303 && /^\/thank-you\?ref=NG-\d{6}-[A-Z2-9]{5}$/.test(loc), loc);
    const ty = await (await fetch(base + loc)).text(); ok('thank-you shows ref', ty.includes(loc.split('=')[1]));
    const db = require('../src/db');
    const row = db.prepare('SELECT details FROM inquiries ORDER BY id DESC LIMIT 1').get();
    ok('stored verbatim (output is escaped at render)', row.details.includes('<script>'));
    db.prepare("DELETE FROM inquiries WHERE email = 'buyer@example.com'").run();
    const adm = await fetch(base + '/admin', { redirect: 'manual' }); ok('admin requires login', adm.status === 303);
    const csv = await fetch(base + '/admin/export.csv', { redirect: 'manual' }); ok('admin csv requires login', csv.status === 303);
    const trav = await fetch(base + '/..%2f..%2f.env'); ok('path traversal blocked', trav.status !== 200);
    const env = await fetch(base + '/.env'); ok('.env not served', env.status === 404);
    const data = await fetch(base + '/data/nexova.db'); ok('db not served', data.status === 404);
  } catch (e) { console.error(e); fails++; }
  console.log(fails ? `\n${fails} FAILED` : '\nAll checks passed');
  server.close(); process.exit(fails ? 1 : 0);
});
