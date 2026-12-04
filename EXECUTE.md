# Panduan Eksekusi Digital Light Wallet

## Windows

1. Ekstrak `digital-light-wallet.zip` ke folder kerja.
2. Pastikan Node.js 18+ terpasang.
3. Jalankan `node connect.js` dan masukkan konfigurasi Apps Script. Pada setup pertama, URL Web App dan secret boleh dikosongkan.
4. Klik ganda `setup.bat` dan ikuti instruksi terminal.

## macOS / Linux / Terminal VS Code

```bash
node connect.js
node deploy-all.js
```

## Urutan konfigurasi cloud pertama kali

1. Source akan dikirim ke proyek Google Apps Script melalui CLASP.
2. Di editor Apps Script jalankan `setupWallet()` untuk membuat Google Spreadsheet.
3. Jalankan `generateApiSecret()` dan salin nilai `DLW_API_SECRET` dari Execution log.
4. Buat deployment Web App: Execute as **Me**, access **Anyone**. Salin URL `/exec`.
5. Jalankan `node connect.js` lagi untuk menyimpan URL dan secret ke `.env.local` lokal.
6. Di Vercel Project Settings → Environment Variables, tambahkan empat variabel untuk Production: `APPS_SCRIPT_URL`, `DLW_API_SECRET`, `DLW_ACCESS_PASSWORD` (minimal 16 karakter), dan `DLW_SESSION_SECRET` (minimal 64 karakter). `node connect.js` membuat session secret acak secara otomatis.
7. Jalankan `node deploy-all.js` lagi dan setujui deployment Vercel Production.

## Sinkronisasi setelah perubahan

```bash
node sync.js --gas
node sync.js --github
node sync.js --gas --github
node sync.js --gas --github --all
```

Opsi `--all` akan meminta konfirmasi sebelum deployment Production. Perubahan Apps Script yang di-push akan memperbarui deployment jika URL `/exec` sudah tercatat dalam `.env.local`.

## Hasil penggunaan

- **URL Vercel:** antarmuka utama Digital Light Wallet.
- **URL Apps Script `/exec`:** endpoint backend/health check, bukan halaman antarmuka.
- **Mode lokal:** dipilih otomatis jika backend Vercel belum dikonfigurasi.

## Penting

Deployment ke akun pribadi tidak dapat dilakukan hanya dari arsip lokal. Login Google, repository GitHub, Environment Variables Vercel, dan persetujuan deployment harus dijalankan oleh pemilik akun. Jangan pernah mengirim `.env.local`, `DLW_API_SECRET`, `DLW_ACCESS_PASSWORD`, atau `DLW_SESSION_SECRET` kepada pihak lain.
