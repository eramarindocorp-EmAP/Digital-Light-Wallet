/**
 * Digital Light Wallet — Google Apps Script data service.
 * All transaction operations require a shared secret stored in Script Properties.
 * The secret is held server-side by Vercel and is never sent to the browser.
 */
const DLW_HEADERS = ['ID', 'Tanggal', 'Tipe', 'Kategori', 'Jumlah', 'Keterangan', 'Dibuat Pada', 'Diperbarui Pada'];
const DLW_TRANSACTIONS_SHEET = 'Transactions';
const DLW_DEFAULT_BUDGET = 5000000;
const DLW_MAX_AMOUNT = 1000000000000;

function doGet(e) {
  const action = e && e.parameter ? String(e.parameter.action || 'health') : 'health';
  if (action !== 'health') return json_({ status: 'error', message: 'Gunakan endpoint POST untuk operasi data.' });
  return json_({ status: 'success', service: 'Digital Light Wallet API', ready: true });
}

function doPost(e) {
  try {
    const params = (e && e.parameter) ? e.parameter : {};
    const expected = PropertiesService.getScriptProperties().getProperty('DLW_API_SECRET') || '';
    const supplied = String(params.secret || '');
    if (!expected || !constantTimeEquals_(expected, supplied)) {
      return json_({ status: 'error', message: 'Akses tidak diizinkan.' });
    }

    const action = String(params.action || '');
    const payload = params.payload ? JSON.parse(params.payload) : {};
    let result;
    switch (action) {
      case 'bootstrap':
        result = { status: 'success', data: getTransactionsData_(), budget: getMonthlyBudget_() };
        break;
      case 'save':
        result = saveTransaction_(payload);
        break;
      case 'update':
        result = updateTransaction_(payload);
        break;
      case 'delete':
        result = deleteTransaction_(String(payload.id || ''));
        break;
      case 'setBudget':
        result = saveMonthlyBudget_(payload.amount);
        break;
      default:
        result = { status: 'error', message: 'Operasi tidak dikenal.' };
    }
    return json_(result);
  } catch (error) {
    return json_({ status: 'error', message: safeErrorMessage_(error) });
  }
}

/** Run once in the Apps Script editor to create the wallet spreadsheet. */
function setupWallet() {
  const props = PropertiesService.getScriptProperties();
  let id = props.getProperty('SPREADSHEET_ID');
  let spreadsheet;
  if (id) {
    spreadsheet = SpreadsheetApp.openById(id);
  } else {
    spreadsheet = SpreadsheetApp.create('Digital Light Wallet — Data');
    id = spreadsheet.getId();
    props.setProperty('SPREADSHEET_ID', id);
  }
  ensureTransactionsSheet_(spreadsheet);
  return 'Wallet siap. Spreadsheet: ' + spreadsheet.getUrl();
}

/** Run once in the Apps Script editor. Copy DLW_API_SECRET from the execution log to Vercel Environment Variables. */
function generateApiSecret() {
  const secret = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('DLW_API_SECRET', secret);
  console.log('DLW_API_SECRET=' + secret);
  return 'API secret dibuat. Buka Execution log, lalu salin nilainya ke Vercel Environment Variables. Jangan masukkan secret ke browser atau GitHub.';
}

function testConnection() {
  try {
    const sheet = getTransactionsSheet_();
    return { status: 'success', message: 'Terhubung ke spreadsheet: ' + sheet.getParent().getName() };
  } catch (error) {
    return { status: 'error', message: safeErrorMessage_(error) };
  }
}

function getTransactionsData_() {
  const sheet = getTransactionsSheet_();
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];
  const values = sheet.getRange(2, 1, Math.min(lastRow - 1, 10000), DLW_HEADERS.length).getValues();
  return values.filter(function (row) { return row[0] !== '' && row[0] != null; }).map(function (row) {
    return {
      id: String(row[0]),
      date: row[1] instanceof Date ? Utilities.formatDate(row[1], Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(row[1]),
      type: String(row[2]),
      category: String(row[3]),
      amount: Number(row[4]),
      note: String(row[5] || '')
    };
  });
}

function getMonthlyBudget_() {
  const raw = PropertiesService.getScriptProperties().getProperty('MONTHLY_BUDGET');
  return raw == null ? DLW_DEFAULT_BUDGET : Number(raw);
}

function saveMonthlyBudget_(amount) {
  const value = Number(amount);
  if (!Number.isFinite(value) || value < 0 || value > DLW_MAX_AMOUNT) throw new Error('Anggaran tidak valid.');
  PropertiesService.getScriptProperties().setProperty('MONTHLY_BUDGET', String(value));
  return { status: 'success', budget: value };
}

