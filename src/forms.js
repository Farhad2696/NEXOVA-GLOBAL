'use strict';
const { h, raw, icon } = require('./views/html');
const products = require('./data/products');
const config = require('./config');

const COUNTRIES = ['United States', 'Canada', 'United Kingdom', 'Ireland', 'Germany', 'France', 'Italy', 'Spain', 'Netherlands', 'Belgium', 'Luxembourg', 'Switzerland', 'Austria', 'Sweden', 'Norway', 'Denmark', 'Finland', 'Poland', 'Portugal', 'Greece', 'Czechia', 'Australia', 'New Zealand'];
const CATEGORY_OPTIONS = products.map((p) => p.title);
const SLUG_BY_CATEGORY = Object.fromEntries(products.map((p) => [p.title, p.slug]));
const SHIPPING = ['Not sure yet', 'Sea freight - FCL', 'Sea freight - LCL', 'Air freight', 'Express courier'];
const TOPICS = ['General enquiry', 'Product sourcing', 'Supplier verification', 'Quality inspection', 'Export / shipping', 'Factory visit / tours', 'Partnership', 'Other'];

const consent = { name: 'consent', type: 'checkbox', required: true, label: 'I agree to be contacted about my enquiry and I have read the <a href="/privacy-policy" target="_blank" rel="noopener">Privacy Policy</a>.', rawLabel: true };

const SCHEMAS = {
  quote: {
    title: 'Request a Quote', path: '/request-a-quote', file: true,
    fields: [
      { name: 'name', col: 'name', label: 'Full name', type: 'text', required: true, max: 100, autocomplete: 'name' },
      { name: 'company', col: 'company', label: 'Business / company name', type: 'text', required: true, max: 150, autocomplete: 'organization' },
      { name: 'email', col: 'email', label: 'Business email', type: 'email', required: true, max: 254, autocomplete: 'email' },
      { name: 'phone', col: 'phone', label: 'Phone / WhatsApp', type: 'tel', required: true, max: 30, autocomplete: 'tel', hint: 'Include country code, e.g. +1 555 000 0000' },
      { name: 'country', col: 'country', label: 'Country', type: 'text', required: true, max: 80, list: COUNTRIES, autocomplete: 'country-name' },
      { name: 'city', col: 'city', label: 'Destination city', type: 'text', required: true, max: 80 },
      { name: 'product', col: 'product', label: 'Product name or category', type: 'select', required: true, options: CATEGORY_OPTIONS, wide: true },
      { name: 'details', col: 'details', label: 'Product description and specifications', type: 'textarea', required: true, max: 4000, rows: 6, wide: true, hint: 'Materials, size, colour, features, certifications, packaging, branding, reference links.' },
      { name: 'quantity', col: 'quantity', label: 'Estimated order quantity', type: 'text', required: true, max: 60, hint: 'e.g. 1,000 pcs or 2 x 40ft containers' },
      { name: 'budget', col: 'budget', label: 'Target budget or unit price (optional)', type: 'text', max: 80 },
      { name: 'timeline', col: 'timeline', label: 'Required delivery timeline', type: 'text', required: true, max: 80, hint: 'e.g. within 60 days, by March' },
      { name: 'shipping', col: 'shipping', label: 'Preferred shipping method (if known)', type: 'select', options: SHIPPING },
      { name: 'attachment', type: 'file', label: 'Upload product image, drawing or specification file', wide: true, hint: 'PDF, JPG, PNG, WebP, DOC(X) or XLS(X). Maximum 5 MB.' },
      { name: 'comments', col: 'comments', label: 'Additional comments', type: 'textarea', max: 2000, rows: 3, wide: true },
      consent,
    ],
  },
  quick: {
    title: 'Quick Enquiry', path: '/enquiry', dbType: 'quote',
    fields: [
      { name: 'name', col: 'name', label: 'Full name', type: 'text', required: true, max: 100, autocomplete: 'name' },
      { name: 'email', col: 'email', label: 'Business email', type: 'email', required: true, max: 254, autocomplete: 'email' },
      { name: 'company', col: 'company', label: 'Company', type: 'text', max: 150, autocomplete: 'organization' },
      { name: 'phone', col: 'phone', label: 'Phone / WhatsApp (optional)', type: 'tel', max: 30, autocomplete: 'tel' },
      { name: 'product', col: 'product', label: 'Product category', type: 'select', required: true, options: CATEGORY_OPTIONS, wide: true },
      { name: 'details', col: 'details', label: 'What are you looking to source?', type: 'textarea', required: true, max: 4000, rows: 4, wide: true },
      consent,
    ],
  },
  contact: {
    title: 'Contact Us', path: '/contact',
    fields: [
      { name: 'name', col: 'name', label: 'Full name', type: 'text', required: true, max: 100, autocomplete: 'name' },
      { name: 'company', col: 'company', label: 'Company', type: 'text', max: 150, autocomplete: 'organization' },
      { name: 'email', col: 'email', label: 'Email', type: 'email', required: true, max: 254, autocomplete: 'email' },
      { name: 'phone', col: 'phone', label: 'Phone / WhatsApp (optional)', type: 'tel', max: 30, autocomplete: 'tel' },
      { name: 'country', col: 'country', label: 'Country', type: 'text', max: 80, list: COUNTRIES, autocomplete: 'country-name' },
      { name: 'product', col: 'product', label: 'Topic', type: 'select', options: TOPICS },
      { name: 'details', col: 'details', label: 'Message', type: 'textarea', required: true, max: 4000, rows: 6, wide: true },
      consent,
    ],
  },
  visit: {
    title: 'Factory Visit Booking', path: '/factory-visits',
    fields: [
      { name: 'name', col: 'name', label: 'Full name', type: 'text', required: true, max: 100, autocomplete: 'name' },
      { name: 'company', col: 'company', label: 'Company', type: 'text', required: true, max: 150, autocomplete: 'organization' },
      { name: 'email', col: 'email', label: 'Business email', type: 'email', required: true, max: 254, autocomplete: 'email' },
      { name: 'phone', col: 'phone', label: 'Phone / WhatsApp', type: 'tel', required: true, max: 30, autocomplete: 'tel' },
      { name: 'country', col: 'country', label: 'Country', type: 'text', required: true, max: 80, list: COUNTRIES, autocomplete: 'country-name' },
      { name: 'quantity', col: 'quantity', label: 'Number of visitors', type: 'text', required: true, max: 20 },
      { name: 'product', col: 'product', label: 'Products / industries of interest', type: 'text', required: true, max: 200, wide: true },
      { name: 'city', col: 'city', label: 'Cities / markets to visit', type: 'text', max: 150, hint: 'e.g. Guangzhou, Shenzhen, Yiwu, Canton Fair' },
      { name: 'timeline', col: 'timeline', label: 'Preferred travel date', type: 'date', required: true, max: 40, hint: 'Select your preferred arrival date from the calendar.' },
      { name: 'support', type: 'checkboxes', label: 'Support needed', options: ['English-Chinese interpretation', 'Airport pickup', 'Hotel / residence booking', 'Halal food arrangements', 'Local transport', 'Supplier meeting arrangements', 'Trade fair / market assistance', 'Itinerary planning'], wide: true },
      { name: 'details', col: 'details', label: 'Goals and anything else we should know', type: 'textarea', max: 3000, rows: 5, wide: true },
      consent,
    ],
  },
};

