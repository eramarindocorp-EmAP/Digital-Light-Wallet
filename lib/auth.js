'use strict';

const crypto = require('node:crypto');
const { isKnownRole, permissionsForRole, roleLabel } = require('./permissions');

const COOKIE_NAME = 'dlw_session';
const SESSION_SECONDS = 8 * 60 * 60;
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEY_LENGTH = 64;

function authConfig() {
  const password = process.env.DLW_ACCESS_PASSWORD || '';
  const secret = process.env.DLW_SESSION_SECRET || '';
  const registryRaw = process.env.DLW_USERS_JSON || '';
  const registryConfigured = Boolean(registryRaw.trim());
  let users = [];
  let registryError = '';

  if (registryConfigured) {
    try {
      const parsed = JSON.parse(registryRaw);
      if (!Array.isArray(parsed) || parsed.length < 1 || parsed.length > 100) {
        throw new Error('DLW_USERS_JSON harus berupa array berisi 1 sampai 100 akun.');
      }
      const seen = new Set();
      users = parsed.map((entry) => {
        if (!entry || typeof entry !== 'object') throw new Error('Format akun pada DLW_USERS_JSON tidak valid.');
        const username = String(entry.username || '').trim().toLowerCase();
        const id = String(entry.id || username).trim();
        const name = String(entry.name || '').trim();
        const role = String(entry.role || '').trim().toUpperCase();
        const passwordHash = String(entry.passwordHash || '');
        const active = entry.active !== false;
        if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw new Error('User ID harus 3–40 karakter (huruf, angka, titik, garis bawah, atau minus).');
        if (!/^[A-Za-z0-9._-]{2,64}$/.test(id)) throw new Error('ID akun tidak valid.');
        if (!name || name.length > 80) throw new Error('Nama akun wajib diisi (maksimal 80 karakter).');
        if (!isKnownRole(role)) throw new Error('Role akun tidak dikenal.');
        if (!isValidScryptHash(passwordHash)) throw new Error('Password hash akun tidak valid. Buat ulang dengan npm run user:hash.');
        if (seen.has(username)) throw new Error('User ID duplikat pada DLW_USERS_JSON.');
        seen.add(username);
        return { id, username, name, role, passwordHash, active };
      });
    } catch (error) {
      registryError = error && error.message ? error.message : 'DLW_USERS_JSON tidak valid.';
      users = [];
    }
  }

  const secretReady = secret.length >= 64;
  const mode = registryConfigured ? 'individual' : 'legacy';
  const ready = secretReady && (registryConfigured ? users.length > 0 && !registryError : password.length >= 16);
  return { password, secret, users, mode, registryConfigured, registryError, ready };
}

function isValidScryptHash(value) {
  const parts = String(value || '').split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  if (parts[1] !== String(SCRYPT_N) || parts[2] !== String(SCRYPT_R) || parts[3] !== String(SCRYPT_P)) return false;
  return /^[A-Za-z0-9_-]{20,30}$/.test(parts[4]) && /^[A-Za-z0-9_-]{80,90}$/.test(parts[5]);
}

