# Digital Light Wallet — v2.1.0 (Development Preview)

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




### Safe synchronization commands (v2.1)

Remote sync targets are now explicit. A bare `npm run sync` prints help and performs no remote action.

Run only the current feature branch to GitHub:

```powershell
git switch feature/dlw-v2.1-individual-rbac
git pull --ff-only
npm run sync -- --github
```

Optional targets:
- `npm run sync -- --gas`: push Apps Script source and update its configured deployment.
- `npm run sync -- --preview`: create a Vercel Preview from the current branch after linking the existing Vercel project.
- `npm run sync -- --all`: Apps Script + active Git branch + Vercel Preview.
- `npm run sync -- --production`: Production deployment; use only after release approval.

The GitHub sync preserves the currently checked-out branch. It blocks `main` and `sync/v2.0.1` unless `--allow-production` is explicitly provided. Never run the Production option while validating the v2.1 feature branch.

## v2.1 — Individual User & Role-Based Access Control (Preview)

The v2.1 development branch introduces individual identities and server-enforced role permissions. Production v2.0.1 remains unchanged until this branch is reviewed, tested, and explicitly merged.

### Individual account registry

For v2.1, configure a Vercel Environment Variable named `DLW_USERS_JSON` as a **Secret** for the environments that will be tested. Its value is a JSON array of account records. Do not place plaintext passwords in this variable.

Generate each password hash on a trusted local workstation:

On Windows PowerShell, use the secure-input method below if the Node.js hidden-input prompt does not accept keyboard input. This displays a protected PowerShell password prompt and supplies the secret only to the one child process; it is removed from the PowerShell environment immediately afterward.

```powershell
$env:DLW_USER_ID = "owner"
$env:DLW_USER_NAME = "Ir. Ferdynand Marthing"
$env:DLW_USER_ROLE = "SYSTEM_OWNER"

$securePassword = Read-Host "Password baru (minimal 12 karakter)" -AsSecureString
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)

try {
    $env:DLW_USER_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    npm run user:hash
}
finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
    Remove-Item Env:DLW_USER_PASSWORD -ErrorAction SilentlyContinue
    Remove-Item Env:DLW_USER_ID -ErrorAction SilentlyContinue
    Remove-Item Env:DLW_USER_NAME -ErrorAction SilentlyContinue
    Remove-Item Env:DLW_USER_ROLE -ErrorAction SilentlyContinue
    $securePassword.Dispose()
}
```

Alternatively, run `npm run user:hash` in a terminal that supports Node.js TTY raw input.

The utility prompts for User ID, display name, role, and a password entered without terminal echo. It prints one JSON account object containing a scrypt password hash. Add that object to the `DLW_USERS_JSON` array in Vercel. Do not commit account records, password hashes, or real credentials to GitHub.

Account record shape:

```json
{
  "id": "finance.maker",
  "username": "finance.maker",
  "name": "Finance Maker",
  "role": "FINANCE_MAKER",
  "passwordHash": "scrypt$16384$8$1$<salt>$<hash>",
  "active": true
}
```

Supported roles and permissions in v2.1:

| Role | Read | Create | Update | Delete | Manage budget | Export | Import |
|---|---:|---:|---:|---:|---:|---:|---:|
| SYSTEM_OWNER | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| ADMINISTRATOR | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| FINANCE_MAKER | Yes | Yes | Yes | No | No | Yes | No |
| FINANCE_CHECKER | Yes | No | No | No | No | Yes | No |
| BUDGET_MANAGER | Yes | No | No | No | Yes | Yes | No |
| AUDITOR | Yes | No | No | No | No | Yes | No |
| VIEWER | Yes | No | No | No | No | No | No |

The API checks the signed session role on the server before forwarding an operation to Google Apps Script. Hiding a button in the browser is only a usability aid; it is not the security boundary.

### Migration and deployment sequence

1. Keep the v2.1 feature branch and Preview deployment separate from Production.
2. Create one individual System Owner account first, using `npm run user:hash`.
3. Create a **separate Preview Google Apps Script project and test spreadsheet**. Do not point Vercel Preview at the Production Apps Script Web App URL or Production spreadsheet: Preview CRUD tests could otherwise change real financial records. In the Preview Apps Script project, run `setupWallet()`, run `generateApiSecret()`, and deploy its own Web App.
4. Set the Preview-only Vercel variables: `DLW_USERS_JSON`, `DLW_SESSION_SECRET`, `APPS_SCRIPT_URL` (the Preview Web App URL), and `DLW_API_SECRET` (the Preview Apps Script secret). Keep all secrets server-side.
5. Link the local checkout to the existing Vercel project with `vercel link`, then deploy with `npm run sync -- --preview`. Do not use the Production deployment option for this test.
6. Verify login, logout, session expiry, all seven roles, and forbidden actions against the test spreadsheet.
7. Add the remaining accounts only after the System Owner login works. Set `active: false` to disable an account; remove or disable it in the registry and redeploy to revoke future logins.
8. Run `npm test` and review the GitHub pull request before any Production merge.
9. For Production cutover, configure the Production `DLW_USERS_JSON` value and verify at least one owner account before merging/deploying. Individual registry mode takes priority over the legacy shared password mode. If the registry is malformed, login fails closed.

The legacy `DLW_ACCESS_PASSWORD` mode remains for transition compatibility only when `DLW_USERS_JSON` is not configured. It represents one shared SYSTEM_OWNER identity and does not provide individual accountability. Do not treat it as the target operating mode.

### v2.1 scope limits — not yet implemented

- **Maker–Checker approval is not active yet.** A FINANCE_CHECKER account is read/export-only in v2.1. Current create/update operations still post directly to the Transactions sheet. Approval states, independent approval actions, rejection, and prevention of self-approval require a separate workflow and data-schema release.
- **No in-app user administration screen.** Account creation, role changes, deactivation, and password rotation are handled by an authorized technical administrator through Vercel Environment Variables and redeployment.
- **No per-user ledger isolation.** All authenticated roles with Read permission can see the shared wallet ledger. Do not use this build for multiple legal entities or tenants that must not see one another's data.
- MFA, account recovery, persistent immutable audit events, login rate limiting, and automatic backup scheduling are not delivered by the v2.1 RBAC change. Continue the operational controls in the approved SOP until those capabilities are implemented and tested.
- The RBAC branch has not been approved for Production merely because a Preview deployment or automated test passes. Complete UAT and Director approval first.