const CTRL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const clean = (v, multiline) => {
  let s = typeof v === 'string' ? v.normalize('NFC').replace(/\r\n?/g, '\n').replace(CTRL, '').trim() : '';
  if (!multiline) s = s.replace(/\s+/g, ' ');
  return s;
};

function validate(type, body) {
  const schema = SCHEMAS[type];
  const values = {}; const errors = {};
  for (const f of schema.fields) {
    if (f.type === 'file') continue;
    if (f.type === 'checkbox') {
      values[f.name] = body[f.name] === 'on' || body[f.name] === 'true' ? 'yes' : '';
      if (f.required && !values[f.name]) errors[f.name] = 'Please tick this box to continue.';
      continue;
    }
    if (f.type === 'checkboxes') {
      const arr = [].concat(body[f.name] || []).filter((x) => f.options.includes(x));
      values[f.name] = arr;
      continue;
    }
    const v = clean(body[f.name], f.type === 'textarea');
    values[f.name] = v;
    if (!v) { if (f.required) errors[f.name] = 'This field is required.'; continue; }
    if (f.max && v.length > f.max) errors[f.name] = `Please use ${f.max} characters or fewer.`;
    else if (f.type === 'email' && !/^[^\s@<>()[\]\\,;:"]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/.test(v)) errors[f.name] = 'Please enter a valid email address.';
    else if (f.type === 'tel' && !/^\+?[\d\s().-]{6,30}$/.test(v)) errors[f.name] = 'Please enter a valid phone number.';
    else if (f.type === 'select' && !f.options.includes(v)) errors[f.name] = 'Please choose one of the options.';
  }
  return { values, errors, ok: Object.keys(errors).length === 0 };
}

function renderField(f, values, errors) {
  const id = 'f-' + f.name;
  const err = errors[f.name];
  const val = values[f.name] ?? '';
  const describedBy = [f.hint ? id + '-hint' : '', err ? id + '-err' : ''].filter(Boolean).join(' ');
  const common = `id="${id}" name="${f.name}"${f.required ? ' required' : ''}${err ? ' aria-invalid="true"' : ''}${describedBy ? ` aria-describedby="${describedBy}"` : ''}`;
  const label = h`<label for="${id}">${f.label}${f.required ? h` <span class="req" aria-hidden="true">*</span>` : ''}</label>`;
  let control;
  switch (f.type) {
    case 'textarea':
      control = h`<textarea ${raw(common)} rows="${f.rows || 4}" maxlength="${f.max}">${val}</textarea>`; break;
    case 'select':
      control = h`<select ${raw(common)}>${f.required ? h`<option value="">Select...</option>` : h`<option value="">Select (optional)</option>`}${f.options.map((o) => h`<option value="${o}"${SLUG_BY_CATEGORY[o] ? raw(` data-cat-slug="${SLUG_BY_CATEGORY[o]}"`) : ''}${val === o ? raw(' selected') : ''}>${o}</option>`)}</select>`; break;
    case 'file':
      control = h`<input type="file" id="${id}" name="${f.name}" accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx"${describedBy ? raw(` aria-describedby="${describedBy}"`) : ''}>`; break;
    case 'checkbox':
      return h`<div class="field field-check wide${err ? ' has-error' : ''}"><label class="check"><input type="checkbox" id="${id}" name="${f.name}" value="on"${val ? raw(' checked') : ''} required${err ? raw(' aria-invalid="true"') : ''}${err ? raw(` aria-describedby="${id}-err"`) : ''}><span>${f.rawLabel ? raw(f.label) : f.label} <span class="req" aria-hidden="true">*</span></span></label>${err ? h`<p class="err" id="${id}-err" role="alert">${err}</p>` : ''}</div>`;
    case 'checkboxes':
      return h`<fieldset class="field wide checks"><legend>${f.label}</legend>${f.options.map((o) => h`<label class="check"><input type="checkbox" name="${f.name}" value="${o}"${(val || []).includes(o) ? raw(' checked') : ''}><span>${o}</span></label>`)}</fieldset>`;
    default:
      control = h`<input type="${f.type}" ${raw(common)} value="${val}" maxlength="${f.max}"${f.autocomplete ? raw(` autocomplete="${f.autocomplete}"`) : ''}${f.list ? raw(` list="${id}-list"`) : ''}>${f.list ? h`<datalist id="${id}-list">${f.list.map((o) => h`<option value="${o}"></option>`)}</datalist>` : ''}`;
  }
  return h`<div class="field${f.wide ? ' wide' : ''}${err ? ' has-error' : ''}">${label}${control}${f.hint ? h`<p class="hint" id="${id}-hint">${f.hint}</p>` : ''}${err ? h`<p class="err" id="${id}-err" role="alert">${err}</p>` : ''}</div>`;
}

/** ctx: { values, errors, csrf, ts, formError } */
function renderForm(type, ctx = {}) {
  const schema = SCHEMAS[type];
  const values = ctx.values || {}; const errors = ctx.errors || {};
  return h`<form class="form" method="post" action="${schema.path}" ${schema.file ? raw('enctype="multipart/form-data"') : ''} novalidate data-form="${type}">
    ${ctx.formError ? h`<div class="alert alert-error" role="alert">${ctx.formError}</div>` : ''}
    ${Object.keys(errors).length && !ctx.formError ? h`<div class="alert alert-error" role="alert">Please correct the highlighted fields below.</div>` : ''}
    <input type="hidden" name="_csrf" value="${ctx.csrf || ''}">
    <input type="hidden" name="_ts" value="${ctx.ts || ''}">
    <div class="hp" aria-hidden="true"><label for="website-${type}">Leave this field empty</label><input type="text" id="website-${type}" name="website" tabindex="-1" autocomplete="off"></div>
    <div class="form-grid">${schema.fields.map((f) => renderField(f, values, errors))}</div>
    ${config.turnstileSiteKey ? h`<div class="cf-turnstile" data-sitekey="${config.turnstileSiteKey}"></div>` : ''}
    <div class="form-actions">
      <button class="btn btn-accent btn-lg" type="submit">${icon('lock')} Submit securely</button>
      <p class="hint">${icon('shield')} Your details are sent over an encrypted connection and used only to respond to your enquiry. We aim to reply ${config.brand.responseTime}.</p>
    </div>
  </form>`;
}

module.exports = { SCHEMAS, validate, renderForm, COUNTRIES, SLUG_BY_CATEGORY };
