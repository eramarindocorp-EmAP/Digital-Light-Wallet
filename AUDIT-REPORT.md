# Digital Light Wallet — Audit & Completion Report

**Versi paket:** 2.0.1
**Sumber audit:** `digital-light-wallet.zip` yang diunggah pengguna
**Status:** paket lokal dibangun ulang dan diuji; deployment akun eksternal belum dijalankan.

## Temuan pada arsip awal

- Arsip awal berisi 14 file, tetapi `index.html` hanya placeholder yang tidak menyediakan fungsi dompet.
- `package.json` memanggil `deploy-all.js`, `doctor.js`, `connect.js`, dan `sync.js` yang tidak ada dalam arsip awal.
- `setup.bat` dan `setup.sh` memanggil alur sinkronisasi yang tidak lengkap.
- Backend awal menerima operasi transaksi tanpa autentikasi aplikasi yang memadai.
- Konfigurasi awal mengaktifkan akses Web App anonim tanpa mekanisme pemeriksaan secret untuk operasi data.
- Generator ZIP `build-zip.js` dan `download-zip.html` belum tersedia.

## Perbaikan yang dibangun

- Frontend responsif untuk dashboard, saldo, transaksi, kategori, anggaran, grafik arus kas enam bulan, pencarian, filter, edit, hapus, CSV, backup JSON, import JSON, dan tema terang/gelap.
- Mode lokal menggunakan `localStorage`; mode cloud menggunakan Google Sheets melalui Apps Script dan Vercel serverless proxy.
- Endpoint Apps Script memeriksa `DLW_API_SECRET`, memvalidasi transaksi, menggunakan `LockService`, dan melindungi input teks dari formula spreadsheet.
- Aplikasi Vercel menggunakan `DLW_ACCESS_PASSWORD` dan `DLW_SESSION_SECRET` untuk login, cookie `HttpOnly`/`SameSite=Strict`, masa sesi delapan jam, pemeriksaan origin, dan proteksi pada endpoint data. Wallet API menolak permintaan tanpa sesi yang valid (fail-closed bila konfigurasi login belum ada).
- Secret API dan kredensial akses tidak ditaruh di frontend dan file `.env.local` diabaikan oleh Git.
- Konfigurasi CLASP membatasi upload Apps Script hanya pada `Code.gs` dan `appsscript.json`.
- Ditambahkan `connect.js`, `doctor.js`, `sync.js`, `deploy-all.js`, `build-zip.js`, `download-zip.html`, serta dokumentasi eksekusi.

## Hasil pengujian lokal

- Sintaks JavaScript: lulus untuk frontend, API routes, auth helper, dan skrip CLI.
- `Code.gs`: pemeriksaan sintaks JavaScript lulus setelah disalin ke file uji `.js`.
- Konfigurasi JSON: lulus parsing.
- `npm test`: 8 pengujian otomatis lulus (auth config, password comparison, signature/expiry sesi, same-origin policy, login cookie flags, penolakan password salah/cross-origin, wallet proxy tanpa sesi, dan logout).
- Auth + API proxy: smoke test login benar/salah, pembuatan dan verifikasi sesi, penolakan panggilan tanpa sesi, logout, dan konfigurasi backend Google tiruan lulus.
- ZIP Builder Node.js: berhasil menghasilkan arsip.
- Integritas ZIP: `unzip -t` lulus tanpa kesalahan.
- Doctor: struktur paket lulus pemeriksaan dasar; ID Apps Script dan kredensial cloud belum tersedia.

## Batas verifikasi

Belum dilakukan login ke akun Google, pembuatan Google Spreadsheet pada akun pengguna, deployment Web App, push ke GitHub, konfigurasi Environment Variables Vercel, atau deployment Production. Semua langkah tersebut memerlukan akses dan persetujuan melalui akun pemilik. Pengujian integrasi Google menggunakan backend tiruan, bukan akun Google aktif.

## Konfigurasi wajib sebelum data pribadi digunakan

Atur Environment Variables berikut pada Vercel Production:

- `APPS_SCRIPT_URL`
- `DLW_API_SECRET`
- `DLW_ACCESS_PASSWORD` (minimal 16 karakter, password unik)
- `DLW_SESSION_SECRET` (minimal 64 karakter, dihasilkan secara acak)

Simpan `DLW_API_SECRET` di Apps Script Project Settings → Script Properties dengan menjalankan `generateApiSecret()`. Deploy Web App dengan Execute as **Me** dan access **Anyone** agar proxy dapat mengaksesnya; operasi data tetap memerlukan secret. Password akses merupakan satu password bersama untuk instance wallet ini, bukan sistem akun multi-user. Rotasi `DLW_SESSION_SECRET` untuk mencabut semua sesi yang masih berlaku. Uji dahulu memakai transaksi dummy.
