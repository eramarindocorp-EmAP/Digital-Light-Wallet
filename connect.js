#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline/promises');
const crypto = require('node:crypto');
const { stdin: input, stdout: output } = require('node:process');
const root = __dirname;
const rl = readline.createInterface({ input, output });
const ask = async (question, fallback = '') => {
  const answer = (await rl.question(`${question}${fallback ? ` [${fallback}]` : ''}: `)).trim();
  return answer || fallback;
};
(async () => {
  try {
    console.log('\nDIGITAL LIGHT WALLET — CONNECT CONFIGURATION\n');
    console.log('Masukkan konfigurasi proyek. Secret disimpan hanya di .env.local (diabaikan Git).');
    const oldEnvPath = path.join(root, '.env.local');
    const oldEnv = fs.existsSync(oldEnvPath) ? Object.fromEntries(fs.readFileSync(oldEnvPath, 'utf8').split(/\r?\n/).filter((line) => line && !line.trim().startsWith('#') && line.includes('=')).map((line) => { const i = line.indexOf('='); return [line.slice(0, i).trim(), line.slice(i + 1).trim()]; })) : {};
    const oldClaspPath = path.join(root, '.clasp.json');
    let oldScriptId = '';
    try { oldScriptId = JSON.parse(fs.readFileSync(oldClaspPath, 'utf8')).scriptId || ''; } catch (_) {}
    const scriptId = await ask('Google Apps Script ID', oldScriptId);
    if (!/^[A-Za-z0-9_-]{20,}$/.test(scriptId)) throw new Error('Script ID tidak valid. Periksa ID dari Apps Script > Project Settings.');
    const webAppUrl = await ask('Google Apps Script Web App URL (/exec; kosongkan bila belum di-deploy)', oldEnv.APPS_SCRIPT_URL || '');
    if (webAppUrl && !/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec\/?$/.test(webAppUrl)) throw new Error('URL harus berbentuk https://script.google.com/macros/s/DEPLOYMENT_ID/exec.');
    const secretInput = await ask('DLW_API_SECRET (buat dengan generateApiSecret(); kosongkan bila belum dibuat)', '');
    const secret = secretInput || oldEnv.DLW_API_SECRET || '';
    if (secret && secret.length < 48) throw new Error('Secret belum valid. Jalankan generateApiSecret() di Apps Script dan salin nilai dari Execution log.');
    const passwordInput = await ask('Password akses aplikasi (minimal 16 karakter; kosongkan untuk mempertahankan nilai lama)', '');
    const accessPassword = passwordInput || oldEnv.DLW_ACCESS_PASSWORD || '';
    if (accessPassword.length < 16) throw new Error('DLW_ACCESS_PASSWORD wajib minimal 16 karakter. Buat password unik yang kuat.');
    const sessionSecret = oldEnv.DLW_SESSION_SECRET && oldEnv.DLW_SESSION_SECRET.length >= 64 ? oldEnv.DLW_SESSION_SECRET : crypto.randomBytes(32).toString('hex');
    if (!oldEnv.DLW_SESSION_SECRET) console.log('Kunci sesi baru dibuat otomatis; salin nilainya dari .env.local ke Vercel Environment Variables.');
    const github = await ask('GitHub repository URL (opsional, kosongkan untuk lewati)', '');
    if (github && !/^(https:\/\/github\.com\/|git@github\.com:)[^\s]+\.git$/.test(github)) throw new Error('Repository URL harus berupa HTTPS atau SSH GitHub dan diakhiri .git.');

    fs.writeFileSync(path.join(root, '.clasp.json'), JSON.stringify({ scriptId, rootDir: '.' }, null, 2) + '\n', { mode: 0o600 });
    const env = [
      '# File lokal; jangan commit atau kirimkan ke publik.',
      `APPS_SCRIPT_URL=${webAppUrl}`,
      `DLW_API_SECRET=${secret}`,
      `DLW_ACCESS_PASSWORD=${accessPassword}`,
      `DLW_SESSION_SECRET=${sessionSecret}`,
      ''
    ].join('\n');
    fs.writeFileSync(path.join(root, '.env.local'), env, { mode: 0o600 });

    if (github) {
      const { spawnSync } = require('node:child_process');
      const opts = { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' };
      const getRemote = spawnSync('git', ['remote', 'get-url', 'origin'], { cwd: root, encoding: 'utf8', shell: process.platform === 'win32' });
      if (getRemote.status === 0) {
        console.log('Remote origin sudah ada. Tidak diubah agar konfigurasi repository yang ada tetap aman.');
      } else {
        spawnSync('git', ['init'], opts);
        const add = spawnSync('git', ['remote', 'add', 'origin', github], opts);
        if (add.status !== 0) throw new Error('Gagal menambahkan GitHub remote.');
      }
    }
    console.log('\nKonfigurasi lokal tersimpan. Pastikan nilai secret yang sama juga tersimpan di Apps Script > Project Settings > Script Properties dan Vercel > Settings > Environment Variables.');
    console.log('Jangan kirimkan .env.local, Script ID, atau secret ke repositori publik.');
  } catch (error) {
    console.error(`\nGagal: ${error.message}`);
    process.exitCode = 1;
  } finally { rl.close(); }
})();
