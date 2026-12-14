'use strict';
// Central configuration. Values come from environment variables (.env) so that
// business details can be changed without touching code.
const path = require('path');
const crypto = require('crypto');

try { process.loadEnvFile(path.join(__dirname, '..', '.env')); } catch { /* .env optional */ }

const env = (k, d = '') => (process.env[k] === undefined || process.env[k] === '' ? d : process.env[k]);
const isVercel = Boolean(process.env.VERCEL);
const isProd = env('NODE_ENV') === 'production' || isVercel;

let sessionSecret = env('SESSION_SECRET');
if (!sessionSecret || sessionSecret.length < 32) {
  if (isVercel) {
    sessionSecret = crypto
      .createHash('sha256')
      .update('nexova-vercel|' + (env('SUPABASE_SERVER_PASSWORD') || env('VERCEL_PROJECT_ID') || env('VERCEL_URL') || 'nexova'))
      .digest('hex');
    console.warn('WARN: SESSION_SECRET (min 32 chars) is not set in Vercel Environment Variables; using derived fallback. Add SESSION_SECRET in Vercel Settings -> Environment Variables.');
  } else if (isProd) {
    console.error('FATAL: SESSION_SECRET (min 32 chars) must be set in production. Run "npm run setup".');
    process.exit(1);
  } else {
    sessionSecret = crypto.randomBytes(32).toString('hex');
    console.warn('WARN: SESSION_SECRET not set - using a temporary secret. Run "npm run setup".');
  }
}

const defaultSiteUrl = env('VERCEL_PROJECT_PRODUCTION_URL')
  ? 'https://' + env('VERCEL_PROJECT_PRODUCTION_URL')
  : env('VERCEL_URL')
    ? 'https://' + env('VERCEL_URL')
    : 'http://localhost:3000';
const siteUrl = env('SITE_URL', defaultSiteUrl).replace(/\/+$/, '');

module.exports = {
  isProd,
  port: parseInt(env('PORT', '3000'), 10),
  siteUrl,
  trustProxy: env('TRUST_PROXY', isProd ? '1' : '0'),
  forceHttps: env('FORCE_HTTPS', isProd ? 'true' : 'false') === 'true',
  sessionSecret,
  adminUser: env('ADMIN_USER', 'farhad2696'),
  adminPasswordHash: env('ADMIN_PASSWORD_HASH'),
  dataDir: path.join(__dirname, '..', 'data'),
  uploadMaxBytes: 5 * 1024 * 1024,

  // ---- Public business details (confirm each before launch) ----
  brand: {
    name: 'NEXOVA GLOBAL',
    tagline: 'Your Trusted Gateway to China.',
    legalName: env('LEGAL_NAME'),            // exact registered entity name (English)
    legalNameCn: env('LEGAL_NAME_CN'),       // registered Chinese name
    registration: env('REGISTRATION_INFO'),  // registration / licence info approved for publication
    email: env('CONTACT_EMAIL', 'info@nexovaglobal.com'),
    salesEmail: env('SALES_EMAIL'),
    sourcingEmail: env('SOURCING_EMAIL'),
    visitsEmail: env('VISITS_EMAIL'),
    exportEmail: env('EXPORT_EMAIL'),
    phone: env('CONTACT_PHONE'),             // e.g. +86 000 0000 0000
    whatsapp: env('WHATSAPP_NUMBER').replace(/[^\d]/g, ''), // digits only, intl format
    wechat: env('WECHAT_ID'),
    address: env('ADDRESS'),
    hours: env('WORKING_HOURS', 'Monday - Saturday, 09:00 - 18:00 (China Standard Time, UTC+8)'),
    responseTime: env('RESPONSE_TIME', 'within 1 business day'),
    linkedin: env('LINKEDIN_URL'),
    youtube: env('YOUTUBE_URL'),
    instagram: env('INSTAGRAM_URL'),
    facebook: env('FACEBOOK_URL'),
  },

  // ---- Notifications (optional SMTP) ----
  smtp: {
    host: env('SMTP_HOST'),
    port: parseInt(env('SMTP_PORT', '587'), 10),
    secure: env('SMTP_SECURE', 'false') === 'true',
    user: env('SMTP_USER'),
    pass: env('SMTP_PASS'),
    from: env('SMTP_FROM', env('SMTP_USER')),
    notifyTo: env('NOTIFY_TO', env('CONTACT_EMAIL', 'info@nexovaglobal.com')),
  },

  // ---- Supabase (Database + Storage) ----
  supabase: {
    url: env('SUPABASE_URL').replace(/\/+$/, ''),
    publishableKey: env('SUPABASE_PUBLISHABLE_KEY', env('SUPABASE_ANON_KEY')),
    secretKey: env('SUPABASE_SECRET_KEY', env('SUPABASE_SERVICE_ROLE_KEY')),
    serverEmail: env('SUPABASE_SERVER_EMAIL'),
    serverPassword: env('SUPABASE_SERVER_PASSWORD'),
    bucket: env('SUPABASE_STORAGE_BUCKET', 'inquiry-attachments'),
  },

  // ---- Optional integrations ----
  gaId: /^G-[A-Z0-9]{4,}$/.test(env('GA_MEASUREMENT_ID')) ? env('GA_MEASUREMENT_ID') : '',
  turnstileSiteKey: env('TURNSTILE_SITE_KEY'),
  turnstileSecret: env('TURNSTILE_SECRET_KEY'),
  googleVerification: env('GOOGLE_SITE_VERIFICATION'),
};
