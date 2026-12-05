'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const auth = require('../lib/auth');
const permissions = require('../lib/permissions');

const ENV_KEYS = ['DLW_ACCESS_PASSWORD', 'DLW_SESSION_SECRET', 'DLW_USERS_JSON', 'APPS_SCRIPT_URL', 'DLW_API_SECRET'];
const originalEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));

function setEnv(values = {}) {
  for (const key of ENV_KEYS) {
    if (Object.prototype.hasOwnProperty.call(values, key)) process.env[key] = values[key];
    else delete process.env[key];
  }
}

function passwordHash(password) {
  const salt = Buffer.alloc(16, 7);
  const hash = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return ['scrypt', 16384, 8, 1, salt.toString('base64url'), hash.toString('base64url')].join('$');
}

function account(role = 'FINANCE_MAKER', active = true) {
  return {
    id: 'finance.maker',
    username: 'finance.maker',
    name: 'Finance Maker Test',
    role,
    passwordHash: passwordHash('Finance-Tester-2026!'),
    active,
  };
}

function responseMock() {
  return {
    headers: {}, statusCode: 200, body: null,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
  };
}

function requestHeaders(extra = {}) {
  return { origin: 'https://wallet.example.com', host: 'wallet.example.com', 'x-forwarded-proto': 'https', ...extra };
}

test.after(() => {
  for (const key of ENV_KEYS) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
});

test('role permission matrix separates maker, checker, budget, audit, and viewer access', () => {
  assert.equal(permissions.hasPermission('FINANCE_MAKER', 'create'), true);
  assert.equal(permissions.hasPermission('FINANCE_MAKER', 'update'), true);
  assert.equal(permissions.hasPermission('FINANCE_MAKER', 'delete'), false);
  assert.equal(permissions.hasPermission('FINANCE_MAKER', 'manageBudget'), false);
  assert.equal(permissions.hasPermission('FINANCE_CHECKER', 'read'), true);
  assert.equal(permissions.hasPermission('FINANCE_CHECKER', 'create'), false);
  assert.equal(permissions.hasPermission('BUDGET_MANAGER', 'manageBudget'), true);
  assert.equal(permissions.hasPermission('AUDITOR', 'delete'), false);
  assert.equal(permissions.hasPermission('VIEWER', 'export'), false);
});

test('individual account registry validates and verifies scrypt password hashes', () => {
  const user = account();
  setEnv({
    DLW_SESSION_SECRET: 's'.repeat(64),
    DLW_USERS_JSON: JSON.stringify([user]),
  });
  const config = auth.authConfig();
  assert.equal(config.ready, true);
  assert.equal(config.mode, 'individual');
  assert.equal(auth.verifyUserPassword('Finance-Tester-2026!', user.passwordHash), true);
  assert.equal(auth.verifyUserPassword('wrong-password', user.passwordHash), false);
});

test('invalid individual registry fails closed instead of using legacy shared password', () => {
  setEnv({
    DLW_ACCESS_PASSWORD: 'legacy-shared-password',
    DLW_SESSION_SECRET: 's'.repeat(64),
    DLW_USERS_JSON: '{invalid-json',
  });
  const config = auth.authConfig();
  assert.equal(config.ready, false);
  assert.equal(config.registryConfigured, true);
  assert.match(config.registryError, /JSON|position|property/i);
});

test('individual login issues an identity-bound signed session', () => {
  const user = account('FINANCE_MAKER');
  const secret = 's'.repeat(64);
  setEnv({ DLW_SESSION_SECRET: secret, DLW_USERS_JSON: JSON.stringify([user]) });
  const handler = require('../api/login');
  const res = responseMock();
  handler({
    method: 'POST',
    headers: requestHeaders(),
    body: { username: 'Finance.Maker', password: 'Finance-Tester-2026!' },
  }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.authenticated, true);
  assert.equal(res.body.user.username, 'finance.maker');
  assert.equal(res.body.user.role, 'FINANCE_MAKER');
  assert.ok(!Object.prototype.hasOwnProperty.call(res.body.user, 'passwordHash'));
  assert.match(res.headers['set-cookie'], /HttpOnly/);
  const token = res.headers['set-cookie'].split(';')[0].split('=').slice(1).join('=');
  const session = auth.getSession({ headers: { cookie: 'dlw_session=' + token } }, secret);
  assert.equal(session.user.role, 'FINANCE_MAKER');
  assert.equal(session.user.permissions.includes('create'), true);
});

