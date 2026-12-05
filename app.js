'use strict';

const STORAGE_KEY = 'digital-light-wallet:v2';
const THEME_KEY = 'digital-light-wallet:theme';
const DEFAULT_BUDGET = 5000000;
const MAX_AMOUNT = 1000000000000;
const CATEGORIES = {
  income: ['Gaji', 'Bonus', 'Usaha', 'Investasi', 'Hadiah', 'Lainnya'],
  expense: ['Makanan', 'Transportasi', 'Tempat tinggal', 'Tagihan', 'Belanja', 'Kesehatan', 'Pendidikan', 'Hiburan', 'Keluarga', 'Lainnya'],
};

const state = { transactions: [], budget: DEFAULT_BUDGET, mode: 'local', cloudConfigured: false, authenticated: false, user: null, permissions: [], loginMode: 'legacy', busy: false };
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));
const money = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });

function jakartaDate() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const get = (type) => parts.find((part) => part.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}
function formatMoney(value) { return money.format(Number(value) || 0); }
function formatDate(value) {
  const date = new Date(`${value}T00:00:00+07:00`);
  if (Number.isNaN(date.getTime())) return value || '—';
  return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(date);
}
function monthKey(date) { return String(date || '').slice(0, 7); }
function getMonthLabel(key, short = true) {
  const date = new Date(`${key}-01T00:00:00+07:00`);
  return new Intl.DateTimeFormat('id-ID', { month: short ? 'short' : 'long', year: '2-digit', timeZone: 'Asia/Jakarta' }).format(date);
}
function loadLocal() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    state.transactions = Array.isArray(parsed.transactions) ? parsed.transactions.filter(isValidTransaction) : [];
    state.budget = validBudget(parsed.budget) ? Number(parsed.budget) : DEFAULT_BUDGET;
  } catch (_) {
    state.transactions = [];
    state.budget = DEFAULT_BUDGET;
  }
}
function saveLocal() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ transactions: state.transactions, budget: state.budget }));
}
function validBudget(value) { return Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= MAX_AMOUNT; }
function isValidTransaction(tx) {
  return tx && typeof tx.id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(String(tx.date)) && ['income', 'expense'].includes(tx.type) && typeof tx.category === 'string' && Number.isFinite(Number(tx.amount)) && Number(tx.amount) > 0 && Number(tx.amount) <= MAX_AMOUNT;
}
function sortedTransactions(list = state.transactions) {
  return [...list].sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.id).localeCompare(String(a.id)));
}
function saveLocalTransaction(tx) {
  const index = state.transactions.findIndex((item) => item.id === tx.id);
  if (index >= 0) state.transactions[index] = tx;
  else state.transactions.push(tx);
  saveLocal();
}
async function api(action, payload = {}) {
  const response = await fetch('/api/wallet', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, payload }),
  });
  let result;
  try { result = await response.json(); } catch (_) { throw new Error('Respons server tidak dapat dibaca.'); }
  if (response.status === 401) { showAuthScreen(result.message || 'Sesi login berakhir. Silakan login kembali.'); throw new Error(result.message || 'Silakan login kembali.'); }
  if (!response.ok || result.status !== 'success') throw new Error(result.message || 'Operasi cloud gagal.');
  return result;
}
function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove('show'), 3200);
}
function setConnectionMode(mode) {
  state.mode = mode;
  const pill = $('#connection-pill');
  pill.classList.toggle('cloud', mode === 'cloud');
  $('#connection-label').textContent = mode === 'cloud' ? 'Cloud tersinkron' : 'Mode lokal';
  $('#settings-status-dot').style.background = mode === 'cloud' ? '#20a27d' : '#c39a43';
  $('#settings-mode-title').textContent = mode === 'cloud' ? 'Terhubung ke cloud' : 'Mode lokal';
  $('#settings-mode-description').textContent = mode === 'cloud' ? 'Data tersimpan pada Google Sheets melalui backend aman.' : 'Data disimpan pada browser/perangkat ini.';
}
function can(permission) {
  // Static/offline preview remains usable locally; authenticated cloud sessions are server-authorized.
  if (!state.authenticated) return true;
  return state.permissions.includes(permission);
}
function applyLoginMode() {
  const individual = state.loginMode === 'individual';
  $('#login-username-field').hidden = !individual;
  $('#login-username').required = individual;
  $('#auth-copy').textContent = individual
    ? 'Masuk menggunakan User ID dan password individual yang diberikan oleh administrator.'
    : 'Masukkan password akses untuk membuka ruang keuangan pribadi Anda.';
}
function applyPermissionUI() {
  const user = state.user;
  $('#account-section').hidden = !state.authenticated;
  $('#account-chip').hidden = !state.authenticated || !user;
  if (user) {
    const initial = String(user.name || user.username || 'U').trim().charAt(0).toUpperCase();
    $('.account-avatar').textContent = initial || 'U';
    $('#account-name').textContent = user.name || user.username || 'User';
    $('#account-role').textContent = user.roleLabel || user.role || 'Role';
    $('#settings-account-name').textContent = user.name || user.username || 'Sesi terautentikasi';
    $('#settings-account-role').textContent = (user.roleLabel || user.role || 'Role') + ' · ' + (user.username || '');
    const notes = {
      FINANCE_MAKER: 'Dapat membuat dan memperbarui transaksi. Penghapusan dan perubahan anggaran tidak diizinkan.',
      FINANCE_CHECKER: 'Akses baca untuk pemeriksaan. Persetujuan transaksi Maker–Checker belum diaktifkan pada build v2.1.',
      BUDGET_MANAGER: 'Dapat melihat transaksi dan mengelola anggaran bulanan.',
      AUDITOR: 'Akses baca dan ekspor untuk kebutuhan pemeriksaan.',
      VIEWER: 'Akses hanya untuk melihat ringkasan dan transaksi.',
      ADMINISTRATOR: 'Akses administratif operasional. Pengelolaan daftar akun tetap dilakukan melalui konfigurasi Vercel.',
      SYSTEM_OWNER: 'Pemilik sistem. Pengelolaan daftar akun dilakukan melalui konfigurasi Vercel.',
    };
    $('#account-permission-note').textContent = notes[user.role] || 'Hak akses dibatasi sesuai role akun.';
  }
  $('[data-permission]').forEach((element) => {
    element.hidden = !can(element.dataset.permission);
  });
  $('#transaction-actions-header').hidden = !can('update') && !can('delete');
}
function showAuthScreen(message = '') {
  $('#app-shell').hidden = true;
  $('#auth-screen').hidden = false;
  $('#login-error').textContent = message;
  applyLoginMode();
  if (!message.includes('belum dikonfigurasi')) {
    if (state.loginMode === 'individual') $('#login-username').focus();
    else $('#login-password').focus();
  }
}

