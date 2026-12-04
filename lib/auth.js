'use strict';
const crypto = require('node:crypto');
const COOKIE_NAME = 'dlw_session';
const SESSION_SECONDS = 8 * 60 * 60;

function authConfig() {
  const password = process.env.DLW_ACCESS_PASSWORD || '';
  const secret = process.env.DLW_SESSION_SECRET || '';
  return { password, secret, ready: password.length >= 16 && secret.length >= 64 };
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
function signature(payloadPart, secret) {
  return crypto.createHmac('sha256', secret).update(payloadPart).digest('base64url');
}
function createSession(secret) {
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(JSON.stringify({ iss: 'digital-light-wallet', iat: now, exp: now + SESSION_SECONDS })).toString('base64url');
  return `${payload}.${signature(payload, secret)}`;
}
function getCookie(req) {
  const raw = String((req.headers && req.headers.cookie) || '');
  for (const item of raw.split(';')) {
    const index = item.indexOf('=');
    if (index < 0) continue;
    if (item.slice(0, index).trim() === COOKIE_NAME) return decodeURIComponent(item.slice(index + 1).trim());
  }
  return '';
}
function verifySession(req, secret) {
  const token = getCookie(req);
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return false;
  const expected = signature(parts[0], secret);
  if (!safeEqualText(parts[1], expected)) return false;
  try {
    const payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    const now = Math.floor(Date.now() / 1000);
    return payload.iss === 'digital-light-wallet' && Number.isInteger(payload.exp) && payload.exp > now && Number.isInteger(payload.iat) && payload.iat <= now + 60;
  } catch (_) { return false; }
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
module.exports = { authConfig, passwordMatches, createSession, verifySession, isSameOrigin, setSessionCookie, clearSessionCookie };
