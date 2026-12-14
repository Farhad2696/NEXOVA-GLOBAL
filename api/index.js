'use strict';
let handler;
let bootError = null;
try {
  handler = require('../server');
} catch (err) {
  bootError = err;
  console.error('Server initialization failed:', err);
}

module.exports = (req, res) => {
  if (bootError) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Server configuration error. Check Vercel Runtime Logs and Environment Variables.');
    return;
  }
  return handler(req, res);
};
