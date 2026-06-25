// ============================================================
// EXPENSE & BUDGET VISUALIZER — app.js
// Vanilla JS, no frameworks. Data stored in localStorage.
// ============================================================

// ===== CONSTANTS =====

const STORAGE_KEY = 'ebv_transactions';
const BUDGET_KEY  = 'ebv_budget';

const CATEGORY_COLORS = {
  Makanan:      '#F97316',
  Transportasi: '#3B82F6',
  Belanja:      '#EC4899',
  Hiburan:      '#8B5CF6',
  Kesehatan:    '#22C55E',
  Tagihan:      '#EAB308',
  Pendidikan:   '#06B6D4',
  Lainnya:      '#9CA3AF',
};

const CATEGORY_ICONS = {
  Makanan:      '🍔',
  Transportasi: '🚗',
  Belanja:      '🛍️',
  Hiburan:      '🎮',
  Kesehatan:    '💊',
  Tagihan:      '💡',
  Pendidikan:   '📚',
  Lainnya:      '📦',
};

// ===== STATE =====

let transactions  = [];
let budget        = 0;
let currentType   = 'expense';
let currentFilter = 'all';
let toastTimer    = null;

// ===== LOCAL STORAGE =====

function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    transactions = raw ? JSON.parse(raw) : [];
  } catch (e) {
    transactions = [];
  }

  try {
    budget = parseFloat(localStorage.getItem(BUDGET_KEY)) || 0;
  } catch (e) {
    budget = 0;
  }
}

function saveData() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
}

// ===== FORMATTERS =====

function formatRp(n) {
  return 'Rp ' + Math.abs(n).toLocaleString('id-ID');
}