async function initialize() {
  try {
    const sessionResponse = await fetch('/api/session', { headers: { Accept: 'application/json' }, cache: 'no-store' });
    const sessionInfo = await sessionResponse.json();
    state.loginMode = sessionInfo.loginMode || 'legacy';
    if (sessionInfo.loginRequired && !sessionInfo.authenticated) {
      state.authenticated = false;
      state.user = null;
      state.permissions = [];
      showAuthScreen(sessionInfo.message || 'Silakan login untuk melanjutkan.');
      return;
    }
    state.authenticated = Boolean(sessionInfo.authenticated);
    state.user = sessionInfo.user || null;
    state.permissions = state.user && Array.isArray(state.user.permissions) ? state.user.permissions : [];
  } catch (_) {
    // Local static preview has no /api/session route and intentionally falls back to local-only mode.
    state.authenticated = false;
    state.user = null;
    state.permissions = [];
    state.loginMode = 'legacy';
  }

  $('#auth-screen').hidden = true;
  $('#app-shell').hidden = false;
  applyLoginMode();
  applyPermissionUI();
  loadLocal();
  const theme = localStorage.getItem(THEME_KEY);
  if (theme === 'dark') document.body.classList.add('dark');
  $('#today-label').textContent = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(new Date());
  $('#year-label').textContent = String(new Date().getFullYear());
  populateMonthFilter();
  setConnectionMode('local');
  renderAll();

  try {
    const healthResponse = await fetch('/api/wallet?action=health', { headers: { Accept: 'application/json' } });
    const health = await healthResponse.json();
    state.cloudConfigured = Boolean(health.configured);
    if (state.cloudConfigured) {
      const data = await api('bootstrap');
      state.transactions = Array.isArray(data.data) ? data.data.filter(isValidTransaction) : [];
      state.budget = validBudget(data.budget) ? Number(data.budget) : DEFAULT_BUDGET;
      setConnectionMode('cloud');
      renderAll();
    }
  } catch (_) {
    state.cloudConfigured = false;
  }
}
function populateMonthFilter() {
  const select = $('#month-filter');
  const current = select.value || 'all';
  const keys = [...new Set(state.transactions.map((tx) => monthKey(tx.date)))].sort().reverse();
  select.innerHTML = '<option value="all">Semua tanggal</option>' + keys.map((key) => `<option value="${escapeHtml(key)}">${escapeHtml(getMonthLabel(key, false))}</option>`).join('');
  if (keys.includes(current)) select.value = current;
}
function renderAll() {
  populateMonthFilter();
  renderSummary();
  renderChart();
  renderBudget();
  renderRecent();
  renderTransactions();
}
function renderSummary() {
  const todayMonth = monthKey(jakartaDate());
  let total = 0, income = 0, expense = 0;
  state.transactions.forEach((tx) => {
    const amount = Number(tx.amount) || 0;
    total += tx.type === 'income' ? amount : -amount;
    if (monthKey(tx.date) === todayMonth) {
      if (tx.type === 'income') income += amount;
      else expense += amount;
    }
  });
  $('#balance-value').textContent = formatMoney(total);
  $('#income-value').textContent = formatMoney(income);
  $('#expense-value').textContent = formatMoney(expense);
  $('#remaining-value').textContent = formatMoney(state.budget - expense);
  $('#remaining-caption').textContent = state.budget === 0 ? 'Anggaran belum ditetapkan' : 'Sisa dari anggaran bulanan';
}
function renderBudget() {
  const currentMonth = monthKey(jakartaDate());
  const used = state.transactions.filter((tx) => tx.type === 'expense' && monthKey(tx.date) === currentMonth).reduce((sum, tx) => sum + Number(tx.amount), 0);
  const percent = state.budget > 0 ? Math.round((used / state.budget) * 100) : 0;
  const capped = Math.max(0, Math.min(100, percent));
  $('#budget-total').textContent = formatMoney(state.budget);
  $('#budget-used').textContent = `${formatMoney(used)} digunakan`;
  $('#budget-percent').textContent = `${percent}%`;
  $('#budget-progress').style.width = `${capped}%`;
  $('#budget-progress').style.background = percent > 100 ? '#c45f5f' : '';
  $('#budget-insight').innerHTML = percent > 100
    ? '<span class="insight-mark">!</span><span>Pengeluaran telah melewati anggaran. Tinjau kembali prioritas dan rencana belanja.</span>'
    : state.budget > 0 && percent >= 80
      ? '<span class="insight-mark">✦</span><span>Anda telah menggunakan sebagian besar anggaran. Pertimbangkan untuk mengendalikan pengeluaran berikutnya.</span>'
      : '<span class="insight-mark">✦</span><span>Gunakan anggaran sebagai panduan agar pengeluaran tetap sejalan dengan rencana.</span>';
  $('#budget-input').value = String(state.budget);
}
function renderChart() {
  const now = new Date(`${monthKey(jakartaDate())}-01T00:00:00+07:00`);
  const months = [];
  for (let i = 5; i >= 0; i--) {
    const date = new Date(now);
    date.setMonth(date.getMonth() - i);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    months.push({ key, label: getMonthLabel(key, true), income: 0, expense: 0 });
  }
  state.transactions.forEach((tx) => {
    const month = months.find((item) => item.key === monthKey(tx.date));
    if (month) month[tx.type] += Number(tx.amount) || 0;
  });
  const max = Math.max(1, ...months.flatMap((item) => [item.income, item.expense]));
  $('#monthly-chart').innerHTML = months.map((item) => `
    <div class="month-row"><span class="month-label">${escapeHtml(item.label)}</span><div class="month-bars" title="Pemasukan ${escapeHtml(formatMoney(item.income))}; Pengeluaran ${escapeHtml(formatMoney(item.expense))}">
      <div class="month-bar-line"><div class="month-bar-fill income" style="width:${Math.max(0, item.income / max * 100)}%"></div></div>
      <div class="month-bar-line"><div class="month-bar-fill expense" style="width:${Math.max(0, item.expense / max * 100)}%"></div></div>
    </div></div>`).join('');
}
function renderRecent() {
  const list = sortedTransactions().slice(0, 5);
  if (!list.length) {
    $('#recent-list').innerHTML = '<div class="empty-state"><span class="empty-icon">↗</span><strong>Belum ada transaksi</strong><p>Transaksi yang Anda catat akan muncul di sini.</p></div>';
    return;
  }
  $('#recent-list').innerHTML = list.map((tx) => `
    <div class="transaction-row"><span class="transaction-avatar ${tx.type}">${tx.type === 'income' ? '↙' : '↗'}</span>
      <div class="transaction-main"><strong>${escapeHtml(tx.category)}</strong><span>${escapeHtml(tx.note || formatDate(tx.date))}</span></div>
      <span class="transaction-category">${escapeHtml(formatDate(tx.date))}</span>
      <span class="transaction-money ${tx.type}">${tx.type === 'income' ? '+' : '−'} ${escapeHtml(formatMoney(tx.amount))}</span>
    </div>`).join('');
}
function renderTransactions() {
  const search = $('#search-input').value.trim().toLowerCase();
  const type = $('#type-filter').value;
  const month = $('#month-filter').value;
  const canEdit = can('update');
  const canDelete = can('delete');
  const showActions = canEdit || canDelete;
  $('#transaction-actions-header').hidden = !showActions;
  const filtered = sortedTransactions().filter((tx) => {
    const searchable = `${tx.category} ${tx.note || ''}`.toLowerCase();
    return (!search || searchable.includes(searchable)) && (type === 'all' || tx.type === type) && (month === 'all' || monthKey(tx.date) === month);
  });
  $('#transaction-count').textContent = `${filtered.length} transaksi`;
  if (!filtered.length) {
    $('#transaction-table').innerHTML = `<tr><td colspan="${showActions ? 6 : 5}"><div class="table-empty">Tidak ada transaksi yang sesuai.</div></td></tr>`;
    return;
  }
  $('#transaction-table').innerHTML = filtered.map((tx) => {
    const actions = [
      canEdit ? `<button type="button" data-edit="${escapeHtml(tx.id)}" aria-label="Edit transaksi">Edit</button>` : '',
      canDelete ? `<button type="button" data-delete="${escapeHtml(tx.id)}" aria-label="Hapus transaksi">Hapus</button>` : '',
    ].filter(Boolean).join('');
    return `
    <tr><td>${escapeHtml(formatDate(tx.date))}</td>
      <td><span class="table-description">${escapeHtml(tx.note || tx.category)}</span>${tx.note ? `<span class="table-note">${escapeHtml(tx.category)}</span>` : ''}</td>
      <td><span class="category-tag">${escapeHtml(tx.category)}</span></td>
      <td><span class="type-tag ${tx.type}">${tx.type === 'income' ? 'Pemasukan' : 'Pengeluaran'}</span></td>
      <td class="align-right amount-cell">${tx.type === 'income' ? '+' : '−'} ${escapeHtml(formatMoney(tx.amount))}</td>
      ${showActions ? `<td class="align-right"><div class="row-actions">${actions || '—'}</div></td>` : ''}
    </tr>`;
  }).join('');
}
function populateCategories(type, selected = '') {
  const options = CATEGORIES[type] || CATEGORIES.expense;
  $('#transaction-category').innerHTML = options.map((item) => `<option value="${escapeHtml(item)}" ${item === selected ? 'selected' : ''}>${escapeHtml(item)}</option>`).join('');
  if (selected && !options.includes(selected)) $('#transaction-category').add(new Option(selected, selected, true, true));
}
function openTransaction(tx = null) {
  if (tx && !can('update')) return showToast('Role Anda tidak diizinkan mengubah transaksi.');
  if (!tx && !can('create')) return showToast('Role Anda tidak diizinkan membuat transaksi.');
  $('#transaction-form').reset();
  $('#transaction-id').value = tx ? tx.id : '';
  $('#transaction-modal').hidden = false;
  $('#modal-title').textContent = tx ? 'Edit transaksi' : 'Tambah transaksi';
  $('input[name="type"][value="' + (tx ? tx.type : 'income') + '"]').checked = true;
  $('#transaction-date').value = tx ? tx.date : jakartaDate();
  $('#transaction-amount').value = tx ? String(tx.amount) : '';
  $('#transaction-note').value = tx ? (tx.note || '') : '';
  populateCategories(tx ? tx.type : 'income', tx ? tx.category : '');
  $('#save-transaction-button').textContent = tx ? 'Simpan perubahan' : 'Simpan transaksi';
  $('#transaction-amount').focus();
}
function closeTransaction() { $('#transaction-modal').hidden = true; }
function openSettings() { $('#settings-modal').hidden = false; $('#budget-input').value = String(state.budget); }
function closeSettings() { $('#settings-modal').hidden = true; }
async function logout() {
  try { await fetch('/api/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); } catch (_) {}
  state.authenticated = false;
  state.user = null;
  state.permissions = [];
  showAuthScreen('Anda telah keluar. Silakan login kembali.');
}
function makeId() { return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`; }

async function submitTransaction(event) {
  event.preventDefault();
  if (state.busy) return;
  const type = $('input[name="type"]:checked').value;
  const tx = {
    id: $('#transaction-id').value || makeId(),
    date: $('#transaction-date').value,
    type,
    category: $('#transaction-category').value,
    amount: Number($('#transaction-amount').value),
    note: $('#transaction-note').value.trim(),
  };
  if (!isValidTransaction(tx) || tx.note.length > 500) return showToast('Periksa kembali tanggal, kategori, dan jumlah transaksi.');
  const isEdit = Boolean($('#transaction-id').value);
  if (!can(isEdit ? 'update' : 'create')) return showToast('Role Anda tidak memiliki izin untuk menyimpan perubahan ini.');
  await withBusy(async () => {
    if (state.mode === 'cloud') {
      await api(isEdit ? 'update' : 'save', tx);
      const current = state.transactions.findIndex((item) => item.id === tx.id);
      if (current >= 0) state.transactions[current] = tx;
      else state.transactions.push(tx);
    } else {
      saveLocalTransaction(tx);
    }
    closeTransaction();
    renderAll();
    showToast(isEdit ? 'Transaksi berhasil diperbarui.' : 'Transaksi berhasil disimpan.');
  });
}
async function withBusy(task) {
  state.busy = true;
  const submit = $('#save-transaction-button');
  if (submit) submit.disabled = true;
  try { await task(); }
  catch (error) { showToast(error.message || 'Terjadi kesalahan. Data belum tersimpan.'); }
  finally { state.busy = false; if (submit) submit.disabled = false; }
}
async function deleteTransaction(id) {
  if (!can('delete')) return showToast('Role Anda tidak diizinkan menghapus transaksi.');
  const tx = state.transactions.find((item) => item.id === id);
  if (!tx || !window.confirm(`Hapus transaksi ${tx.category} sebesar ${formatMoney(tx.amount)}?`)) return;
  await withBusy(async () => {
    if (state.mode === 'cloud') await api('delete', { id });
    state.transactions = state.transactions.filter((item) => item.id !== id);
    if (state.mode === 'local') saveLocal();
    renderAll();
    showToast('Transaksi berhasil dihapus.');
  });
}
async function saveBudget(event) {
  event.preventDefault();
  if (!can('manageBudget')) return showToast('Role Anda tidak diizinkan mengubah anggaran.');
  const amount = Number($('#budget-input').value);
  if (!validBudget(amount)) return showToast('Nilai anggaran tidak valid.');
  await withBusy(async () => {
    if (state.mode === 'cloud') await api('setBudget', { amount });
    state.budget = amount;
    if (state.mode === 'local') saveLocal();
    renderAll();
    showToast('Anggaran bulanan berhasil disimpan.');
  });
}
async function testConnection() {
  try {
    const response = await fetch('/api/wallet?action=health', { headers: { Accept: 'application/json' } });
    const health = await response.json();
    if (!health.configured) throw new Error('Backend belum dikonfigurasi di Vercel.');
    const data = await api('bootstrap');
    state.transactions = Array.isArray(data.data) ? data.data.filter(isValidTransaction) : [];
    state.budget = validBudget(data.budget) ? Number(data.budget) : DEFAULT_BUDGET;
    state.cloudConfigured = true;
    setConnectionMode('cloud');
    renderAll();
    showToast('Koneksi cloud berhasil diuji.');
  } catch (error) {
    showToast(error.message || 'Tes koneksi gagal.');
  }
}
function downloadFile(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = filename; document.body.appendChild(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function exportCsv() {
  if (!can('export')) return showToast('Role Anda tidak diizinkan mengekspor data.');
  const rows = [['Tanggal', 'Tipe', 'Kategori', 'Jumlah', 'Keterangan'], ...sortedTransactions().map((tx) => [tx.date, tx.type === 'income' ? 'Pemasukan' : 'Pengeluaran', tx.category, tx.amount, tx.note || ''])];
  const csv = '\uFEFF' + rows.map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n');
  downloadFile(`digital-light-wallet-transaksi-${jakartaDate()}.csv`, csv, 'text/csv;charset=utf-8');
  showToast('File CSV berhasil disiapkan.');
}
function exportJson() {
  if (!can('export')) return showToast('Role Anda tidak diizinkan membuat backup.');
  const backup = { application: 'Digital Light Wallet', version: 2, exportedAt: new Date().toISOString(), budget: state.budget, transactions: sortedTransactions() };
  downloadFile(`digital-light-wallet-backup-${jakartaDate()}.json`, JSON.stringify(backup, null, 2), 'application/json');
  showToast('Backup JSON berhasil disiapkan.');
}
async function importJson(file) {
  if (!can('import')) return showToast('Role Anda tidak diizinkan mengimpor backup.');
  try {
    const parsed = JSON.parse(await file.text());
    if (!parsed || !Array.isArray(parsed.transactions) || parsed.transactions.length > 1000) throw new Error('Format backup tidak sesuai atau jumlah transaksi melebihi 1.000.');
    const incoming = parsed.transactions.filter(isValidTransaction);
    if (incoming.length !== parsed.transactions.length) throw new Error('Backup berisi transaksi yang tidak valid. Tidak ada data yang diimpor.');
    if (!validBudget(parsed.budget)) throw new Error('Nilai anggaran dalam backup tidak valid.');
    if (!window.confirm(`Impor ${incoming.length} transaksi? Data yang memiliki ID sama akan diperbarui.`)) return;
    await withBusy(async () => {
      if (state.mode === 'cloud') {
        for (const tx of incoming) {
          const exists = state.transactions.some((item) => item.id === tx.id);
          await api(exists ? 'update' : 'save', tx);
        }
        await api('setBudget', { amount: Number(parsed.budget) });
      }
      const byId = new Map(state.transactions.map((tx) => [tx.id, tx]));
      incoming.forEach((tx) => byId.set(tx.id, tx));
      state.transactions = [...byId.values()];
      state.budget = Number(parsed.budget);
      if (state.mode === 'local') saveLocal();
      renderAll();
      showToast(`${incoming.length} transaksi berhasil diimpor.`);
    });
  } catch (error) { showToast(error.message || 'File backup tidak dapat dibaca.'); }
}

// Form and filter events.
$('#transaction-form').addEventListener('submit', submitTransaction);
$('#login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = $('#login-button');
  const password = $('#login-password').value;
  const username = $('#login-username').value.trim();
  if (state.loginMode === 'individual' && !username) {
    $('#login-error').textContent = 'User ID wajib diisi.';
    $('#login-username').focus();
    return;
  }
  button.disabled = true;
  $('#login-error').textContent = '';
  const body = state.loginMode === 'individual' ? { username, password } : { password };
  try {
    const response = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const result = await response.json();
    if (!response.ok || !result.authenticated) throw new Error(result.message || 'Login gagal.');
    $('#login-password').value = '';
    $('#login-username').value = '';
    state.authenticated = true;
    state.user = result.user || null;
    state.permissions = state.user && Array.isArray(state.user.permissions) ? state.user.permissions : [];
    await initialize();
  } catch (error) { $('#login-error').textContent = error.message || 'Login gagal. Periksa User ID, password, dan konfigurasi server.'; }
  finally { button.disabled = false; }
});
$('#budget-form').addEventListener('submit', saveBudget);
$('#search-input').addEventListener('input', renderTransactions);
$('#type-filter').addEventListener('change', renderTransactions);
$('#month-filter').addEventListener('change', renderTransactions);
$$('input[name="type"]').forEach((radio) => radio.addEventListener('change', () => populateCategories(radio.value)));
$('#import-file').addEventListener('change', (event) => { const file = event.target.files && event.target.files[0]; if (file) importJson(file); event.target.value = ''; });
$('#transaction-table').addEventListener('click', (event) => {
  const edit = event.target.closest('[data-edit]');
  const del = event.target.closest('[data-delete]');
  if (edit) { const tx = state.transactions.find((item) => item.id === edit.dataset.edit); if (tx) openTransaction(tx); }
  if (del) deleteTransaction(del.dataset.delete);
});
document.addEventListener('click', (event) => {
  const actionElement = event.target.closest('[data-action]');
  if (!actionElement) return;
  const action = actionElement.dataset.action;
  if (action === 'new-transaction') openTransaction();
  if (action === 'close-transaction') closeTransaction();
  if (action === 'open-settings') openSettings();
  if (action === 'close-settings') closeSettings();
  if (action === 'edit-budget') { openSettings(); $('#budget-input').focus(); }
  if (action === 'test-connection') testConnection();
  if (action === 'logout') logout();
  if (action === 'export-csv') exportCsv();
  if (action === 'export-json') exportJson();
  if (action === 'import-json') $('#import-file').click();
  if (action === 'toggle-theme') {
    document.body.classList.toggle('dark');
    localStorage.setItem(THEME_KEY, document.body.classList.contains('dark') ? 'dark' : 'light');
  }
});
$('#transaction-modal').addEventListener('click', (event) => { if (event.target === $('#transaction-modal')) closeTransaction(); });
$('#settings-modal').addEventListener('click', (event) => { if (event.target === $('#settings-modal')) closeSettings(); });
document.addEventListener('keydown', (event) => { if (event.key === 'Escape') { closeTransaction(); closeSettings(); } });

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
initialize();
