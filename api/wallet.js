'use strict';

/** Vercel serverless proxy. Identity and permission checks run before every data operation. */
const { authConfig, getSession, isSessionCurrent, isSameOrigin } = require('../lib/auth');
const { hasPermission } = require('../lib/permissions');

const ACTION_PERMISSION = Object.freeze({
  bootstrap: 'read',
  save: 'create',
  update: 'update',
  delete: 'delete',
  setBudget: 'manageBudget',
});

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const auth = authConfig();
  if (!auth.ready) return res.status(503).json({ status: 'error', message: 'Login aplikasi belum dikonfigurasi di Vercel.' });

  const session = getSession(req, auth.secret);
  if (!isSessionCurrent(session, auth)) {
    return res.status(401).json({ status: 'error', message: 'Sesi tidak valid, akun dinonaktifkan, atau hak akses telah berubah. Silakan login kembali.' });
  }
  const user = session.user;

  if (req.method === 'GET') {
    if ((req.query && req.query.action) === 'health') {
      if (!hasPermission(user.role, 'read')) {
        return res.status(403).json({ status: 'error', message: 'Role Anda tidak memiliki izin membaca data.' });
      }
      const appsScriptUrl = process.env.APPS_SCRIPT_URL || '';
      const apiSecret = process.env.DLW_API_SECRET || '';
      return res.status(200).json({
        status: 'success',
        service: 'Digital Light Wallet proxy',
        configured: Boolean(appsScriptUrl && apiSecret),
      });
    }
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ status: 'error', message: 'Gunakan POST untuk operasi wallet.' });
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ status: 'error', message: 'Metode tidak diizinkan.' });
  }
  if (!isSameOrigin(req)) return res.status(403).json({ status: 'error', message: 'Permintaan tidak berasal dari aplikasi ini.' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const action = String(body.action || '');
    const permission = ACTION_PERMISSION[action];
    if (!permission) return res.status(400).json({ status: 'error', message: 'Operasi tidak dikenal.' });
    if (!hasPermission(user.role, permission)) {
      return res.status(403).json({
        status: 'error',
        code: 'ROLE_PERMISSION_DENIED',
        message: 'Aksi ditolak. Role ' + user.roleLabel + ' tidak memiliki izin untuk operasi ini.',
      });
    }

    const appsScriptUrl = process.env.APPS_SCRIPT_URL || '';
    const apiSecret = process.env.DLW_API_SECRET || '';
    if (!appsScriptUrl || !apiSecret) {
      return res.status(503).json({ status: 'error', message: 'Backend belum dikonfigurasi. Atur APPS_SCRIPT_URL dan DLW_API_SECRET di Vercel.' });
    }
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec\/?$/.test(appsScriptUrl)) {
      return res.status(500).json({ status: 'error', message: 'APPS_SCRIPT_URL tidak valid. Gunakan URL Web App /exec.' });
    }

    const form = new URLSearchParams();
    form.set('secret', apiSecret);
    form.set('action', action);
    form.set('payload', JSON.stringify(body.payload || {}));

    const upstream = await fetch(appsScriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: form.toString(),
      redirect: 'follow',
    });
    const raw = await upstream.text();
    let result;
    try { result = JSON.parse(raw); }
    catch (_) { throw new Error('Respons Google Apps Script tidak dapat dibaca. Periksa deployment Web App dan otorisasi Google.'); }
    if (!upstream.ok) return res.status(502).json({ status: 'error', message: 'Layanan Google Apps Script tidak merespons dengan normal.' });
    return res.status(result.status === 'error' ? 400 : 200).json(result);
  } catch (error) {
    return res.status(502).json({ status: 'error', message: error && error.message ? error.message : 'Koneksi ke backend gagal.' });
  }
};
