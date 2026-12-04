'use strict';
const { authConfig, verifySession } = require('../lib/auth');
module.exports = function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).json({ status: 'error', message: 'Metode tidak diizinkan.' });
  const config = authConfig();
  if (!config.ready) {
    return res.status(503).json({ loginRequired: true, authenticated: false, misconfigured: true, message: 'Login belum dikonfigurasi. Tambahkan DLW_ACCESS_PASSWORD dan DLW_SESSION_SECRET di Vercel.' });
  }
  return res.status(200).json({ loginRequired: true, authenticated: verifySession(req, config.secret), misconfigured: false });
};