test('inactive account and wrong individual password are rejected', () => {
  const user = account('FINANCE_MAKER', false);
  setEnv({ DLW_SESSION_SECRET: 's'.repeat(64), DLW_USERS_JSON: JSON.stringify([user]) });
  const handler = require('../api/login');
  const res = responseMock();
  handler({ method: 'POST', headers: requestHeaders(), body: { username: user.username, password: 'Finance-Tester-2026!' } }, res);
  assert.equal(res.statusCode, 401);
});

test('wallet API blocks forbidden role actions before contacting Google Apps Script', async () => {
  const user = { ...account('AUDITOR'), id: 'auditor.one', username: 'auditor.one', name: 'Auditor' };
  const secret = 's'.repeat(64);
  setEnv({
    DLW_SESSION_SECRET: secret,
    DLW_USERS_JSON: JSON.stringify([user]),
    APPS_SCRIPT_URL: 'https://script.google.com/macros/s/test-deployment/exec',
    DLW_API_SECRET: 'a'.repeat(64),
  });
  const token = auth.createSession(secret, {
    id: user.id, username: user.username, name: user.name, role: user.role, authMode: 'individual',
  });
  const handler = require('../api/wallet');
  const res = responseMock();
  await handler({
    method: 'POST',
    headers: requestHeaders({ cookie: 'dlw_session=' + encodeURIComponent(token) }),
    body: { action: 'delete', payload: { id: 'txn-1' } },
  }, res);
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.code, 'ROLE_PERMISSION_DENIED');
});


test('role changes and account deactivation immediately invalidate existing sessions', () => {
  const secret = 's'.repeat(64);
  const user = account('FINANCE_MAKER', true);
  const sessionToken = auth.createSession(secret, {
    id: user.id,
    username: user.username,
    name: user.name,
    role: user.role,
    authMode: 'individual',
  });
  const session = auth.getSession({ headers: { cookie: 'dlw_session=' + encodeURIComponent(sessionToken) } }, secret);

  setEnv({ DLW_SESSION_SECRET: secret, DLW_USERS_JSON: JSON.stringify([user]) });
  assert.equal(auth.isSessionCurrent(session, auth.authConfig()), true);

  const disabled = { ...user, active: false };
  setEnv({ DLW_SESSION_SECRET: secret, DLW_USERS_JSON: JSON.stringify([disabled]) });
  assert.equal(auth.isSessionCurrent(session, auth.authConfig()), false);

  const changedRole = { ...user, role: 'VIEWER' };
  setEnv({ DLW_SESSION_SECRET: secret, DLW_USERS_JSON: JSON.stringify([changedRole]) });
  assert.equal(auth.isSessionCurrent(session, auth.authConfig()), false);
});

test('legacy shared-password sessions are invalidated after individual-user mode is enabled', () => {
  const secret = 's'.repeat(64);
  const legacyToken = auth.createSession(secret, {
    id: 'legacy-owner',
    username: 'legacy-owner',
    name: 'Legacy Shared Account',
    role: 'SYSTEM_OWNER',
    authMode: 'legacy',
  });
  const legacySession = auth.getSession({ headers: { cookie: 'dlw_session=' + encodeURIComponent(legacyToken) } }, secret);
  setEnv({
    DLW_SESSION_SECRET: secret,
    DLW_USERS_JSON: JSON.stringify([account('FINANCE_MAKER', true)]),
  });
  assert.equal(auth.isSessionCurrent(legacySession, auth.authConfig()), false);
});

test('password hash utility accepts PowerShell secure-input environment mode', () => {
  const { spawnSync } = require('node:child_process');
  const path = require('node:path');
  const fixturePassword = 'Test-only-Password-2026!';
  const result = spawnSync(process.execPath, [
    path.join(__dirname, '..', 'scripts', 'hash-user-password.js'),
  ], {
    encoding: 'utf8',
    env: {
      ...process.env,
      DLW_USER_ID: 'owner',
      DLW_USER_NAME: 'Test System Owner',
      DLW_USER_ROLE: 'SYSTEM_OWNER',
      DLW_USER_PASSWORD: fixturePassword,
    },
    timeout: 15000,
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /"username": "owner"/);
  assert.match(result.stdout, /"role": "SYSTEM_OWNER"/);
  assert.ok(result.stdout.includes('"passwordHash": "scrypt$16384$8$1
  assert.equal(result.stdout.includes(fixturePassword), false);
});
));
  assert.equal(result.stdout.includes(fixturePassword), false);
});
