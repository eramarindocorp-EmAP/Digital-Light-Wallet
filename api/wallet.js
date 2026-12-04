/** Vercel serverless proxy. Requires an authenticated browser session; backend secrets stay server-side. */
const { authConfig, verifySession, isSameOrigin } = require('../lib/auth');
module.exports = async function handler(req, res) {
  const auth = authConfig();
  if (!auth.ready) return res.status(503).json({ status: 'error', message: 'Login aplikasi belum dikonfigurasi di Vercel.' });
  if (!verifySession(req, auth.secret)) return res.status(401).json({ status: 'error', message: 'Sesi tidak valid atau telah berakhir. Silakan login kembali.' });
  if (req.method === 'POST' && !isSameOrigin(req)) return res.status(403).json({ status: 'error', message: 'Permintaan tidak berasal dari aplikasi ini.' });
  const appsScriptUrl = process.env.APPS_SCRIPT_URL || '';
  const apiSecret = process.env.DLW_API_SECRET || '';

  if (req.method === 'GET') {
    if ((req.query && req.query.action) === 'health') {
      return res.status(200).json({
        status: 'success',
        service: 'Digital Light Wallet proxy',
        configured: Boolean(appsScriptUrl && apiSecret),
      });
    }
    return res.status(405).json({ status: 'error', message: 'Gunakan POST untuk operasi wallet.' });
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ status: 'error', message: 'Metode tidak diizinkan.' });
  }
  if (!appsScriptUrl || !apiSecret) {
    return res.status(503).json({ status: 'error', message: 'Backend belum dikonfigurasi. Atur APPS_SCRIPT_URL dan DLW_API_SECRET di Vercel.' });
  }
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec\/?$/.test(appsScriptUrl)) {
    return res.status(500).json({ status: 'error', message: 'APPS_SCRIPT_URL tidak valid. Gunakan URL Web App /exec.' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const action = String(body.action || '');
    const allowed = new Set(['bootstrap', 'save', 'update', 'delete', 'setBudget']);
    if (!allowed.has(action)) return res.status(400).json({ status: 'error', message: 'Operasi tidak dikenal.' });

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
    try { result = JSON.parse(raw); } catch (_) {
      throw new Error('Respons Google Apps Script tidak dapat dibaca. Periksa deployment Web App dan otorisasi Google.');
    }
    if (!upstream.ok) return res.status(502).json({ status: 'error', message: 'Layanan Google Apps Script tidak merespons dengan normal.' });
    return res.status(result.status === 'error' ? 400 : 200).json(result);
  } catch (error) {
    return res.status(502).json({ status: 'error', message: error && error.message ? error.message : 'Koneksi ke backend gagal.' });
  }
}
