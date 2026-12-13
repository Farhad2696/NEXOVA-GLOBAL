'use strict';
const nodemailer = require('nodemailer');
const config = require('./config');

let transport = null;
if (config.smtp.host && config.smtp.from) {
  transport = nodemailer.createTransport({
    host: config.smtp.host, port: config.smtp.port, secure: config.smtp.secure,
    auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000,
  });
}

const oneLine = (s) => String(s || '').replace(/[\r\n]+/g, ' ').slice(0, 200);

async function sendInquiryEmails(row, schemaTitle) {
  if (!transport) return { sent: false };
  const lines = [
    `Reference: ${row.ref}`, `Type: ${schemaTitle}`, `Name: ${row.name}`, `Company: ${row.company || '-'}`, `Email: ${row.email}`,
    `Phone: ${row.phone || '-'}`, `Country/City: ${[row.country, row.city].filter(Boolean).join(' / ') || '-'}`,
    `Product / topic: ${row.product || '-'}`, `Quantity: ${row.quantity || '-'}`, `Budget: ${row.budget || '-'}`, `Timeline: ${row.timeline || '-'}`,
    `Shipping: ${row.shipping || '-'}`, row.extra ? `Extra: ${row.extra}` : '', `Attachment: ${row.file_name || 'none'}`, '', 'Details:', row.details || '-', '', 'Comments:', row.comments || '-',
    '', 'View and manage this enquiry in the admin panel: ' + config.siteUrl + '/admin',
  ].filter((l) => l !== null);
  try {
    await transport.sendMail({
      from: config.smtp.from, to: config.smtp.notifyTo, replyTo: row.email,
      subject: oneLine(`[${row.ref}] New ${schemaTitle}: ${row.name}${row.company ? ' - ' + row.company : ''}`),
      text: lines.join('\n'),
    });
    if (process.env.AUTOREPLY !== 'false') {
      await transport.sendMail({
        from: config.smtp.from, to: row.email,
        subject: `We received your enquiry (${row.ref}) - ${config.brand.name}`,
        text: `Dear ${oneLine(row.name)},\n\nThank you for contacting ${config.brand.name}. We have received your ${schemaTitle.toLowerCase()} and our team will respond ${config.brand.responseTime}.\n\nYour reference number: ${row.ref}\n\nPlease note: we will never ask you to pay to an unverified bank account. Confirm any payment details through our official channels.\n\nBest regards,\n${config.brand.name}\n${config.siteUrl}\n`,
      });
    }
    return { sent: true };
  } catch (e) {
    console.error('Email delivery failed:', e.message);
    return { sent: false };
  }
}

module.exports = { sendInquiryEmails, mailEnabled: !!transport };
