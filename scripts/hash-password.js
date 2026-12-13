'use strict';
// Usage: npm run hash-password -- "your new password"   (min 12 chars)
const bcrypt = require('bcryptjs');
const pw = process.argv[2];
if (!pw || pw.length < 12) { console.error('Provide a password of at least 12 characters: npm run hash-password -- "your password"'); process.exit(1); }
console.log('ADMIN_PASSWORD_HASH=' + bcrypt.hashSync(pw, 12));
