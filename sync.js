#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = __dirname;
const args = new Set(process.argv.slice(2));
const doGas = args.has('--gas') || (!args.has('--github') && !args.has('--vercel'));
const doGithub = args.has('--github') || (!args.has('--gas') && !args.has('--vercel'));
const doVercel = args.has('--vercel') || args.has('--all');
function run(command, commandArgs, label) {
  console.log(`\n> ${label || [command, ...commandArgs].join(' ')}`);
  const result = spawnSync(command, commandArgs, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${label || command} gagal dengan kode ${result.status}.`);
}
function readEnvFile() {
  const filename = path.join(root, '.env.local');
  if (!fs.existsSync(filename)) return {};
  return Object.fromEntries(fs.readFileSync(filename, 'utf8').split(/\r?\n/).filter((line) => line && !line.trim().startsWith('#') && line.includes('=')).map((line) => {
    const index = line.indexOf('=');
    return [line.slice(0, index).trim(), line.slice(index + 1).trim()];
  }));
}
function gitSync() {
  const exists = spawnSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: root, stdio: 'ignore', shell: process.platform === 'win32' });
  if (exists.status !== 0) run('git', ['init'], 'Inisialisasi repository Git');
  const remotes = spawnSync('git', ['remote', 'get-url', 'origin'], { cwd: root, encoding: 'utf8', shell: process.platform === 'win32' });
  if (remotes.status !== 0) throw new Error('GitHub remote belum dikonfigurasi. Jalankan node connect.js dan masukkan URL repository.');
  run('git', ['add', '-A'], 'Menyiapkan file untuk GitHub');
  const diff = spawnSync('git', ['diff', '--cached', '--quiet'], { cwd: root, shell: process.platform === 'win32' });
  if (diff.status === 0) console.log('Tidak ada perubahan baru untuk di-commit.');
  else run('git', ['commit', '-m', `Digital Light Wallet update ${new Date().toISOString().slice(0, 10)}`], 'Commit perubahan');
  run('git', ['branch', '-M', 'main'], 'Menetapkan branch main');
  run('git', ['push', '-u', 'origin', 'main'], 'Mengirim perubahan ke GitHub');
}
function gasSync() {
  const claspPath = path.join(root, '.clasp.json');
  if (!fs.existsSync(claspPath)) throw new Error('.clasp.json belum ada. Jalankan node connect.js.');
  const clasp = JSON.parse(fs.readFileSync(claspPath, 'utf8'));
  if (!clasp.scriptId || String(clasp.scriptId).includes('ISI_SCRIPT_ID')) throw new Error('Script ID belum dikonfigurasi. Jalankan node connect.js.');
  run('npx', ['--yes', '@google/clasp@latest', 'push'], 'Sinkronisasi source ke Google Apps Script');
  const env = readEnvFile();
  const match = String(env.APPS_SCRIPT_URL || '').match(/\/s\/([A-Za-z0-9_-]+)\/exec\/?$/);
  if (match) {
    run('npx', ['--yes', '@google/clasp@latest', 'deploy', '--deploymentId', match[1], '--description', `Digital Light Wallet ${new Date().toISOString()}`], 'Memperbarui deployment Google Apps Script');
  } else {
    console.log('URL Web App belum dikonfigurasi. Source sudah di-push; buat deployment Web App awal dari Apps Script atau isi APPS_SCRIPT_URL lalu jalankan ulang.');
  }
}
async function vercelSync() {
  const env = readEnvFile();
  if (!env.APPS_SCRIPT_URL || !env.DLW_API_SECRET || !env.DLW_ACCESS_PASSWORD || !env.DLW_SESSION_SECRET) throw new Error('.env.local harus memiliki APPS_SCRIPT_URL, DLW_API_SECRET, DLW_ACCESS_PASSWORD, dan DLW_SESSION_SECRET. Jalankan node connect.js.');
  const readline = require('node:readline/promises');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = (await rl.question('Pastikan empat variabel server-side sudah diatur pada Vercel Production (APPS_SCRIPT_URL, DLW_API_SECRET, DLW_ACCESS_PASSWORD, DLW_SESSION_SECRET). Lanjutkan deploy? (y/N): ')).trim().toLowerCase();
    if (answer !== 'y' && answer !== 'yes') { console.log('Deployment Vercel dilewati.'); return; }
  } finally { rl.close(); }
  if (!fs.existsSync(path.join(root, '.vercel', 'project.json'))) run('npx', ['--yes', 'vercel@latest', 'link'], 'Menghubungkan proyek Vercel');
  run('npx', ['--yes', 'vercel@latest', '--prod'], 'Deployment Vercel Production');
}
(async () => {
  try {
    if (doGas) gasSync();
    if (doGithub) gitSync();
    if (doVercel) await vercelSync();
    console.log('\nProses sinkronisasi yang dipilih selesai. Periksa output setiap layanan untuk memastikan tidak ada peringatan.');
  } catch (error) {
    console.error(`\nSinkronisasi terhenti: ${error.message}`);
    process.exitCode = 1;
  }
})();
