'use strict';
// Creates a .env file with strong random secrets and an admin password (shown once).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath)) {
  console.log('.env already exists - not overwritten. Use "npm run hash-password" to change the admin password.');
  process.exit(0);
}
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
let password = ''; for (const b of crypto.randomBytes(18)) password += alphabet[b % alphabet.length];
const hash = bcrypt.hashSync(password, 12);
const example = fs.readFileSync(path.join(__dirname, '..', '.env.example'), 'utf8');
const out = example
  .replace(/^SESSION_SECRET=.*$/m, 'SESSION_SECRET=' + crypto.randomBytes(48).toString('hex'))
  // '$' must be escaped in .env? Node's parser keeps it literal, bcrypt hashes are safe unquoted.
  .replace(/^ADMIN_PASSWORD_HASH=.*$/m, 'ADMIN_PASSWORD_HASH=' + hash);
fs.writeFileSync(envPath, out, { mode: 0o600 });
console.log('Created .env');
console.log('\n  Admin URL:      /admin');
console.log('  Admin user:     admin');
console.log('  Admin password: ' + password);
console.log('\nSave this password now - it is not stored anywhere in plain text.');
console.log('Then edit .env to add your real business details.');