function formatDate(iso) {
  return new Date(iso).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

// Escape HTML to prevent XSS in dynamic content
function escHtml(s) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ===== TYPE TOGGLE (Expense / Income) =====

function setType(type) {
  currentType = type;

  const btnExp   = document.getElementById('btnExpense');
  const btnInc   = document.getElementById('btnIncome');
  const catGroup = document.getElementById('categoryGroup');

  if (type === 'expense') {
    btnExp.className   = 'type-btn active-exp';
    btnInc.className   = 'type-btn';
    catGroup.style.display = '';
  } else {
    btnInc.className   = 'type-btn active-inc';
    btnExp.className   = 'type-btn';
    catGroup.style.display = 'none';
  }
}

// ===== ADD TRANSACTION =====

function addTransaction() {
  const desc   = document.getElementById('txDesc').value.trim();
  const amount = parseFloat(document.getElementById('txAmount').value);
  const cat    = document.getElementById('txCategory').value;

  if (!desc)             return showToast('Masukkan deskripsi transaksi!');
  if (!amount || amount <= 0) return showToast('Masukkan jumlah yang valid!');

  const tx = {
    id:       Date.now(),
    desc,
    amount,
    type:     currentType,
    category: currentType === 'expense' ? cat : 'Pemasukan',
    date:     new Date().toISOString(),
  };

  transactions.unshift(tx);
  saveData();
  render();

  // Clear form inputs after adding
  document.getElementById('txDesc').value   = '';
  document.getElementById('txAmount').value = '';

  const msg = currentType === 'expense'
    ? '✅ Pengeluaran ditambahkan!'
    : '✅ Pemasukan ditambahkan!';
  showToast(msg);
}

// ===== DELETE TRANSACTION =====

function deleteTransaction(id) {
  transactions = transactions.filter(t => t.id !== id);
  saveData();
  render();
  showToast('🗑️ Transaksi dihapus');
}

function clearAll() {
  if (!transactions.length) return showToast('Tidak ada transaksi!');
  if (!confirm('Hapus semua transaksi? Tindakan ini tidak bisa dibatalkan.')) return;

  transactions = [];
  saveData();
  render();
  showToast('🗑️ Semua transaksi dihapus');
}

// ===== FILTER =====

function setFilter(filter, btn) {
  currentFilter = filter;
  document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  renderList();
}

// ===== RENDER (master) =====

function render() {
  renderBalance();
  renderChart();
  renderBudget();
  renderList();
}

// ===== RENDER: BALANCE =====

function renderBalance() {
  const income  = transactions
    .filter(t => t.type === 'income')
    .reduce((sum, t) => sum + t.amount, 0);

  const expense = transactions
    .filter(t => t.type === 'expense')
    .reduce((sum, t) => sum + t.amount, 0);

  const balance = income - expense;
  const el      = document.getElementById('balanceDisplay');

  el.className  = 'balance-amount ' + (balance >= 0 ? 'positive' : 'negative');
  el.textContent = (balance < 0 ? '-' : '') + formatRp(balance);

  document.getElementById('totalIncome').textContent  = formatRp(income);
  document.getElementById('totalExpense').textContent = formatRp(expense);
}

// ===== RENDER: BUDGET PROGRESS =====

function renderBudget() {
  const expense = transactions
    .filter(t => t.type === 'expense')
    .reduce((sum, t) => sum + t.amount, 0);

  const bar   = document.getElementById('progressBar');
  const label = document.getElementById('progressLabel');
  const pct   = document.getElementById('progressPct');

  if (!budget) {
    bar.style.width   = '0%';
    label.textContent = 'Belum ada budget';
    pct.textContent   = '';
    return;
  }

  const ratio = Math.min(expense / budget, 1);
  const perc  = Math.round(ratio * 100);

  bar.style.width      = perc + '%';
  bar.style.background = perc >= 90
    ? 'var(--expense)'
    : perc >= 70
      ? '#F97316'
      : 'var(--income)';

  label.textContent = formatRp(expense) + ' / ' + formatRp(budget);
  pct.textContent   = perc + '%';

  // Keep modal input in sync
  document.getElementById('budgetInput').value = budget;
}

// ===== RENDER: TRANSACTION LIST =====

function renderList() {
  const list     = document.getElementById('txList');
  const filtered = currentFilter === 'all'
    ? transactions
    : transactions.filter(t => t.type === currentFilter);

  if (!filtered.length) {
    list.innerHTML = '<div class="tx-empty">Tidak ada transaksi</div>';
    return;
  }

  list.innerHTML = filtered.map(t => {
    const isExp = t.type === 'expense';
    const color = CATEGORY_COLORS[t.category] || '#9CA3AF';
    const icon  = isExp ? (CATEGORY_ICONS[t.category] || '📦') : '💵';
    const sign  = isExp ? '-' : '+';
    const clr   = isExp ? 'var(--expense)' : 'var(--income)';

    return `
      <div class="tx-item">
        <div class="tx-icon" style="background:${color}20; color:${color};">${icon}</div>
        <div class="tx-info">
          <div class="tx-desc">${escHtml(t.desc)}</div>
          <div class="tx-meta">${isExp ? t.category : 'Pemasukan'}</div>
        </div>
        <div class="tx-right">
          <div class="tx-amount" style="color:${clr};">${sign}${formatRp(t.amount)}</div>
          <div class="tx-date">${formatDate(t.date)}</div>
        </div>
        <button class="tx-delete" onclick="deleteTransaction(${t.id})" title="Hapus">✕</button>
      </div>`;
  }).join('');
}

// ===== RENDER: DONUT CHART =====

function renderChart() {
  const expenses = transactions.filter(t => t.type === 'expense');
  const empty    = document.getElementById('chartEmpty');
  const content  = document.getElementById('chartContent');

  if (!expenses.length) {
    empty.style.display   = '';
    content.style.display = 'none';
    return;
  }

  empty.style.display   = 'none';
  content.style.display = '';

  // Aggregate spending by category
  const catMap = {};
  expenses.forEach(t => {
    catMap[t.category] = (catMap[t.category] || 0) + t.amount;
  });

  const cats   = Object.keys(catMap);
  const values = cats.map(c => catMap[c]);
  const total  = values.reduce((s, v) => s + v, 0);
  const colors = cats.map(c => CATEGORY_COLORS[c] || '#9CA3AF');

  document.getElementById('chartTotal').textContent = formatRp(total);

  // Draw donut via Canvas API
  const canvas = document.getElementById('donutChart');
  const ctx    = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const cx = W / 2, cy = H / 2;
  const outerR = W * 0.44;
  const innerR = W * 0.27;

  ctx.clearRect(0, 0, W, H);

  let startAngle = -Math.PI / 2;
  values.forEach((v, i) => {
    const slice = (v / total) * 2 * Math.PI;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, outerR, startAngle, startAngle + slice);
    ctx.closePath();
    ctx.fillStyle = colors[i];
    ctx.fill();
    startAngle += slice;
  });

  // Cut out center hole to create donut shape
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, 2 * Math.PI);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();

  // Build legend
  document.getElementById('chartLegend').innerHTML = cats.map((c, i) => {
    const perc = Math.round((values[i] / total) * 100);
    return `
      <div class="legend-item">
        <div class="legend-dot" style="background:${colors[i]};"></div>
        <span>${CATEGORY_ICONS[c] || '📦'} ${c} (${perc}%)</span>
      </div>`;
  }).join('');
}

// ===== BUDGET MODAL =====

function openBudgetModal() {
  document.getElementById('budgetInput').value = budget || '';
  document.getElementById('budgetModal').classList.add('open');
}

function closeBudgetModal() {
  document.getElementById('budgetModal').classList.remove('open');
}

function saveBudget() {
  const val = parseFloat(document.getElementById('budgetInput').value);
  if (!val || val <= 0) return showToast('Masukkan budget yang valid!');

  budget = val;
  localStorage.setItem(BUDGET_KEY, budget);
  closeBudgetModal();
  renderBudget();
  showToast('✅ Budget disimpan!');
}

// ===== TOAST NOTIFICATION =====

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

// ===== EVENT LISTENERS =====

// Close modal when clicking the backdrop
document.getElementById('budgetModal').addEventListener('click', function (e) {
  if (e.target === this) closeBudgetModal();
});

// Submit form with Enter key
['txDesc', 'txAmount'].forEach(id => {
  document.getElementById(id).addEventListener('keydown', e => {
    if (e.key === 'Enter') addTransaction();
  });
});

document.getElementById('budgetInput').addEventListener('keydown', e => {
  if (e.key === 'Enter') saveBudget();
});

// ===== INIT =====

loadData();
setType('expense');
render();
