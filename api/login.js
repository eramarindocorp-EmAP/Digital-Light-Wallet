'use strict';

const {
  authConfig,
  passwordMatches,
  verifyUserPassword,
  createSession,
  isSameOrigin,
  setSessionCookie,
  sanitizeUser,
} = require('../lib/auth');

module.exports = function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ status: 'error', message: 'Metode tidak diizinkan.' });
  }
  if (!isSameOrigin(req)) return res.status(403).json({ status: 'error', message: 'Permintaan tidak berasal dari aplikasi ini.' });

  const config = authConfig();
  if (!config.ready) {
    const message = config.registryConfigured
      ? (config.registryError || 'Konfigurasi akun individual belum valid. Periksa DLW_USERS_JSON dan DLW_SESSION_SECRET di Vercel.')
      : 'Login belum dikonfigurasi. Tambahkan DLW_ACCESS_PASSWORD dan DLW_SESSION_SECRET di Vercel, atau aktifkan DLW_USERS_JSON.';
    return res.status(503).json({ status: 'error', message });
  }

  const body = typeof req.body === 'string' ? safeParse(req.body) : (req.body || {});
  const supplied = String(body.password || '');
  let user = null;

  if (config.mode === 'individual') {
    const username = String(body.username || '').trim().toLowerCase();
    if (!username || username.length > 40 || !supplied || supplied.length > 512) {
      return res.status(401).json({ status: 'error', message: 'User ID atau password tidak sesuai.' });
    }
    const account = config.users.find((entry) => entry.username === username);
    if (!account || !account.active || !verifyUserPassword(supplied, account.passwordHash)) {
      return res.status(401).json({ status: 'error', message: 'User ID atau password tidak sesuai.' });
    }
    user = sanitizeUser(account, 'individual');
  } else {
    if (!supplied || supplied.length > 512 || !passwordMatches(supplied, config.password)) {
      return res.status(401).json({ status: 'error', message: 'Password tidak sesuai.' });
    }
    user = sanitizeUser({
      id: 'legacy-owner',
      username: 'legacy-owner',
      name: 'Legacy Shared Account',
      role: 'SYSTEM_OWNER',
    }, 'legacy');
  }

  setSessionCookie(req, res, createSession(config.secret, user));
  return res.status(200).json({ status: 'success', authenticated: true, user });
};

function safeParse(text) {
  try { return JSON.parse(text); } catch (_) { return {}; }
}
