# NEXOVA GLOBAL – Website

Secure, multi-page corporate website for **NEXOVA GLOBAL – Your Trusted Gateway to China**, built from `NEXOVA_GLOBAL_Complete_Website_Brief.docx`.

## Quick start

```powershell
npm install
npm run setup     # creates .env with strong secrets + admin password (shown once)
npm start         # http://localhost:3000
npm test          # automated smoke + security tests
```
Requires Node.js 20.12+.

## Database & Storage (Supabase)

All enquiries, admin sessions, login-attempt lockouts, and uploaded RFQ attachments are stored in **Supabase** (Postgres tables `inquiries`, `sessions`, `login_attempts` with strict Row-Level Security + private Storage bucket `inquiry-attachments`). Set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `SUPABASE_SERVER_EMAIL` + `SUPABASE_SERVER_PASSWORD` (or `SUPABASE_SECRET_KEY`) in `.env` (or Vercel Environment Variables).

## Deploying on Vercel

1. Import the GitHub repository in Vercel (grant repository access if private).
2. Add the environment variables from `.env` (`NODE_ENV=production`, `SITE_URL`, `SESSION_SECRET`, `ADMIN_USER`, `ADMIN_PASSWORD_HASH`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVER_EMAIL`, `SUPABASE_SERVER_PASSWORD`, and any contact/SMTP settings).
3. Deploy — `vercel.json` and `api/index.js` route all dynamic pages and forms while serving `public/` from Vercel's CDN.

## What's included

- **Pages:** Home, About, Services (+12 service landing pages), Products & Industries (+14 category pages), Factory Visits (with booking form), How It Works, Markets We Serve, Insights (7 articles), FAQs, Contact, Request a Quote, Thank-you, Privacy Policy, Terms, Cookie Policy, Disclaimer, 404/500.
- **Lead capture:** RFQ form (all fields from the brief incl. file upload), Contact form, Factory-visit form, Quick enquiry on home. Reference numbers, thank-you page, email notifications + auto-reply (SMTP).
- **Admin panel** (`/admin`): login, search/filter, status workflow, internal notes, secure attachment download, CSV export, delete (privacy).
- **Contact channels:** WhatsApp floating button, click-to-call, WeChat, email, working hours, response time – all driven by `.env` (empty values are hidden).
- **SEO:** unique titles/descriptions, canonical URLs, Open Graph, JSON-LD (Organization, Service, FAQ, HowTo, Article), `sitemap.xml`, `robots.txt`, semantic HTML, fast (no external fonts/frameworks, gzip).
- **Accessibility & responsive:** skip link, ARIA, keyboard nav, focus states, reduced-motion, mobile menu.
- **Privacy:** cookie banner; Google Analytics loads **only after consent** (set `GA_MEASUREMENT_ID`).

## Security

| Area | Measure |
|---|---|
| Transport | HTTPS redirect + HSTS in production |
| Headers | Strict CSP (no inline scripts/styles), `X-Frame-Options`/`frame-ancestors`, nosniff, Referrer-Policy, Permissions-Policy, COOP/CORP |
| Forms | CSRF token (HMAC, cookie-bound) + Origin check, honeypot, signed time-trap, rate limit (10/hour/IP), optional Cloudflare Turnstile |
| Input | Server-side validation & length limits, control-char stripping, auto-escaped output (XSS), parameterised SQL (SQLi) |
| Uploads | 5 MB limit, extension allow-list + magic-byte check, random filenames, stored outside web root, served only to admin as forced download |
| Admin | bcrypt hash, login rate-limit + lockout, DB-backed revocable sessions, HttpOnly/SameSite=Strict cookies, CSRF on all actions, `noindex`, CSV formula-injection protection |
| Data | IPs stored only as salted hash; `.env` and `data/` never served and git-ignored |

## Before going live (from the brief's checklist)

1. Edit `.env`: legal name (English + Chinese), registration info, address, phone, WhatsApp number, WeChat ID, **verified email** (the brief's Yahoo spelling is ambiguous: `NEXOVA Global @ yahoo.com`), social URLs.
2. Set `NODE_ENV=production`, `SITE_URL=https://yourdomain`, `TRUST_PROXY=1`, and configure SMTP so enquiries are emailed.
3. Serve behind HTTPS (nginx/Caddy/Cloudflare or a Node host). Run with a process manager (pm2/systemd). Back up the `data/` folder (database + uploads) regularly.
4. Replace the illustrations with real, permissioned photos (factories, inspections, team) – none were invented. Add testimonials/team only with permission.
5. Have a lawyer review Privacy, Terms, Cookie and Disclaimer pages (templates written to match section 10–11 of the brief).
6. Add Google Search Console + submit `/sitemap.xml`; convert `public/img/og-image.svg` to a 1200×630 PNG for social sharing previews.

## Project structure

```
api/index.js         Vercel serverless entry point
vercel.json          Vercel rewrite configuration
server.js            Express app, routes, form handling
src/config.js        Settings from .env
src/db.js            Supabase Postgres + Storage repository (with offline fallback)
src/security.js      CSRF, time-trap, upload checks, Turnstile
src/forms.js         Form schemas, validation, rendering
src/admin.js         Admin panel
src/views/           Layout, pages, legal pages (auto-escaping templates)
src/data/            Services, products, markets, FAQs, articles (edit content here)
public/              CSS, JS, images
```