function safeEqualText(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

function passwordMatches(input, expected) {
  const left = crypto.createHash('sha256').update(String(input)).digest();
  const right = crypto.createHash('sha256').update(String(expected)).digest();
  return crypto.timingSafeEqual(left, right);
}

function verifyUserPassword(input, encodedHash) {
  if (typeof input !== 'string' || input.length < 1 || input.length > 512 || !isValidScryptHash(encodedHash)) return false;
  const parts = encodedHash.split('$');
  const salt = Buffer.from(parts[4], 'base64url');
  const expected = Buffer.from(parts[5], 'base64url');
  if (salt.length < 16 || expected.length !== SCRYPT_KEY_LENGTH) return false;
  try {
    const actual = crypto.scryptSync(input, salt, SCRYPT_KEY_LENGTH, {
      N: SCRYPT_N,
      r: SCRYPT_R,
      p: SCRYPT_P,
      maxmem: 64 * 1024 * 1024,
    });
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch (_) {
    return false;
  }
}

function signature(payloadPart, secret) {
  return crypto.createHmac('sha256', secret).update(payloadPart).digest('base64url');
}

function sanitizeUser(user, authMode) {
  const username = String(user && user.username || '');
  const role = String(user && user.role || 'SYSTEM_OWNER').toUpperCase();
  return {
    id: String(user && user.id || username || 'legacy-owner'),
    username: username || 'legacy-owner',
    name: String(user && user.name || 'Legacy Shared Account'),
    role,
    roleLabel: roleLabel(role),
    permissions: permissionsForRole(role),
    authMode: authMode || String(user && user.authMode || 'individual'),
  };
}

function createSession(secret, user) {
  const now = Math.floor(Date.now() / 1000);
  const identity = sanitizeUser(user || {
    id: 'legacy-owner',
    username: 'legacy-owner',
    name: 'Legacy Shared Account',
    role: 'SYSTEM_OWNER',
    authMode: 'legacy',
  }, user && user.authMode);
  const payload = Buffer.from(JSON.stringify({
    iss: 'digital-light-wallet',
    iat: now,
    exp: now + SESSION_SECONDS,
    user: identity,
  })).toString('base64url');
  return `${payload}.${signature(payload, secret)}`;
}

function getCookie(req) {
  const raw = String((req.headers && req.headers.cookie) || '');
  for (const item of raw.split(';')) {
    const index = item.indexOf('=');
    if (index < 0) continue;
    if (item.slice(0, index).trim() === COOKIE_NAME) {
      try { return decodeURIComponent(item.slice(index + 1).trim()); } catch (_) { return ''; }
    }
  }
  return '';
}

function getSession(req, secret) {
  const token = getCookie(req);
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const expected = signature(parts[0], secret);
  if (!safeEqualText(parts[1], expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    const now = Math.floor(Date.now() / 1000);
    if (payload.iss !== 'digital-light-wallet' || !Number.isInteger(payload.exp) || payload.exp <= now ||
        !Number.isInteger(payload.iat) || payload.iat > now + 60 || !payload.user || !isKnownRole(payload.user.role)) return null;
    return { iat: payload.iat, exp: payload.exp, user: sanitizeUser(payload.user, payload.user.authMode) };
  } catch (_) {
    return null;
  }
}

function verifySession(req, secret) {
  return Boolean(getSession(req, secret));
}

function isSessionCurrent(session, config) {
  if (!session || !session.user || !config || !config.ready) return false;
  if (session.user.authMode !== config.mode) return false;
  if (config.mode === 'legacy') return true;
  const account = config.users.find((entry) =>
    entry.active &&
    entry.id === session.user.id &&
    entry.username === session.user.username &&
    entry.role === session.user.role
  );
  return Boolean(account);
}

function isSameOrigin(req) {
  const origin = req.headers && req.headers.origin;
  const host = (req.headers && (req.headers['x-forwarded-host'] || req.headers.host)) || '';
  if (!origin || !host) return false;
  try { return new URL(origin).host.toLowerCase() === String(host).toLowerCase(); }
  catch (_) { return false; }
}

function setSessionCookie(req, res, token) {
  const forwardedProto = (req.headers && req.headers['x-forwarded-proto']) || '';
  const secure = forwardedProto === 'https' || process.env.NODE_ENV === 'production';
  const cookie = `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${SESSION_SECONDS}${secure ? '; Secure' : ''}`;
  res.setHeader('Set-Cookie', cookie);
  res.setHeader('Cache-Control', 'no-store');
}

function clearSessionCookie(req, res) {
  const forwardedProto = (req.headers && req.headers['x-forwarded-proto']) || '';
  const secure = forwardedProto === 'https' || process.env.NODE_ENV === 'production';
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Strict; Max-Age=0${secure ? '; Secure' : ''}`);
  res.setHeader('Cache-Control', 'no-store');
}

module.exports = {
  authConfig,
  passwordMatches,
  verifyUserPassword,
  isValidScryptHash,
  createSession,
  getSession,
  verifySession,
  isSessionCurrent,
  isSameOrigin,
  setSessionCookie,
  clearSessionCookie,
  sanitizeUser,
};
