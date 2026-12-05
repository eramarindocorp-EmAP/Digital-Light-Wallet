'use strict';

const crypto = require('node:crypto');
const readline = require('node:readline');
const { ROLE_LABELS, isKnownRole } = require('../lib/permissions');

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;

function prompt(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => rl.question(question, (answer) => { rl.close(); resolve(answer.trim()); }));
}

function readHidden(question) {
  return new Promise((resolve, reject) => {
    const input = process.stdin;
    const output = process.stdout;
    if (!input.isTTY || typeof input.setRawMode !== 'function') {
      reject(new Error('Input password tersembunyi Node.js tidak tersedia di terminal ini. Gunakan metode PowerShell Read-Host -AsSecureString di README.'));
      return;
    }
    let value = '';
    output.write(question);
    input.setRawMode(true);
    input.resume();
    input.setEncoding('utf8');
    const finish = (error) => {
      input.setRawMode(false);
      input.pause();
      input.removeListener('data', onData);
      output.write('\n');
      if (error) reject(error);
      else resolve(value);
    };
    const onData = (chunk) => {
      for (const char of chunk) {
        if (char === '\u0003') return finish(new Error('Dibatalkan.'));
        if (char === '\r' || char === '\n') return finish();
        if (char === '\u007f' || char === '\b') value = value.slice(0, -1);
        else if (char >= ' ') value += char;
      }
    };
    input.on('data', onData);
  });
}

async function main() {
  // PowerShell secure-input mode: secrets are passed through the child process environment
  // only for this invocation, then removed from this process immediately.
  const envPassword = process.env.DLW_USER_PASSWORD;
  const envUsername = process.env.DLW_USER_ID;
  const envName = process.env.DLW_USER_NAME;
  const envRole = process.env.DLW_USER_ROLE;
  delete process.env.DLW_USER_PASSWORD;
  delete process.env.DLW_USER_ID;
  delete process.env.DLW_USER_NAME;
  delete process.env.DLW_USER_ROLE;

  console.log('\nDIGITAL LIGHT WALLET — USER CREDENTIAL HASH\n');
  const username = String(envUsername || (await prompt('User ID (3–40 karakter): '))).trim().toLowerCase();
  const name = String(envName || (await prompt('Nama lengkap: '))).trim();
  const role = String(envRole || (await prompt('Role (' + Object.keys(ROLE_LABELS).join(' | ') + '): '))).trim().toUpperCase();

  if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw new Error('User ID tidak valid. Gunakan 3–40 karakter: huruf kecil, angka, titik, garis bawah, atau minus.');
  if (!name || name.length > 80) throw new Error('Nama wajib diisi (maksimal 80 karakter).');
  if (!isKnownRole(role)) throw new Error('Role tidak dikenal. Gunakan salah satu role yang ditampilkan.');

  const password = envPassword !== undefined ? String(envPassword) : await readHidden('Password baru (minimal 12 karakter; input tersembunyi): ');
  if (password.length < 12 || password.length > 512) throw new Error('Password harus 12–512 karakter.');
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, KEY_LENGTH, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: 64 * 1024 * 1024,
  });
  const passwordHash = [
    'scrypt',
    SCRYPT_N,
    SCRYPT_R,
    SCRYPT_P,
    salt.toString('base64url'),
    hash.toString('base64url'),
  ].join('$');
  const record = { id: username, username, name, role, passwordHash, active: true };
  console.log('\nSalin objek berikut ke array DLW_USERS_JSON di Vercel (jangan masukkan password asli):\n');
  console.log(JSON.stringify(record, null, 2));
  console.log('\nPassword tidak disimpan di file atau dicetak ke terminal.');
}

main().catch((error) => {
  console.error('\nGagal: ' + (error && error.message ? error.message : String(error)));
  process.exitCode = 1;
});
