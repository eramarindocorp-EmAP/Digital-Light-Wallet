# Digital Light Wallet — v2.0.1

Aplikasi pencatatan keuangan pribadi berbahasa Indonesia dengan frontend responsif, mode lokal, serta sinkronisasi Google Sheets melalui Google Apps Script dan Vercel serverless proxy.

## Fitur

- Ringkasan saldo keseluruhan, pemasukan, pengeluaran, dan sisa anggaran.
- Pencatatan pemasukan/pengeluaran, kategori, tanggal, keterangan, edit, dan hapus.
- Grafik arus kas enam bulan dan pemantauan anggaran bulanan.
- Pencarian dan filter transaksi.
- Ekspor CSV, backup/impor JSON, dan mode tema terang/gelap.
- Mode lokal memakai penyimpanan browser. Mode cloud menggunakan Google Sheets melalui serverless proxy Vercel.
- ZIP builder berbasis Node.js dan browser tanpa paket kompresi eksternal.

## Arsitektur

`Browser → Vercel Frontend → /api/wallet (server-side) → Google Apps Script → Google Sheets`

`DLW_API_SECRET` hanya disimpan di Google Apps Script Script Properties dan Vercel Environment Variables. Pengguna juga harus login dengan `DLW_ACCESS_PASSWORD`; Vercel menerbitkan cookie sesi `HttpOnly`, `SameSite=Strict` bertanda tangan `DLW_SESSION_SECRET` dengan masa berlaku delapan jam. Setiap endpoint data memverifikasi sesi dan origin. Secret backend tidak pernah dikirim ke browser. Endpoint Apps Script perlu di-deploy dengan akses `Anyone` agar proxy Vercel dapat menghubunginya; semua operasi data tetap memerlukan secret yang diverifikasi backend.

## Prasyarat

- Node.js 18 atau lebih baru.
- Akun Google untuk Apps Script dan Google Sheets.
- Akun GitHub/repository jika ingin sinkronisasi source code.
- Akun Vercel untuk hosting frontend dan fungsi `/api/wallet`.

## Mulai cepat

1. Buat proyek Google Apps Script baru di akun Anda dan salin **Script ID** dari Project Settings.
2. Jalankan `node connect.js`. Isi Script ID. Bila deployment Web App dan secret belum dibuat, biarkan dua kolom tersebut kosong. Isi URL repository GitHub bila ingin push otomatis.
3. Jalankan `node deploy-all.js` atau klik ganda `setup.bat` di Windows. Login Google saat diminta. Script akan memasang dependensi CLI seperlunya dan mengunggah source Apps Script. Jika remote GitHub sudah dikonfigurasi, source akan dikirim ke repository.
4. Buka editor Apps Script, jalankan `setupWallet()` satu kali untuk membuat spreadsheet, lalu jalankan `generateApiSecret()` satu kali. Setujui izin yang diminta Google.
5. Buka **Execution log** dan salin nilai `DLW_API_SECRET`. Buat deployment Web App dari Apps Script: **Execute as: Me** dan **Who has access: Anyone**. Simpan URL `/exec` yang dihasilkan.
6. Jalankan lagi `node connect.js`, masukkan Script ID, URL `/exec`, secret, serta URL GitHub jika tersedia.
7. Di Vercel, buat/tautkan project dari repository, lalu tambahkan Environment Variables berikut untuk **Production**:
   - `APPS_SCRIPT_URL` = URL Web App Google Apps Script `/exec`.
   - `DLW_API_SECRET` = secret yang sama dengan nilai Script Properties Apps Script.
   - `DLW_ACCESS_PASSWORD` = password unik minimal 16 karakter untuk membuka wallet.
   - `DLW_SESSION_SECRET` = kunci sesi acak minimal 64 karakter (dibuat otomatis oleh `node connect.js`).
8. Jalankan `node deploy-all.js` lagi dan setujui deployment Production setelah memastikan variabel Vercel sudah tersimpan. Setelah deployment, buka URL Vercel untuk menggunakan aplikasi.

## Menjalankan tanpa cloud

Jalankan frontend secara lokal dengan `npx serve .` atau `npm run dev`, lalu buka URL yang ditampilkan. Jika API cloud belum dikonfigurasi, aplikasi otomatis menggunakan localStorage pada browser tersebut. Data lokal tidak otomatis tersinkronisasi ke perangkat lain.

## Membuat ZIP

- Node.js: `node build-zip.js` atau `npm run build:zip`.
- Browser: buka `download-zip.html`, pilih folder utama proyek, lalu klik **Unduh ZIP Lengkap**.

Generator mengecualikan `.env`, `.env.local`, `.clasp.json`, `.clasprc.json`, `node_modules`, `.git`, `.vercel`, dan ZIP hasil sebelumnya.

## Pemeriksaan

Jalankan `npm test` untuk menguji autentikasi, cookie sesi, pemeriksaan origin, proteksi endpoint, dan logout. Jalankan `node doctor.js` untuk memeriksa struktur file dan konfigurasi lokal. Jalankan `node --check app.js`, `node --check api/wallet.js`, `node --check deploy-all.js`, `node --check sync.js`, `node --check connect.js`, `node --check doctor.js`, dan `node --check build-zip.js` untuk pemeriksaan sintaks JavaScript.

## Catatan keamanan

- Jangan commit atau membagikan `.env.local`, `DLW_API_SECRET`, `DLW_ACCESS_PASSWORD`, `DLW_SESSION_SECRET`, token, atau file login Google.
- Jangan mengirim secret backend atau password ke frontend atau menaruhnya pada source code. Login aplikasi menggunakan cookie `HttpOnly` yang bertanda tangan dan kedaluwarsa setelah delapan jam.
- Mode lokal menyimpan data pada localStorage browser tanpa enkripsi aplikasi; gunakan perangkat pribadi dan buat backup secara berkala.
- Uji dengan transaksi dummy terlebih dahulu sebelum memasukkan data keuangan pribadi.
- Deployment, otorisasi Google, GitHub, dan Vercel harus dilakukan dari komputer serta akun pemilik proyek. Paket ini menyiapkan skrip dan konfigurasi, tetapi tidak menyimpan kredensial akun.
