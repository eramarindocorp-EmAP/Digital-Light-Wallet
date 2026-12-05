#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = __dirname;
const args = new Set(process.argv.slice(2));

// Every remote action is opt-in. --all means Apps Script + current Git branch + Vercel Preview.
// Production is never selected by --all; use --production explicitly and confirm interactively.
const doAll = args.has('--all');
const doGas = args.has('--gas') || doAll;
const doGithub = args.has('--github') || doAll;
const doPreview = args.has('--preview') || doAll;
const doProduction = args.has('--production');
const hasTarget = doGas || doGithub || doPreview || doProduction;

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

function gitOutput(commandArgs) {
  const result = spawnSync('git', commandArgs, { cwd: root, encoding: 'utf8', shell: process.platform === 'win32' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr || `Git command failed: git ${commandArgs.join(' ')}`);
  return String(result.stdout || '').trim();
}

function gitSync() {
  const exists = spawnSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: root, stdio: 'ignore', shell: process.platform === 'win32' });
  if (exists.status !== 0) throw new Error('Folder ini belum menjadi repository Git. Clone repository terlebih dahulu; script tidak akan menjalankan git init otomatis.');

  const branch = gitOutput(['branch', '--show-current']);
  if (!branch) throw new Error('HEAD tidak berada pada branch. Jalankan git switch ke branch fitur terlebih dahulu.');

  const protectedBranches = new Set(['main', 'sync/v2.0.1']);
  if (protectedBranches.has(branch) && !args.has('--allow-production')) {
    throw new Error(`Push ke branch terlindungi "${branch}" diblokir. Untuk sinkronisasi upgrade, gunakan feature/dlw-v2.1-individual-rbac. Deployment Production tidak boleh dipicu dari perintah sinkronisasi biasa.`);
  }

  const remote = spawnSync('git', ['remote', 'get-url', 'origin'], { cwd: root, encoding: 'utf8', shell: process.platform === 'win32' });
  if (remote.status !== 0 || !String(remote.stdout || '').trim()) {
    throw new Error('GitHub remote belum dikonfigurasi. Pastikan origin mengarah ke repository Digital-Light-Wallet.');
  }

  run('git', ['add', '-A'], 'Menyiapkan file untuk GitHub');
  const diff = spawnSync('git', ['diff', '--cached', '--quiet'], { cwd: root, shell: process.platform === 'win32' });
  if (diff.status === 1) {
    run('git', ['commit', '-m', `Digital Light Wallet update ${new Date().toISOString().slice(0, 10)}`], 'Commit perubahan');
  } else if (diff.status === 0) {
    console.log('Tidak ada perubahan lokal baru untuk di-commit.');
  } else {
    throw new Error('Gagal memeriksa staged changes Git.');
  }

  run('git', ['push', '-u', 'origin', branch], `Mengirim perubahan ke GitHub branch ${branch}`);
}

function gasSync() {
  const claspPath = path.join(root, '.clasp.json');
  if (!fs.existsSync(claspPath)) throw new Error('.clasp.json belum ada. Jalankan node connect.js untuk menghubungkan Google Apps Script.');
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

function vercelSync(target) {
  const projectFile = path.join(root, '.vercel', 'project.json');
  if (!fs.existsSync(projectFile)) run('npx', ['--yes', 'vercel@latest', 'link'], 'Menghubungkan proyek Vercel');
  const label = target === 'production' ? 'Production' : 'Preview';
  const readline = require('node:readline/promises');
  return (async () => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      const question = target === 'production'
        ? 'PERINGATAN: Ini akan memperbarui Production. Apakah Anda telah menyetujui rilis ini? (y/N): '
        : 'Buat deployment Preview dari branch aktif ini? (y/N): ';
      const answer = (await rl.question(question)).trim().toLowerCase();
      if (answer !== 'y' && answer !== 'yes') {
        console.log(`Deployment Vercel ${label} dilewati.`);
        return;
      }
    } finally {
      rl.close();
    }
    if (target === 'production') {
      run('npx', ['--yes', 'vercel@latest', '--prod'], 'Deployment Vercel Production');
    } else {
      run('npx', ['--yes', 'vercel@latest'], 'Deployment Vercel Preview');
    }
  })();
}

(async () => {
  try {
    if (!hasTarget) {
      console.log('Pilih target sinkronisasi secara eksplisit:');
      console.log('  npm run sync -- --github      Push hanya branch Git yang sedang aktif');
      console.log('  npm run sync -- --gas         Push dan deploy Google Apps Script');
      console.log('  npm run sync -- --preview     Buat deployment Vercel Preview');
      console.log('  npm run sync -- --all         Apps Script + branch Git aktif + Vercel Preview');
      console.log('  npm run sync -- --production  Deployment Production dengan konfirmasi');
      return;
    }

    if (doGas) gasSync();
    if (doGithub) gitSync();
    if (doPreview) await vercelSync('preview');
    if (doProduction) await vercelSync('production');

    console.log('\nProses sinkronisasi yang dipilih selesai. Periksa hasil setiap layanan.');
  } catch (error) {
    console.error(`\nSinkronisasi terhenti: ${error.message}`);
    process.exitCode = 1;
  }
})();
