#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const readline = require('node:readline/promises');
const root = __dirname;
function run(command, args, label) {
  console.log(`\n> ${label}`);
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${label} gagal (kode ${result.status}).`);
}
(async () => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    console.log('\nDIGITAL LIGHT WALLET — DEPLOYMENT WIZARD\n');
    console.log('Wizard ini menyiapkan source dan deployment. Anda tetap mengendalikan login Google, GitHub, dan Vercel melalui browser/terminal lokal.');
    const ready = (await rl.question('Apakah konfigurasi .clasp.json, .env.local, dan GitHub remote sudah dibuat lewat node connect.js? (y/N): ')).trim().toLowerCase();
    if (ready !== 'y' && ready !== 'yes') {
      console.log('\nJalankan `node connect.js` terlebih dahulu. Wizard dihentikan tanpa mengubah akun atau memublikasikan aplikasi.');
      return;
    }
    run('npm', ['install'], 'Memasang dependensi proyek');
    run('node', ['doctor.js'], 'Memeriksa struktur proyek');
    run('npx', ['--yes', '@google/clasp@latest', 'login'], 'Login Google Apps Script');
    run('node', ['sync.js', '--gas'], 'Sinkronisasi source Google Apps Script');
    const remoteCheck = spawnSync('git', ['remote', 'get-url', 'origin'], { cwd: root, stdio: 'ignore', shell: process.platform === 'win32' });
    if (remoteCheck.status === 0) run('node', ['sync.js', '--github'], 'Sinkronisasi GitHub');
    else console.log('GitHub remote belum dikonfigurasi; sinkronisasi GitHub dilewati.');

    console.log('\nLANGKAH WAJIB PERTAMA KALI:');
    console.log('1. Buka Google Apps Script dan jalankan setupWallet() satu kali.');
    console.log('2. Jalankan generateApiSecret() satu kali, lalu salin DLW_API_SECRET dari Execution log.');
    console.log('3. Pastikan DLW_API_SECRET tersimpan pada Script Properties Apps Script.');
    console.log('4. Siapkan password akses pribadi dan session secret, lalu masukkan empat variabel server-side ke Vercel Production.');
    const envPath = path.join(root, '.env.local');
    const envText = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
    const hasUrl = /^APPS_SCRIPT_URL=https:\/\/script\.google\.com\/macros\/s\/.+\/exec\/?$/m.test(envText);
    const hasSecret = /^DLW_API_SECRET=.{48,}$/m.test(envText);
    const hasPassword = /^DLW_ACCESS_PASSWORD=.{16,}$/m.test(envText);
    const hasSession = /^DLW_SESSION_SECRET=.{64,}$/m.test(envText);
    if (!hasUrl || !hasSecret || !hasPassword || !hasSession) {
      console.log('\nKonfigurasi belum lengkap. Siapkan Apps Script Web App URL dan jalankan generateApiSecret(); pastikan DLW_ACCESS_PASSWORD (minimal 16 karakter) serta DLW_SESSION_SECRET (minimal 64 karakter) tersimpan di .env.local.');
      console.log('Jalankan node connect.js untuk melengkapi nilai. Atur keempat variabel sebagai Environment Variables di Vercel, lalu jalankan ulang node deploy-all.js.');
      return;
    }
    const deploy = (await rl.question('\nApakah keempat Environment Variables sudah diatur pada Vercel Production? Deploy Production sekarang? (y/N): ')).trim().toLowerCase();
    if (deploy === 'y' || deploy === 'yes') {
      if (!fs.existsSync(path.join(root, '.vercel', 'project.json'))) run('npx', ['--yes', 'vercel@latest', 'link'], 'Menghubungkan proyek Vercel');
      run('npx', ['--yes', 'vercel@latest', '--prod'], 'Deployment Vercel Production');
      console.log('\nDeployment command selesai. Buka URL Production untuk menguji koneksi dan membuat transaksi percobaan.');
    } else {
      console.log('\nDeployment Production dilewati. Source Google Apps Script dan GitHub sudah disinkronkan jika seluruh perintah sebelumnya berhasil.');
    }
  } catch (error) {
    console.error(`\nDeployment terhenti: ${error.message}`);
    process.exitCode = 1;
  } finally { rl.close(); }
})();
