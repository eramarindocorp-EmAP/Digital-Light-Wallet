'use strict';
const { authConfig, passwordMatches, createSession, isSameOrigin, setSessionCookie } = require('../lib/auth');
module.exports = function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ status: 'error', message: 'Metode tidak diizinkan.' }); }
  if (!isSameOrigin(req)) return res.status(403).json({ status: 'error', message: 'Permintaan tidak berasal dari aplikasi ini.' });
  const config = authConfig();
  if (!config.ready) return res.status(503).json({ status: 'error', message: 'Login belum dikonfigurasi di Vercel.' });
  const body = typeof req.body === 'string' ? safeParse(req.body) : (req.body || {});
  const supplied = String(body.password || '');
  if (!supplied || supplied.length > 512 || !passwordMatches(supplied, config.password)) {
    return res.status(401).json({ status: 'error', message: 'Password tidak sesuai.' });
  }
  setSessionCookie(req, res, createSession(config.secret));
  return res.status(200).json({ status: 'success', authenticated: true });
};
function safeParse(text) { try { return JSON.parse(text); } catch (_) { return {}; } }
