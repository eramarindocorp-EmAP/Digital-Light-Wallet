'use strict';

const { authConfig, getSession, isSessionCurrent } = require('../lib/auth');

module.exports = function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).json({ status: 'error', message: 'Metode tidak diizinkan.' });

  const config = authConfig();
  if (!config.ready) {
    const message = config.registryConfigured
      ? (config.registryError || 'Konfigurasi akun individual belum valid. Periksa DLW_USERS_JSON dan DLW_SESSION_SECRET di Vercel.')
      : 'Login belum dikonfigurasi. Tambahkan DLW_ACCESS_PASSWORD dan DLW_SESSION_SECRET di Vercel.';
    return res.status(503).json({
      loginRequired: true,
      authenticated: false,
      misconfigured: true,
      loginMode: config.mode,
      message,
    });
  }

  const session = getSession(req, config.secret);
  const current = isSessionCurrent(session, config);
  return res.status(200).json({
    loginRequired: true,
    authenticated: current,
    misconfigured: false,
    loginMode: config.mode,
    user: current ? session.user : null,
  });
};
