// Ephemeral signing key, generated per test run; no default production credential.
process.env.JWT_SECRET = require('node:crypto').randomBytes(48).toString('base64url');
