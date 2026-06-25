// ============================================================
// EXPENSE & BUDGET VISUALIZER — app.js
// Features: custom categories, monthly summary, sort, 
//           spending limit highlight, dark/light mode toggle
// Vanilla JS only. All data in localStorage.
// ============================================================

// ===== STORAGE KEYS =====
const STORAGE_KEY   = 'ebv_transactions';
const BUDGET_KEY    = 'ebv_budget';
const CATEGORY_KEY  = 'ebv_categories';
const LIMIT_KEY     = 'ebv_limits';
const THEME_KEY     = 'ebv_theme';

// ===== DEFAULT CATEGORIES =====
const DEFAULT_CATEGORIES = [
  { name: 'Makanan',      emoji: '🍔', custom: false },
  { name: 'Transportasi', emoji: '🚗', custom: false },
  { name: 'Belanja',      emoji: '🛍️', custom: false },
  { name: 'Hiburan',      emoji: '🎮', custom: false },
  { name: 'Kesehatan',    emoji: '💊', custom: false },
  { name: 'Tagihan',      emoji: '💡', custom: false },
  { name: 'Pendidikan',   emoji: '📚', custom: false },
  { name: 'Lainnya',      emoji: '📦', custom: false },
];

// Pre-assigned colors (index-based, auto-cycles for custom)
const PALETTE = [
  '#F97316','#3B82F6','#EC4899','#8B5CF6',
  '#22C55E','#EAB308','#06B6D4','#9CA3AF',
  '#E11D48','#0EA5E9','#84CC16','#F59E0B',
  '#6366F1','#14B8A6','#D946EF','#64748B',
];

// ===== STATE =====
let transactions  = [];
let budget        = 0;
let categories    = [];   // [{ name, emoji, custom }]
let limits        = {};   // { CategoryName: amount }
let currentType   = 'expense';
let currentFilter = 'all';
let currentSort   = 'newest';
let viewMonth     = null; // { year, month } for monthly summary
let toastTimer    = null;

// ===== HELPERS: COLOR & ICON =====

function getCategoryColor(name) {
  const idx = categories.findIndex(c => c.name === name);
  return PALETTE[idx % PALETTE.length] || '#9CA3AF';
}

function getCategoryIcon(name) {
  const cat = categories.find(c => c.name === name);
  return cat ? cat.emoji : '📦';
}

// ===== LOCAL STORAGE =====

function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    transactions = raw ? JSON.parse(raw) : [];
  } catch (e) { transactions = []; }

  try {
    budget = parseFloat(localStorage.getItem(BUDGET_KEY)) || 0;
  } catch (e) { budget = 0; }

  try {
    const rawCats = localStorage.getItem(CATEGORY_KEY);
    categories = rawCats ? JSON.parse(rawCats) : [...DEFAULT_CATEGORIES];
  } catch (e) { categories = [...DEFAULT_CATEGORIES]; }

  try {
    const rawLimits = localStorage.getItem(LIMIT_KEY);
    limits = rawLimits ? JSON.parse(rawLimits) : {};
  } catch (e) { limits = {}; }
}

function saveData()       { localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions)); }
function saveCategories() { localStorage.setItem(CATEGORY_KEY, JSON.stringify(categories)); }
function saveLimitsData() { localStorage.setItem(LIMIT_KEY, JSON.stringify(limits)); }

// ===== THEME =====

function loadTheme() {
  const saved = localStorage.getItem(THEME_KEY) || 'light';
  applyTheme(saved);
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  document.getElementById('themeToggle').textContent = theme === 'dark' ? '☀️' : '🌙';
  localStorage.setItem(THEME_KEY, theme);
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') || 'light';
  applyTheme(current === 'dark' ? 'light' : 'dark');
  // Redraw chart (canvas fill color changes in dark mode)
  renderChart();
}

// ===== FORMATTERS =====

function formatRp(n) {
  return 'Rp ' + Math.abs(n).toLocaleString('id-ID');
}

function formatDate(iso) {
  return new Date(iso).toLocaleDateString('id-ID', {
    day: '2-digit', month: 'short', year: 'numeric',
  });
}