function saveTransaction_(payload) {
  const tx = validateTransaction_(payload);
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = getTransactionsSheet_();
    const now = new Date();
    sheet.appendRow([safeCellText_(tx.id), tx.date, tx.type, safeCellText_(tx.category), tx.amount, safeCellText_(tx.note), now, now]);
    return { status: 'success', id: tx.id };
  } finally {
    lock.releaseLock();
  }
}

function updateTransaction_(payload) {
  const tx = validateTransaction_(payload);
  if (!tx.id) throw new Error('ID transaksi wajib diisi.');
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = getTransactionsSheet_();
    const lastRow = sheet.getLastRow();
    if (lastRow <= 1) return { status: 'not_found' };
    const ids = sheet.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0]) === tx.id) {
        const createdAt = sheet.getRange(i + 2, 7).getValue();
        sheet.getRange(i + 2, 1, 1, DLW_HEADERS.length).setValues([[
          safeCellText_(tx.id), tx.date, tx.type, safeCellText_(tx.category), tx.amount, safeCellText_(tx.note), createdAt || new Date(), new Date()
        ]]);
        return { status: 'success' };
      }
    }
    return { status: 'not_found' };
  } finally {
    lock.releaseLock();
  }
}

function deleteTransaction_(id) {
  if (!id || id.length > 100) throw new Error('ID transaksi tidak valid.');
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = getTransactionsSheet_();
    const lastRow = sheet.getLastRow();
    if (lastRow <= 1) return { status: 'not_found' };
    const ids = sheet.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0]) === id) {
        sheet.deleteRow(i + 2);
        return { status: 'success' };
      }
    }
    return { status: 'not_found' };
  } finally {
    lock.releaseLock();
  }
}

function validateTransaction_(payload) {
  if (!payload || typeof payload !== 'object') throw new Error('Data transaksi tidak valid.');
  const id = String(payload.id || Utilities.getUuid());
  const date = String(payload.date || '');
  const type = String(payload.type || '');
  const category = String(payload.category || '').trim();
  const amount = Number(payload.amount);
  const note = String(payload.note || '').trim();
  if (id.length > 100 || !/^[A-Za-z0-9_-]+$/.test(id)) throw new Error('ID transaksi tidak valid.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Utilities.formatDate(new Date(date + 'T00:00:00Z'), 'UTC', 'yyyy-MM-dd') !== date) throw new Error('Tanggal harus menggunakan tanggal valid dengan format YYYY-MM-DD.');
  if (type !== 'income' && type !== 'expense') throw new Error('Tipe transaksi tidak valid.');
  if (!category || category.length > 60) throw new Error('Kategori wajib diisi (maksimal 60 karakter).');
  if (!Number.isFinite(amount) || amount <= 0 || amount > DLW_MAX_AMOUNT) throw new Error('Jumlah transaksi tidak valid.');
  if (note.length > 500) throw new Error('Keterangan maksimal 500 karakter.');
  return { id: id, date: date, type: type, category: category, amount: amount, note: note };
}

function getTransactionsSheet_() {
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!id) throw new Error('Spreadsheet belum disiapkan. Jalankan setupWallet() di Apps Script editor.');
  const spreadsheet = SpreadsheetApp.openById(id);
  return ensureTransactionsSheet_(spreadsheet);
}

function ensureTransactionsSheet_(spreadsheet) {
  let sheet = spreadsheet.getSheetByName(DLW_TRANSACTIONS_SHEET);
  if (!sheet) sheet = spreadsheet.insertSheet(DLW_TRANSACTIONS_SHEET);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, DLW_HEADERS.length).setValues([DLW_HEADERS]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, DLW_HEADERS.length).setFontWeight('bold').setBackground('#102b3f').setFontColor('#ffffff');
    sheet.setColumnWidths(1, DLW_HEADERS.length, 150);
    sheet.setColumnWidth(6, 280);
    sheet.getRange('E:E').setNumberFormat('#,##0');
    sheet.getRange('G:H').setNumberFormat('yyyy-mm-dd hh:mm:ss');
  }
  return sheet;
}

function safeCellText_(value) {
  const text = String(value || '').trim();
  return /^[=+@\-]/.test(text) ? "'" + text : text;
}

function constantTimeEquals_(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

function safeErrorMessage_(error) {
  return error && error.message ? String(error.message).slice(0, 300) : 'Terjadi kesalahan pada layanan wallet.';
}
