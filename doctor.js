#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = __dirname;
const required = ['index.html', 'styles.css', 'app.js', 'Code.gs', 'appsscript.json', 'api/wallet.js', 'api/login.js', 'api/logout.js', 'api/session.js', 'lib/auth.js', 'vercel.json', 'package.json', 'build-zip.js', 'download-zip.html', 'deploy-all.js', '.claspignore'];
let failed = false;
console.log('\nDIGITAL LIGHT WALLET — PROJECT DOCTOR\n');
for (const file of required) {
  const ok = fs.existsSync(path.join(root, file));
  console.log(`${ok ? '  OK ' : ' FAIL'} ${file}`);
  if (!ok) failed = true;
}
const major = Number(process.versions.node.split('.')[0]);
const nodeOk = major >= 18;
console.log(`${nodeOk ? '  OK ' : ' FAIL'} Node.js ${process.versions.node} (minimum 18)`);
if (!nodeOk) failed = true;
let clasp = null;
try { clasp = JSON.parse(fs.readFileSync(path.join(root, '.clasp.json'), 'utf8')); } catch (_) {}
const configured = clasp && clasp.scriptId && !String(clasp.scriptId).includes('ISI_SCRIPT_ID');
console.log(`${configured ? '  OK ' : ' INFO'} Apps Script ID ${configured ? 'sudah dikonfigurasi' : 'belum dikonfigurasi (.clasp.json masih berupa template)'}`);
const envLocal = path.join(root, '.env.local');
const envText = fs.existsSync(envLocal) ? fs.readFileSync(envLocal, 'utf8') : '';
const hasUrl = /^APPS_SCRIPT_URL=https:\/\/script\.google\.com\/macros\/s\/.+\/exec\/?$/m.test(envText);
const hasSecret = /^DLW_API_SECRET=.{48,}$/m.test(envText);
const hasPassword = /^DLW_ACCESS_PASSWORD=.{16,}$/m.test(envText);
const hasSession = /^DLW_SESSION_SECRET=.{64,}$/m.test(envText);
console.log(`${hasUrl ? '  OK ' : ' INFO'} APPS_SCRIPT_URL ${hasUrl ? 'terdeteksi' : 'belum tersedia di .env.local'}`);
console.log(`${hasSecret ? '  OK ' : ' INFO'} DLW_API_SECRET ${hasSecret ? 'terdeteksi secara lokal' : 'belum tersedia di .env.local'}`);
console.log(`${hasPassword ? '  OK ' : ' INFO'} DLW_ACCESS_PASSWORD ${hasPassword ? 'tersedia' : 'belum tersedia (minimal 16 karakter)'}`);
console.log(`${hasSession ? '  OK ' : ' INFO'} DLW_SESSION_SECRET ${hasSession ? 'tersedia' : 'belum tersedia (minimal 64 karakter)'}`);
console.log('\nCatatan: pemeriksaan ini bersifat lokal; tidak menguji akun Google, GitHub, maupun Vercel.');
if (failed) process.exitCode = 1;
else console.log('Struktur paket lulus pemeriksaan dasar.');