function escHtml(s) {
  return s
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ===== CATEGORY SELECT (populate <select>) =====

function populateCategorySelect() {
  const sel = document.getElementById('txCategory');
  const prev = sel.value;
  sel.innerHTML = categories.map(c =>
    `<option value="${escHtml(c.name)}">${c.emoji} ${escHtml(c.name)}</option>`
  ).join('');
  // Restore previous selection if still valid
  if ([...sel.options].some(o => o.value === prev)) sel.value = prev;
}

// ===== TYPE TOGGLE =====

function setType(type) {
  currentType = type;
  const btnExp   = document.getElementById('btnExpense');
  const btnInc   = document.getElementById('btnIncome');
  const catGroup = document.getElementById('categoryGroup');

  if (type === 'expense') {
    btnExp.className = 'type-btn active-exp';
    btnInc.className = 'type-btn';
    catGroup.style.display = '';
  } else {
    btnInc.className = 'type-btn active-inc';
    btnExp.className = 'type-btn';
    catGroup.style.display = 'none';
  }
}

// ===== ADD TRANSACTION =====

function addTransaction() {
  const desc   = document.getElementById('txDesc').value.trim();
  const amount = parseFloat(document.getElementById('txAmount').value);
  const cat    = document.getElementById('txCategory').value;

  if (!desc)              return showToast('Masukkan deskripsi transaksi!');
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

  document.getElementById('txDesc').value   = '';
  document.getElementById('txAmount').value = '';

  // Warn if over category limit immediately
  if (currentType === 'expense' && limits[cat]) {
    const spent = transactions
      .filter(t => t.type === 'expense' && t.category === cat)
      .reduce((s, t) => s + t.amount, 0);
    if (spent > limits[cat]) {
      showToast(`⚠️ Limit ${cat} terlampaui!`);
      return;
    }
  }
  showToast(currentType === 'expense' ? '✅ Pengeluaran ditambahkan!' : '✅ Pemasukan ditambahkan!');
}

// ===== DELETE =====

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

// ===== FILTER & SORT =====

function setFilter(filter, btn) {
  currentFilter = filter;
  document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  renderList();
}

function setSort(value) {
  currentSort = value;
  renderList();
}

function getSortedFiltered() {
  let list = currentFilter === 'all'
    ? [...transactions]
    : transactions.filter(t => t.type === currentFilter);

  switch (currentSort) {
    case 'oldest':   list.sort((a, b) => a.id - b.id); break;
    case 'highest':  list.sort((a, b) => b.amount - a.amount); break;
    case 'lowest':   list.sort((a, b) => a.amount - b.amount); break;
    case 'category': list.sort((a, b) => a.category.localeCompare(b.category)); break;
    default:         list.sort((a, b) => b.id - a.id); // newest
  }
  return list;
}

// ===== MONTHLY SUMMARY NAVIGATION =====

function initViewMonth() {
  const now = new Date();
  viewMonth = { year: now.getFullYear(), month: now.getMonth() }; // 0-indexed
}

function changeMonth(delta) {
  viewMonth.month += delta;
  if (viewMonth.month > 11) { viewMonth.month = 0;  viewMonth.year++; }
  if (viewMonth.month < 0)  { viewMonth.month = 11; viewMonth.year--; }
  renderSummary();
}

// ===== RENDER (master) =====

function render() {
  renderBalance();
  renderSummary();
  renderChart();
  renderBudget();
  renderList();
}

// ===== RENDER: BALANCE =====

function renderBalance() {
  const income  = transactions.filter(t => t.type === 'income').reduce((s,t)=>s+t.amount,0);
  const expense = transactions.filter(t => t.type === 'expense').reduce((s,t)=>s+t.amount,0);
  const balance = income - expense;

  const el = document.getElementById('balanceDisplay');
  el.className  = 'balance-amount ' + (balance >= 0 ? 'positive' : 'negative');
  el.textContent = (balance < 0 ? '-' : '') + formatRp(balance);

  document.getElementById('totalIncome').textContent  = formatRp(income);
  document.getElementById('totalExpense').textContent = formatRp(expense);
}

// ===== RENDER: MONTHLY SUMMARY =====

function renderSummary() {
  const { year, month } = viewMonth;

  // Month label
  const label = new Date(year, month, 1)
    .toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
  document.getElementById('monthLabel').textContent = label;

  // Filter transactions to this month
  const monthTx = transactions.filter(t => {
    const d = new Date(t.date);
    return d.getFullYear() === year && d.getMonth() === month;
  });

  const inc = monthTx.filter(t=>t.type==='income').reduce((s,t)=>s+t.amount,0);
  const exp = monthTx.filter(t=>t.type==='expense').reduce((s,t)=>s+t.amount,0);
  const bal = inc - exp;

  document.getElementById('sumIncome').textContent  = formatRp(inc);
  document.getElementById('sumExpense').textContent = formatRp(exp);

  const balEl = document.getElementById('sumBalance');
  balEl.textContent = (bal < 0 ? '-' : '') + formatRp(bal);
  balEl.style.color = bal >= 0 ? 'var(--income)' : 'var(--expense)';

  // Top 3 spending categories this month
  const catMap = {};
  monthTx.filter(t=>t.type==='expense').forEach(t=>{
    catMap[t.category] = (catMap[t.category]||0) + t.amount;
  });

  const sorted = Object.entries(catMap).sort((a,b)=>b[1]-a[1]).slice(0,3);
  const topEl  = document.getElementById('summaryTop');

  if (!sorted.length) {
    topEl.innerHTML = '<div class="summary-empty">Tidak ada pengeluaran bulan ini</div>';
    return;
  }

  topEl.innerHTML = `
    <div class="summary-top-title">Top pengeluaran bulan ini:</div>
    ${sorted.map(([cat, amt]) => `
      <div class="summary-top-item">
        <span>${getCategoryIcon(cat)} ${escHtml(cat)}</span>
        <strong style="color:var(--expense)">${formatRp(amt)}</strong>
      </div>`).join('')}`;
}

// ===== RENDER: BUDGET PROGRESS =====

function renderBudget() {
  const expense = transactions.filter(t=>t.type==='expense').reduce((s,t)=>s+t.amount,0);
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
    : perc >= 70 ? '#F97316' : 'var(--income)';

  label.textContent = formatRp(expense) + ' / ' + formatRp(budget);
  pct.textContent   = perc + '%';
  document.getElementById('budgetInput').value = budget;
}

// ===== RENDER: TRANSACTION LIST =====

function renderList() {
  const list     = document.getElementById('txList');
  const filtered = getSortedFiltered();

  if (!filtered.length) {
    list.innerHTML = '<div class="tx-empty">Tidak ada transaksi</div>';
    return;
  }

  // Build per-category cumulative totals to detect over-limit
  const catSpent = {};
  transactions.filter(t=>t.type==='expense').forEach(t=>{
    catSpent[t.category] = (catSpent[t.category]||0) + t.amount;
  });

  list.innerHTML = filtered.map(t => {
    const isExp     = t.type === 'expense';
    const color     = getCategoryColor(t.category);
    const icon      = isExp ? getCategoryIcon(t.category) : '💵';
    const sign      = isExp ? '-' : '+';
    const clr       = isExp ? 'var(--expense)' : 'var(--income)';
    const overLimit = isExp && limits[t.category] && catSpent[t.category] > limits[t.category];

    return `
      <div class="tx-item${overLimit ? ' over-limit' : ''}">
        <div class="tx-icon" style="background:${color}20;color:${color};">${icon}</div>
        <div class="tx-info">
          <div class="tx-desc">${escHtml(t.desc)}</div>
          <div class="tx-meta">${isExp ? escHtml(t.category) : 'Pemasukan'}</div>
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
  const expenses = transactions.filter(t=>t.type==='expense');
  const empty    = document.getElementById('chartEmpty');
  const content  = document.getElementById('chartContent');

  if (!expenses.length) {
    empty.style.display   = '';
    content.style.display = 'none';
    return;
  }

  empty.style.display   = 'none';
  content.style.display = '';

  const catMap = {};
  expenses.forEach(t => { catMap[t.category] = (catMap[t.category]||0) + t.amount; });

  const cats   = Object.keys(catMap);
  const values = cats.map(c=>catMap[c]);
  const total  = values.reduce((s,v)=>s+v,0);
  const colors = cats.map(c=>getCategoryColor(c));

  document.getElementById('chartTotal').textContent = formatRp(total);

  const canvas = document.getElementById('donutChart');
  const ctx    = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const cx = W/2, cy = H/2, outerR = W*0.44, innerR = W*0.27;

  ctx.clearRect(0,0,W,H);

  let startAngle = -Math.PI/2;
  values.forEach((v,i)=>{
    const slice = (v/total)*2*Math.PI;
    ctx.beginPath();
    ctx.moveTo(cx,cy);
    ctx.arc(cx,cy,outerR,startAngle,startAngle+slice);
    ctx.closePath();
    ctx.fillStyle = colors[i];
    ctx.fill();
    startAngle += slice;
  });

  // Donut hole — use card background color for dark mode support
  const cardBg = getComputedStyle(document.documentElement)
    .getPropertyValue('--card').trim() || '#fff';
  ctx.beginPath();
  ctx.arc(cx,cy,innerR,0,2*Math.PI);
  ctx.fillStyle = cardBg;
  ctx.fill();

  document.getElementById('chartLegend').innerHTML = cats.map((c,i)=>{
    const perc = Math.round((values[i]/total)*100);
    return `
      <div class="legend-item">
        <div class="legend-dot" style="background:${colors[i]};"></div>
        <span>${getCategoryIcon(c)} ${escHtml(c)} (${perc}%)</span>
      </div>`;
  }).join('');
}

// ===== MODAL: BUDGET =====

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

// ===== MODAL: CATEGORY MANAGER =====

function openCategoryModal() {
  renderCatList();
  document.getElementById('categoryModal').classList.add('open');
}
function closeCategoryModal() {
  document.getElementById('categoryModal').classList.remove('open');
}

function renderCatList() {
  const el = document.getElementById('catList');
  if (!categories.length) {
    el.innerHTML = '<div style="font-size:0.82rem;color:var(--muted);padding:8px 0;">Belum ada kategori</div>';
    return;
  }
  el.innerHTML = categories.map((c, i) => `
    <div class="cat-item">
      <span style="font-size:1.1rem;">${c.emoji}</span>
      <span>${escHtml(c.name)}</span>
      ${c.custom
        ? `<button class="cat-delete-btn" onclick="deleteCategory(${i})" title="Hapus">✕</button>`
        : '<span style="font-size:0.7rem;color:var(--muted);">default</span>'}
    </div>`).join('');
}

function addCustomCategory() {
  const nameInput  = document.getElementById('newCatName');
  const emojiInput = document.getElementById('newCatEmoji');
  const name  = nameInput.value.trim();
  const emoji = emojiInput.value.trim() || '📌';

  if (!name) return showToast('Masukkan nama kategori!');
  if (categories.some(c => c.name.toLowerCase() === name.toLowerCase()))
    return showToast('Kategori sudah ada!');

  categories.push({ name, emoji, custom: true });
  saveCategories();
  populateCategorySelect();
  renderCatList();
  nameInput.value  = '';
  emojiInput.value = '';
  showToast(`✅ Kategori "${name}" ditambahkan!`);
}

function deleteCategory(idx) {
  const cat = categories[idx];
  if (!cat.custom) return showToast('Kategori default tidak bisa dihapus!');
  if (!confirm(`Hapus kategori "${cat.name}"?`)) return;
  categories.splice(idx, 1);
  saveCategories();
  populateCategorySelect();
  renderCatList();
  showToast('🗑️ Kategori dihapus');
}

// ===== MODAL: CATEGORY LIMIT =====

function openLimitModal() {
  renderLimitList();
  document.getElementById('limitModal').classList.add('open');
}
function closeLimitModal() {
  document.getElementById('limitModal').classList.remove('open');
}

function renderLimitList() {
  const expCats = categories; // show all expense categories
  document.getElementById('limitList').innerHTML = expCats.map(c => `
    <div class="limit-item">
      <label>${c.emoji} ${escHtml(c.name)}</label>
      <input
        type="number"
        data-cat="${escHtml(c.name)}"
        placeholder="Tidak ada limit"
        min="0"
        value="${limits[c.name] || ''}"
      />
    </div>`).join('');
}

function saveLimits() {
  limits = {};
  document.querySelectorAll('#limitList input[data-cat]').forEach(inp => {
    const val = parseFloat(inp.value);
    if (val > 0) limits[inp.dataset.cat] = val;
  });
  saveLimitsData();
  closeLimitModal();
  renderList(); // refresh highlights
  showToast('✅ Limit kategori disimpan!');
}

// ===== TOAST =====

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

// ===== EVENT LISTENERS =====

// Modal: close on backdrop click
['budgetModal','categoryModal','limitModal'].forEach(id => {
  document.getElementById(id).addEventListener('click', function(e) {
    if (e.target === this) this.classList.remove('open');
  });
});

// Dark/light toggle button
document.getElementById('themeToggle').addEventListener('click', toggleTheme);

// Monthly nav buttons
document.getElementById('prevMonth').addEventListener('click', () => changeMonth(-1));
document.getElementById('nextMonth').addEventListener('click', () => changeMonth(1));

// Enter key in form
['txDesc','txAmount'].forEach(id => {
  document.getElementById(id).addEventListener('keydown', e => {
    if (e.key === 'Enter') addTransaction();
  });
});
document.getElementById('budgetInput').addEventListener('keydown', e => {
  if (e.key === 'Enter') saveBudget();
});
document.getElementById('newCatName').addEventListener('keydown', e => {
  if (e.key === 'Enter') addCustomCategory();
});

// ===== INIT =====

loadData();
loadTheme();
initViewMonth();
populateCategorySelect();
setType('expense');
render();
