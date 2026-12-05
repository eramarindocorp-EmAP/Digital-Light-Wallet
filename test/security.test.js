'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const auth = require('../lib/auth');

const ENV_KEYS = ['DLW_ACCESS_PASSWORD', 'DLW_SESSION_SECRET', 'DLW_USERS_JSON', 'APPS_SCRIPT_URL', 'DLW_API_SECRET'];
const originalEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
function setEnv(values = {}) {
  for (const key of ENV_KEYS) {
    if (Object.hasOwn(values, key)) process.env[key] = values[key];
    else delete process.env[key];
  }
}
function responseMock() {
  return {
    headers: {}, statusCode: 200, body: null,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
  };
}
function signedSession(secret, payload) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${signature}`;
}
function sameOriginHeaders(extra = {}) {
  return { origin: 'https://wallet.example.com', host: 'wallet.example.com', 'x-forwarded-proto': 'https', ...extra };
}

test.after(() => {
  for (const key of ENV_KEYS) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
});

test('auth configuration requires a long password and session secret', () => {
  setEnv();
  assert.equal(auth.authConfig().ready, false);
  setEnv({ DLW_ACCESS_PASSWORD: 'correct-horse-battery-staple', DLW_SESSION_SECRET: 's'.repeat(64) });
  assert.equal(auth.authConfig().ready, true);
});

test('password comparison accepts the correct password and rejects other values', () => {
  assert.equal(auth.passwordMatches('my-strong-password', 'my-strong-password'), true);
  assert.equal(auth.passwordMatches('wrong-password', 'my-strong-password'), false);
});

test('session cookie signature, issuer, and expiry are verified', () => {
  const secret = 'k'.repeat(64);
  const token = auth.createSession(secret);
  const req = { headers: { cookie: `dlw_session=${encodeURIComponent(token)}` } };
  assert.equal(auth.verifySession(req, secret), true);
  assert.equal(auth.verifySession(req, 'z'.repeat(64)), false);
  const expired = signedSession(secret, { iss: 'digital-light-wallet', iat: 1, exp: 2 });
  assert.equal(auth.verifySession({ headers: { cookie: `dlw_session=${expired}` } }, secret), false);
});

test('same-origin policy requires exact matching origin and host', () => {
  assert.equal(auth.isSameOrigin({ headers: sameOriginHeaders() }), true);
  assert.equal(auth.isSameOrigin({ headers: sameOriginHeaders({ origin: 'https://attacker.example' }) }), false);
  assert.equal(auth.isSameOrigin({ headers: { host: 'wallet.example.com' } }), false);
});

test('login endpoint issues HttpOnly, SameSite=Strict, Secure session cookie', () => {
  setEnv({ DLW_ACCESS_PASSWORD: 'wallet-password-12345', DLW_SESSION_SECRET: 's'.repeat(64) });
  const handler = require('../api/login');
  const res = responseMock();
  handler({ method: 'POST', headers: sameOriginHeaders(), body: { password: 'wallet-password-12345' } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.authenticated, true);
  assert.match(res.headers['set-cookie'], /HttpOnly/);
  assert.match(res.headers['set-cookie'], /SameSite=Strict/);
  assert.match(res.headers['set-cookie'], /Secure/);
});

test('login endpoint denies bad password and cross-origin requests', () => {
  setEnv({ DLW_ACCESS_PASSWORD: 'wallet-password-12345', DLW_SESSION_SECRET: 's'.repeat(64) });
  const handler = require('../api/login');
  const badPassword = responseMock();
  handler({ method: 'POST', headers: sameOriginHeaders(), body: { password: 'incorrect' } }, badPassword);
  assert.equal(badPassword.statusCode, 401);
  const crossOrigin = responseMock();
  handler({ method: 'POST', headers: sameOriginHeaders({ origin: 'https://attacker.example' }), body: { password: 'wallet-password-12345' } }, crossOrigin);
  assert.equal(crossOrigin.statusCode, 403);
});

test('wallet proxy refuses unauthenticated requests and reports missing cloud backend', async () => {
  setEnv({ DLW_ACCESS_PASSWORD: 'wallet-password-12345', DLW_SESSION_SECRET: 's'.repeat(64) });
  const handler = require('../api/wallet');
  const denied = responseMock();
  await handler({ method: 'GET', query: { action: 'health' }, headers: sameOriginHeaders() }, denied);
  assert.equal(denied.statusCode, 401);

  const token = auth.createSession('s'.repeat(64));
  const allowed = responseMock();
  await handler({ method: 'GET', query: { action: 'health' }, headers: sameOriginHeaders({ cookie: `dlw_session=${token}` }) }, allowed);
  assert.equal(allowed.statusCode, 200);
  assert.equal(allowed.body.configured, false);
});

test('logout endpoint clears session cookie only for same-origin POST', () => {
  const handler = require('../api/logout');
  const denied = responseMock();
  handler({ method: 'POST', headers: sameOriginHeaders({ origin: 'https://attacker.example' }) }, denied);
  assert.equal(denied.statusCode, 403);
  const ok = responseMock();
  handler({ method: 'POST', headers: sameOriginHeaders() }, ok);
  assert.equal(ok.statusCode, 200);
  assert.match(ok.headers['set-cookie'], /Max-Age=0/);
});
