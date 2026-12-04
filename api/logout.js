'use strict';
const { isSameOrigin, clearSessionCookie } = require('../lib/auth');
module.exports = function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ status: 'error', message: 'Metode tidak diizinkan.' }); }
  if (!isSameOrigin(req)) return res.status(403).json({ status: 'error', message: 'Permintaan tidak berasal dari aplikasi ini.' });
  clearSessionCookie(req, res);
  return res.status(200).json({ status: 'success', authenticated: false });
};
