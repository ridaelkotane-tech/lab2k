// ============================================================
// app.js — Lab2k Cloud Edition
// Firebase Auth + Firestore real-time sync
// ============================================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import {
  getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import {
  getFirestore, collection, doc, setDoc, deleteDoc,
  onSnapshot, query, orderBy, serverTimestamp, writeBatch, getDoc
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

// ── Config ──────────────────────────────────────────────────
// 🔴 استبدل هذا بـ config الخاص بك من Firebase Console
const firebaseConfig = {
  apiKey:            "AIzaSyCcM0sc4tykFwYarIo-Gfta1b3uYuXbuP8",
  authDomain:        "lab2k-25832.firebaseapp.com",
  projectId:         "lab2k-25832",
  storageBucket:     "lab2k-25832.firebasestorage.app",
  messagingSenderId: "496614004626",
  appId:             "1:496614004626:web:4e4ce39a03f47d2844d34b",
  measurementId:     "G-J64035RY5M"
};

const app  = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db   = getFirestore(app);

// ── In-Memory State (populated by Firestore listeners) ──────
const state = {
  revenues: [], expenses: [], debts: [], labs: [],
  contracts: [], employees: [], salaryPayments: [], advances: [],
  settings: {
    labName: 'مختبر الهيثم للتحاليل الطبية',
    currency: 'د.ل', timezone: 'Africa/Tripoli',
    suppliers: ['شركة فارماكير','مختبرات التحليل المتقدمة','الطب الحديث'],
    extLabs:   ['مختبر المدينة','مختبر الأمل','مختبر الشفاء'],
    paymentMethods: ['كاش','يسر باي','موبي كاش','مصرفي باي','بطاقة مصرفية']
  }
};

let currentUid = null;
let unsubscribers = [];

// ── Firestore helpers ────────────────────────────────────────
function userCol(col) {
  return collection(db, 'users', currentUid, col);
}
function userDoc(col, id) {
  return doc(db, 'users', currentUid, col, String(id));
}

async function fsSet(colName, id, data) {
  showSync('جارٍ الحفظ...');
  await setDoc(userDoc(colName, id), { ...data, updatedAt: serverTimestamp() });
  hideSync();
}
async function fsDel(colName, id) {
  showSync('جارٍ الحذف...');
  await deleteDoc(userDoc(colName, id));
  hideSync();
}

// ── Auth ─────────────────────────────────────────────────────
window.doLogin = async function() {
  const email = document.getElementById('login-email').value.trim();
  const pass  = document.getElementById('login-password').value;
  const errEl = document.getElementById('login-error');
  const btn   = document.getElementById('login-btn');
  errEl.style.display = 'none';
  btn.textContent = '⏳ جارٍ التحقق...';
  btn.disabled = true;
  try {
    await signInWithEmailAndPassword(auth, email, pass);
  } catch(e) {
    errEl.textContent = 'بريد إلكتروني أو كلمة مرور غير صحيحة';
    errEl.style.display = 'block';
    btn.textContent = '🔐 تسجيل الدخول';
    btn.disabled = false;
  }
};

window.doLogout = async function() {
  unsubscribers.forEach(u => u());
  unsubscribers = [];
  await signOut(auth);
};

onAuthStateChanged(auth, user => {
  if (user) {
    currentUid = user.uid;
    document.getElementById('login-screen').style.display = 'none';
    document.getElementById('app').style.display = 'block';
    document.getElementById('user-badge').textContent = user.email;
    document.getElementById('settings-user-email').textContent = user.email;
    startListeners();
    initUI();
  } else {
    currentUid = null;
    document.getElementById('login-screen').style.display = 'flex';
    document.getElementById('app').style.display = 'none';
    document.getElementById('login-btn').textContent = '🔐 تسجيل الدخول';
    document.getElementById('login-btn').disabled = false;
  }
});

// ── Real-time Firestore Listeners ────────────────────────────
function startListeners() {
  const collections = [
    { key: 'revenues',       col: 'revenues',    sort: 'date' },
    { key: 'expenses',       col: 'expenses',    sort: 'date' },
    { key: 'debts',          col: 'debts',       sort: 'date' },
    { key: 'labs',           col: 'labs',        sort: 'period' },
    { key: 'contracts',      col: 'contracts',   sort: 'start' },
    { key: 'employees',      col: 'employees',   sort: 'name' },
    { key: 'salaryPayments', col: 'salaries',    sort: 'date' },
    { key: 'advances',       col: 'advances',    sort: 'date' },
  ];

  collections.forEach(({ key, col }) => {
    const q = query(userCol(col));
    const unsub = onSnapshot(q, snap => {
      state[key] = snap.docs.map(d => ({ ...d.data(), id: d.id }));
      onDataUpdate(key);
    });
    unsubscribers.push(unsub);
  });

  // Settings doc
  const settingsRef = doc(db, 'users', currentUid, 'meta', 'settings');
  const unsub = onSnapshot(settingsRef, snap => {
    if (snap.exists()) {
      Object.assign(state.settings, snap.data());
    }
    renderSettings();
    buildPayTags();
    updateLabNameDisplay();
  });
  unsubscribers.push(unsub);
}

function onDataUpdate(key) {
  const renders = {
    revenues:       () => { renderRevenue(); updateDashboard(); },
    expenses:       () => { renderExpenses(); updateDashboard(); },
    debts:          () => { renderDebts(); updateDashboard(); },
    labs:           () => { renderLabs(); updateDashboard(); },
    contracts:      () => renderContracts(),
    employees:      () => { renderEmployees(); refreshEmpSelects(); },
    salaryPayments: () => { renderSalaries(); generateReport(); },
    advances:       () => renderAdvances(),
  };
  if (renders[key]) renders[key]();
}

// ── Formatting ───────────────────────────────────────────────
function cur()  { return state.settings.currency || 'د.ل'; }
function fmt(n) { return (Math.round(n * 100) / 100).toLocaleString('en-US') + ' ' + cur(); }
function fmtN(n){ return (Math.round(n * 100) / 100).toLocaleString('en-US'); }
function getTZ(){ return state.settings.timezone || 'Africa/Tripoli'; }
function getLocalDate()  { return new Date().toLocaleDateString('en-CA', { timeZone: getTZ() }); }
function getLocalMonth() { return getLocalDate().slice(0, 7); }

// ── Clock ────────────────────────────────────────────────────
function updateClock() {
  const now = new Date(), tz = getTZ();
  const t  = now.toLocaleTimeString('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const d  = now.toLocaleDateString('ar-LY', { timeZone: tz, weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', calendar: 'gregory' });
  const dh = now.toLocaleDateString('en-GB', { timeZone: tz, weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' });
  const cl = document.getElementById('live-clock'),
        dl = document.getElementById('live-date-str'),
        hd = document.getElementById('headerDate');
  if (cl) cl.textContent = t;
  if (dl) dl.textContent = d;
  if (hd) hd.textContent = dh;
}
setInterval(updateClock, 1000);
updateClock();

// ── Sync bar ─────────────────────────────────────────────────
function showSync(msg = 'جارٍ المزامنة...') {
  const bar = document.getElementById('sync-bar');
  document.getElementById('sync-msg').textContent = '🔄 ' + msg;
  bar.style.display = 'block';
}
function hideSync() {
  setTimeout(() => { document.getElementById('sync-bar').style.display = 'none'; }, 800);
}

// ── Toast & Modal ────────────────────────────────────────────
function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 2500);
}
let editCtx = null;
function openModal(title, body, ctx) {
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-body').innerHTML = body;
  editCtx = ctx;
  document.getElementById('edit-modal').classList.add('open');
}
window.closeModal = function() { document.getElementById('edit-modal').classList.remove('open'); editCtx = null; };
window.saveEdit   = function() { if (editCtx) editCtx(); closeModal(); };

// ── Nav ──────────────────────────────────────────────────────
window.showSection = function(id, btn) {
  document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('sec-' + id).classList.add('active');
  if (btn) btn.classList.add('active');
  if (id === 'dashboard') updateDashboard();
  if (id === 'monthly')   generateReport();
  if (id === 'settings')  renderSettings();
};
window.showSubTab = function(tabId, btn) {
  document.querySelectorAll('.sub-panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.sub-tab').forEach(b => b.classList.remove('active'));
  document.getElementById(tabId).classList.add('active');
  btn.classList.add('active');
  if (tabId === 'sal-tab' || tabId === 'adv-tab') refreshEmpSelects();
};

// ── Payment Tags ─────────────────────────────────────────────
let selectedPayment = '';
function buildPayTags() {
  const methods = state.settings.paymentMethods || ['كاش'];
  if (!selectedPayment || !methods.includes(selectedPayment)) selectedPayment = methods[0];
  const c = document.getElementById('pay-tags-container');
  if (!c) return;
  c.innerHTML = methods.map(m =>
    `<span class="pay-tag ${m === selectedPayment ? 'selected' : ''}" onclick="selectPayment(this,'${m}')">${m}</span>`
  ).join('');
}
window.selectPayment = function(el, m) {
  document.querySelectorAll('.pay-tag').forEach(t => t.classList.remove('selected'));
  el.classList.add('selected');
  selectedPayment = m;
};

// ── Settings ─────────────────────────────────────────────────
function renderSettings() {
  const s = state.settings;
  const ln = document.getElementById('set-lab-name');
  const cu = document.getElementById('set-currency');
  const tz = document.getElementById('set-timezone');
  if (ln) ln.value = s.labName || '';
  if (cu) cu.value = s.currency || 'د.ل';
  if (tz) tz.value = s.timezone || 'Africa/Tripoli';
  renderTagList('suppliers-tags',      s.suppliers,      'removeSupplier');
  renderTagList('extlabs-tags',        s.extLabs,        'removeExtLab');
  renderTagList('payment-methods-tags',s.paymentMethods, 'removePaymentMethod');
}
function renderTagList(cid, items, fn) {
  const el = document.getElementById(cid);
  if (!el) return;
  el.innerHTML = (items || []).map((item, i) =>
    `<span class="tag-item">${item}<button onclick="${fn}(${i})">✕</button></span>`
  ).join('');
}

async function saveSettingsToFS() {
  const settingsRef = doc(db, 'users', currentUid, 'meta', 'settings');
  await setDoc(settingsRef, { ...state.settings, updatedAt: serverTimestamp() });
}

window.saveSettings = async function() {
  state.settings.labName  = document.getElementById('set-lab-name').value || 'مختبر الهيثم';
  state.settings.currency = document.getElementById('set-currency').value;
  state.settings.timezone = document.getElementById('set-timezone').value;
  await saveSettingsToFS();
  updateLabNameDisplay();
  buildPayTags();
  updateClock();
  showToast('✅ تم حفظ الإعدادات');
};

function updateLabNameDisplay() {
  const el = document.getElementById('lab-name-display');
  if (el) el.textContent = state.settings.labName || 'مختبر الهيثم للتحاليل الطبية';
  document.title = (state.settings.labName || 'مختبر الهيثم') + ' - المنظومة المالية';
}

window.addSupplier = async function() {
  const v = document.getElementById('new-supplier').value.trim();
  if (!v) return;
  state.settings.suppliers.push(v);
  await saveSettingsToFS();
  document.getElementById('new-supplier').value = '';
  renderDebtSel();
  showToast('✅ تمت الإضافة');
};
window.removeSupplier = async function(i) {
  state.settings.suppliers.splice(i, 1);
  await saveSettingsToFS();
  renderDebtSel();
};
window.addExtLab = async function() {
  const v = document.getElementById('new-extlab').value.trim();
  if (!v) return;
  state.settings.extLabs.push(v);
  await saveSettingsToFS();
  document.getElementById('new-extlab').value = '';
  renderLabSel();
  showToast('✅ تمت الإضافة');
};
window.removeExtLab = async function(i) {
  state.settings.extLabs.splice(i, 1);
  await saveSettingsToFS();
  renderLabSel();
};
window.addPaymentMethod = async function() {
  const v = document.getElementById('new-payment').value.trim();
  if (!v) return;
  state.settings.paymentMethods.push(v);
  await saveSettingsToFS();
  document.getElementById('new-payment').value = '';
  buildPayTags();
  showToast('✅ تمت الإضافة');
};
window.removePaymentMethod = async function(i) {
  state.settings.paymentMethods.splice(i, 1);
  await saveSettingsToFS();
  buildPayTags();
};

// ── Revenue ──────────────────────────────────────────────────
window.addRevenue = async function() {
  const date   = document.getElementById('rev-date').value;
  const amount = parseFloat(document.getElementById('rev-amount').value);
  const note   = document.getElementById('rev-note').value;
  if (!date || !amount || amount <= 0) { showToast('⚠️ أدخل التاريخ والمبلغ'); return; }
  const id = Date.now().toString();
  await fsSet('revenues', id, { id, date, amount, method: selectedPayment, note });
  document.getElementById('rev-amount').value = '';
  document.getElementById('rev-note').value = '';
  showToast('✅ تم تسجيل الإيراد');
};

window.editRevenue = function(id) {
  const r = state.revenues.find(x => x.id == id);
  const opts = (state.settings.paymentMethods || ['كاش']).map(m =>
    `<option ${m === r.method ? 'selected' : ''}>${m}</option>`).join('');
  openModal('تعديل الإيراد', `
    <div class="form-group"><label>التاريخ</label><input type="date" id="e-date" value="${r.date}"></div>
    <div class="form-group"><label>المبلغ</label><input type="number" id="e-amount" value="${r.amount}" inputmode="decimal"></div>
    <div class="form-group"><label>طريقة الدفع</label><select id="e-method">${opts}</select></div>
    <div class="form-group"><label>ملاحظات</label><input type="text" id="e-note" value="${r.note || ''}"></div>`,
  async () => {
    await fsSet('revenues', id, {
      ...r,
      date:   document.getElementById('e-date').value,
      amount: parseFloat(document.getElementById('e-amount').value),
      method: document.getElementById('e-method').value,
      note:   document.getElementById('e-note').value,
    });
    showToast('✅ تم التعديل');
  });
};

window.delRevenue = async function(id) {
  await fsDel('revenues', id); showToast('🗑 تم الحذف');
};

function renderRevenue() {
  const filter = document.getElementById('rev-filter-date').value;
  const data   = filter ? state.revenues.filter(r => r.date === filter) : state.revenues;
  const tbody  = document.getElementById('revenue-table');
  tbody.innerHTML = data.length
    ? [...data].sort((a,b)=>b.date.localeCompare(a.date)).map(r =>
        `<tr><td>${r.date}</td><td style="color:var(--green);font-weight:700">${fmt(r.amount)}</td>
        <td><span class="badge badge-teal">${r.method}</span></td>
        <td style="color:var(--muted)">${r.note || '-'}</td>
        <td><button class="btn btn-gold btn-sm" onclick="editRevenue('${r.id}')">✏️</button></td>
        <td><button class="btn btn-danger btn-sm" onclick="delRevenue('${r.id}')">🗑</button></td></tr>`
      ).join('')
    : '<tr><td colspan="6" style="text-align:center;color:var(--muted)">لا توجد بيانات</td></tr>';

  const methods = state.settings.paymentMethods || ['كاش'];
  let total = 0;
  document.getElementById('rev-methods-summary').innerHTML = methods.map(m => {
    const s = data.filter(r => r.method === m).reduce((a, b) => a + b.amount, 0);
    total += s;
    return `<div class="sum-item"><div class="lbl">${m}</div><div class="val teal">${fmtN(s)}</div></div>`;
  }).join('') + `<div class="sum-item"><div class="lbl">📊 الإجمالي</div><div class="val green">${fmt(total)}</div></div>`;
}

// ── Expenses ─────────────────────────────────────────────────
window.addExpense = async function() {
  const date      = document.getElementById('exp-date').value;
  const type      = document.getElementById('exp-type').value;
  const desc      = document.getElementById('exp-desc').value;
  const amount    = parseFloat(document.getElementById('exp-amount').value);
  const recipient = document.getElementById('exp-recipient').value;
  if (!date || !amount || amount <= 0) { showToast('⚠️ أدخل التاريخ والمبلغ'); return; }
  const id = Date.now().toString();
  await fsSet('expenses', id, { id, date, type, desc, amount, recipient });
  document.getElementById('exp-desc').value = '';
  document.getElementById('exp-amount').value = '';
  document.getElementById('exp-recipient').value = '';
  showToast('✅ تم تسجيل المصروف');
};

window.editExpense = function(id) {
  const e = state.expenses.find(x => x.id == id);
  const types = ['راتب يومي','سلفة','مستلزمات','فواتير','صيانة','أخرى'];
  openModal('تعديل المصروف', `
    <div class="form-group"><label>التاريخ</label><input type="date" id="e-date" value="${e.date}"></div>
    <div class="form-group"><label>النوع</label><select id="e-type">${types.map(t=>`<option ${t===e.type?'selected':''}>${t}</option>`).join('')}</select></div>
    <div class="form-group"><label>البند</label><input type="text" id="e-desc" value="${e.desc || ''}"></div>
    <div class="form-group"><label>المبلغ</label><input type="number" id="e-amount" value="${e.amount}" inputmode="decimal"></div>
    <div class="form-group"><label>المستلم</label><input type="text" id="e-recipient" value="${e.recipient || ''}"></div>`,
  async () => {
    await fsSet('expenses', id, {
      ...e,
      date: document.getElementById('e-date').value,
      type: document.getElementById('e-type').value,
      desc: document.getElementById('e-desc').value,
      amount: parseFloat(document.getElementById('e-amount').value),
      recipient: document.getElementById('e-recipient').value,
    });
    showToast('✅ تم التعديل');
  });
};

window.delExpense = async function(id) {
  await fsDel('expenses', id); showToast('🗑 تم الحذف');
};

function renderExpenses() {
  const filter = document.getElementById('exp-filter-date').value;
  const data   = filter ? state.expenses.filter(e => e.date === filter) : state.expenses;
  document.getElementById('expenses-table').innerHTML = data.length
    ? [...data].sort((a,b)=>b.date.localeCompare(a.date)).map(e =>
        `<tr><td>${e.date}</td><td><span class="badge badge-gold">${e.type}</span></td>
        <td>${e.desc || '-'}</td><td style="color:var(--muted)">${e.recipient || '-'}</td>
        <td style="color:var(--red);font-weight:700">${fmt(e.amount)}</td>
        <td><button class="btn btn-gold btn-sm" onclick="editExpense('${e.id}')">✏️</button></td>
        <td><button class="btn btn-danger btn-sm" onclick="delExpense('${e.id}')">🗑</button></td></tr>`
      ).join('')
    : '<tr><td colspan="7" style="text-align:center;color:var(--muted)">لا توجد بيانات</td></tr>';

  const s    = data.filter(e => e.type === 'راتب يومي').reduce((a,b) => a+b.amount, 0);
  const adv  = data.filter(e => e.type === 'سلفة').reduce((a,b) => a+b.amount, 0);
  const misc = data.filter(e => !['راتب يومي','سلفة'].includes(e.type)).reduce((a,b) => a+b.amount, 0);
  document.getElementById('exp-sum-salary').textContent  = fmt(s);
  document.getElementById('exp-sum-advance').textContent = fmt(adv);
  document.getElementById('exp-sum-misc').textContent    = fmt(misc);
  document.getElementById('exp-sum-total').textContent   = fmt(s + adv + misc);
}

// ── Debts ────────────────────────────────────────────────────
window.addDebt = async function() {
  const company  = document.getElementById('debt-company').value || document.getElementById('debt-company-sel').value;
  const original = parseFloat(document.getElementById('debt-original').value);
  const date     = document.getElementById('debt-date').value;
  const note     = document.getElementById('debt-note').value;
  if (!company || !original) { showToast('⚠️ أدخل اسم الشركة والمبلغ'); return; }
  const id = Date.now().toString();
  await fsSet('debts', id, { id, company, original, paid: 0, date, note });
  document.getElementById('debt-company').value = '';
  document.getElementById('debt-original').value = '';
  document.getElementById('debt-note').value = '';
  showToast('✅ تم إضافة الدين');
};

window.payDebt = function(id) {
  const d = state.debts.find(x => x.id == id);
  openModal('تسجيل دفعة', `<div class="form-group"><label>المتبقي: ${fmt(d.original - d.paid)}</label>
    <input type="number" id="e-amount" placeholder="المبلغ" inputmode="decimal"></div>`,
  async () => {
    const a = parseFloat(document.getElementById('e-amount').value);
    if (!isNaN(a) && a > 0) {
      await fsSet('debts', id, { ...d, paid: Math.min(d.paid + a, d.original) });
      showToast('✅ تم الدفع');
    }
  });
};

window.delDebt = async function(id) {
  await fsDel('debts', id); showToast('🗑 تم الحذف');
};

function renderDebts() {
  const tbody = document.getElementById('debts-table');
  if (!state.debts.length) {
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:var(--muted)">لا توجد ديون</td></tr>';
  } else {
    tbody.innerHTML = state.debts.map(d => {
      const rem = d.original - d.paid, done = rem <= 0;
      return `<tr><td style="font-weight:700">${d.company}</td>
        <td style="color:var(--gold)">${fmt(d.original)}</td>
        <td style="color:var(--green)">${fmt(d.paid)}</td>
        <td style="color:${done?'var(--green)':'var(--red)'};font-weight:700">${fmt(rem)}</td>
        <td>${d.date}</td>
        <td><span class="badge ${done?'badge-green':'badge-red'}">${done?'مسدد ✅':'جاري'}</span></td>
        <td>${done ? '-' : `<button class="btn btn-gold btn-sm" onclick="payDebt('${d.id}')">💳</button>`}</td>
        <td><button class="btn btn-danger btn-sm" onclick="delDebt('${d.id}')">🗑</button></td></tr>`;
    }).join('');
  }
  document.getElementById('debt-total').textContent         = fmt(state.debts.reduce((a,b)=>a+b.original,0));
  document.getElementById('debt-paid-total').textContent    = fmt(state.debts.reduce((a,b)=>a+b.paid,0));
  document.getElementById('debt-remaining-total').textContent = fmt(state.debts.reduce((a,b)=>a+(b.original-b.paid),0));
}

function renderDebtSel() {
  const sel = document.getElementById('debt-company-sel');
  sel.innerHTML = '<option value="">-- اختر --</option>' +
    (state.settings.suppliers || []).map(s => `<option value="${s}">${s}</option>`).join('');
  sel.onchange = () => { if (sel.value) document.getElementById('debt-company').value = sel.value; };
}

// ── Labs ─────────────────────────────────────────────────────
window.calcLabNet = function() {
  const t = parseFloat(document.getElementById('lab-total').value) || 0;
  const d = parseFloat(document.getElementById('lab-discount').value) || 0;
  const da = t * (d / 100);
  document.getElementById('lab-discount-amount').value = da.toFixed(2);
  document.getElementById('lab-net').value = (t - da).toFixed(2);
};

window.addLab = async function() {
  const name     = document.getElementById('lab-name-input').value || document.getElementById('lab-name-sel').value;
  const period   = document.getElementById('lab-period').value;
  const total    = parseFloat(document.getElementById('lab-total').value);
  const discount = parseFloat(document.getElementById('lab-discount').value) || 0;
  if (!name || !total) { showToast('⚠️ أدخل اسم المعمل والقيمة'); return; }
  const da = total * (discount / 100);
  const id = Date.now().toString();
  await fsSet('labs', id, { id, name, period, total, discount, discAmount: da, net: total - da, collected: 0 });
  document.getElementById('lab-name-input').value = '';
  document.getElementById('lab-total').value = '';
  document.getElementById('lab-discount').value = '';
  document.getElementById('lab-discount-amount').value = '';
  document.getElementById('lab-net').value = '';
  showToast('✅ تم إضافة المعمل');
};

window.collectLab = function(id) {
  const l = state.labs.find(x => x.id == id);
  openModal('تسجيل تحصيل', `<div class="form-group"><label>المتبقي: ${fmt(l.net - l.collected)}</label>
    <input type="number" id="e-amount" placeholder="المبلغ" inputmode="decimal"></div>`,
  async () => {
    const a = parseFloat(document.getElementById('e-amount').value);
    if (!isNaN(a) && a > 0) {
      await fsSet('labs', id, { ...l, collected: Math.min(l.collected + a, l.net) });
      showToast('✅ تم التحصيل');
    }
  });
};

window.delLab = async function(id) {
  await fsDel('labs', id); showToast('🗑 تم الحذف');
};

function renderLabs() {
  const tbody = document.getElementById('labs-table');
  if (!state.labs.length) {
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:var(--muted)">لا توجد بيانات</td></tr>';
  } else {
    tbody.innerHTML = state.labs.map(l => {
      const done = l.collected >= l.net;
      return `<tr><td style="font-weight:700">${l.name}</td><td>${l.period}</td>
        <td>${fmt(l.total)}</td>
        <td><span class="badge badge-gold">${l.discount}%</span></td>
        <td style="color:var(--gold)">${fmt(l.discAmount)}</td>
        <td style="color:var(--teal);font-weight:800">${fmt(l.net)}</td>
        <td><span class="badge ${done?'badge-green':'badge-teal'}">${done?'محصل ✅':`${fmtN(l.collected)}/${fmtN(l.net)}`}</span></td>
        <td>${done ? '' : `<button class="btn btn-gold btn-sm" onclick="collectLab('${l.id}')">💰</button>`}
          <button class="btn btn-danger btn-sm" onclick="delLab('${l.id}')">🗑</button></td></tr>`;
    }).join('');
  }
  document.getElementById('lab-sum-total').textContent     = fmt(state.labs.reduce((a,b)=>a+b.total,0));
  document.getElementById('lab-sum-disc').textContent      = fmt(state.labs.reduce((a,b)=>a+b.discAmount,0));
  document.getElementById('lab-sum-net').textContent       = fmt(state.labs.reduce((a,b)=>a+b.net,0));
  document.getElementById('lab-sum-collected').textContent = fmt(state.labs.reduce((a,b)=>a+b.collected,0));
}

function renderLabSel() {
  const sel = document.getElementById('lab-name-sel');
  sel.innerHTML = '<option value="">-- اختر --</option>' +
    (state.settings.extLabs || []).map(l => `<option value="${l}">${l}</option>`).join('');
  sel.onchange = () => { if (sel.value) document.getElementById('lab-name-input').value = sel.value; };
}

// ── Contracts ────────────────────────────────────────────────
window.calcContractNet = function() {
  const t = parseFloat(document.getElementById('con-total').value) || 0;
  const d = parseFloat(document.getElementById('con-discount').value) || 0;
  const da = t * (d / 100);
  document.getElementById('con-discount-amount').value = da.toFixed(2);
  document.getElementById('con-net').value = (t - da).toFixed(2);
};

window.addContract = async function() {
  const name     = document.getElementById('con-name').value.trim();
  const number   = document.getElementById('con-number').value.trim();
  const start    = document.getElementById('con-start').value;
  const end      = document.getElementById('con-end').value;
  const total    = parseFloat(document.getElementById('con-total').value);
  const discount = parseFloat(document.getElementById('con-discount').value) || 0;
  const note     = document.getElementById('con-note').value.trim();
  if (!name || !total) { showToast('⚠️ أدخل اسم الجهة والمبلغ الإجمالي'); return; }
  const da = total * (discount / 100);
  const id = Date.now().toString();
  await fsSet('contracts', id, { id, name, number, start, end, total, discount, discAmount: da, net: total - da, collected: 0, note });
  ['con-name','con-number','con-start','con-end','con-total','con-discount','con-discount-amount','con-net','con-note']
    .forEach(x => { document.getElementById(x).value = ''; });
  showToast('✅ تم إضافة العقد');
};

window.editContract = function(id) {
  const c = state.contracts.find(x => x.id == id);
  openModal('تعديل العقد', `
    <div class="form-group"><label>اسم الجهة</label><input type="text" id="e-name" value="${c.name}"></div>
    <div class="form-group"><label>رقم العقد</label><input type="text" id="e-number" value="${c.number||''}"></div>
    <div class="form-group"><label>تاريخ البداية</label><input type="date" id="e-start" value="${c.start||''}"></div>
    <div class="form-group"><label>تاريخ الانتهاء</label><input type="date" id="e-end" value="${c.end||''}"></div>
    <div class="form-group"><label>المبلغ الإجمالي</label><input type="number" id="e-total" value="${c.total}" inputmode="decimal"></div>
    <div class="form-group"><label>نسبة الخصم %</label><input type="number" id="e-disc" value="${c.discount}" min="0" max="100" inputmode="decimal"></div>
    <div class="form-group"><label>ملاحظات</label><input type="text" id="e-note" value="${c.note||''}"></div>`,
  async () => {
    const total    = parseFloat(document.getElementById('e-total').value) || 0;
    const discount = parseFloat(document.getElementById('e-disc').value) || 0;
    const discAmount = total * (discount / 100);
    await fsSet('contracts', id, {
      ...c,
      name: document.getElementById('e-name').value,
      number: document.getElementById('e-number').value,
      start: document.getElementById('e-start').value,
      end: document.getElementById('e-end').value,
      total, discount, discAmount, net: total - discAmount,
      note: document.getElementById('e-note').value,
    });
    showToast('✅ تم التعديل');
  });
};

window.collectContract = function(id) {
  const c = state.contracts.find(x => x.id == id);
  openModal('تسجيل تحصيل', `<div class="form-group"><label>المتبقي: ${fmt(c.net - c.collected)}</label>
    <input type="number" id="e-amount" placeholder="المبلغ" inputmode="decimal"></div>`,
  async () => {
    const a = parseFloat(document.getElementById('e-amount').value);
    if (!isNaN(a) && a > 0) {
      await fsSet('contracts', id, { ...c, collected: Math.min(c.collected + a, c.net) });
      showToast('✅ تم التحصيل');
    }
  });
};

window.delContract = async function(id) {
  await fsDel('contracts', id); showToast('🗑 تم الحذف');
};

function renderContracts() {
  const tbody = document.getElementById('contracts-table');
  if (!state.contracts.length) {
    tbody.innerHTML = '<tr><td colspan="11" style="text-align:center;color:var(--muted)">لا توجد تعاقدات</td></tr>';
  } else {
    tbody.innerHTML = state.contracts.map(c => {
      const done    = c.collected >= c.net;
      const today   = new Date(getLocalDate());
      const endDate = c.end ? new Date(c.end) : null;
      const expired = endDate && endDate < today;
      const badge   = done ? '<span class="badge badge-green">محصل ✅</span>'
                    : expired ? '<span class="badge badge-red">منتهي ⚠️</span>'
                    : '<span class="badge badge-teal">جاري</span>';
      return `<tr>
        <td style="font-weight:700">${c.name}</td>
        <td style="color:var(--muted)">${c.number || '-'}</td>
        <td>${c.start || '-'}</td>
        <td style="color:${expired&&!done?'var(--red)':'inherit'}">${c.end || '-'}</td>
        <td>${fmt(c.total)}</td>
        <td><span class="badge badge-gold">${c.discount}%</span></td>
        <td style="color:var(--gold)">${fmt(c.discAmount)}</td>
        <td style="color:var(--teal);font-weight:800">${fmt(c.net)}</td>
        <td style="color:var(--green)">${fmt(c.collected)}</td>
        <td>${badge}</td>
        <td>
          <button class="btn btn-gold btn-sm" onclick="editContract('${c.id}')">✏️</button>
          ${done ? '' : `<button class="btn btn-primary btn-sm" onclick="collectContract('${c.id}')">💰</button>`}
          <button class="btn btn-danger btn-sm" onclick="delContract('${c.id}')">🗑</button>
        </td></tr>`;
    }).join('');
  }
  const totTotal     = state.contracts.reduce((a,b) => a+b.total,0);
  const totDisc      = state.contracts.reduce((a,b) => a+b.discAmount,0);
  const totNet       = state.contracts.reduce((a,b) => a+b.net,0);
  const totCollected = state.contracts.reduce((a,b) => a+b.collected,0);
  document.getElementById('con-sum-total').textContent     = fmt(totTotal);
  document.getElementById('con-sum-disc').textContent      = fmt(totDisc);
  document.getElementById('con-sum-net').textContent       = fmt(totNet);
  document.getElementById('con-sum-collected').textContent = fmt(totCollected);
  document.getElementById('con-sum-remaining').textContent = fmt(totNet - totCollected);
}

// ── Employees ────────────────────────────────────────────────
window.addEmployee = async function() {
  const name   = document.getElementById('emp-name').value;
  const pos    = document.getElementById('emp-position').value;
  const type   = document.getElementById('emp-salary-type').value;
  const salary = parseFloat(document.getElementById('emp-salary').value);
  if (!name || !salary) { showToast('⚠️ أدخل الاسم والراتب'); return; }
  const id = Date.now().toString();
  await fsSet('employees', id, { id, name, position: pos, type, salary });
  document.getElementById('emp-name').value = '';
  document.getElementById('emp-position').value = '';
  document.getElementById('emp-salary').value = '';
  showToast('✅ تمت الإضافة');
};

window.delEmployee = async function(id) {
  await fsDel('employees', id); showToast('🗑 تم الحذف');
};

function renderEmployees() {
  document.getElementById('employees-table').innerHTML = state.employees.length
    ? state.employees.map(e =>
        `<tr><td style="font-weight:700">${e.name}</td><td>${e.position || '-'}</td>
        <td><span class="badge badge-teal">${e.type}</span></td>
        <td style="color:var(--gold);font-weight:700">${fmt(e.salary)}</td>
        <td><button class="btn btn-danger btn-sm" onclick="delEmployee('${e.id}')">🗑</button></td></tr>`
      ).join('')
    : '<tr><td colspan="5" style="text-align:center;color:var(--muted)">لا يوجد موظفون</td></tr>';
}

function refreshEmpSelects() {
  ['sal-emp','adv-emp'].forEach(sid => {
    const el = document.getElementById(sid);
    if (el) el.innerHTML = state.employees.map(e => `<option value="${e.id}">${e.name}</option>`).join('');
  });
}

// ── Salaries ─────────────────────────────────────────────────
window.addSalaryPayment = async function() {
  const empId  = document.getElementById('sal-emp').value;
  const month  = document.getElementById('sal-month').value;
  const amount = parseFloat(document.getElementById('sal-amount').value);
  const note   = document.getElementById('sal-note').value;
  if (!empId || !amount) { showToast('⚠️ اختر موظفاً وأدخل المبلغ'); return; }
  const emp = state.employees.find(e => e.id == empId);
  const id  = Date.now().toString();
  await fsSet('salaries', id, { id, empId, empName: emp.name, month, amount, note, date: getLocalDate() });
  document.getElementById('sal-amount').value = '';
  document.getElementById('sal-note').value = '';
  showToast('✅ تم تسجيل الراتب');
};

window.delSalary = async function(id) {
  await fsDel('salaries', id); showToast('🗑 تم الحذف');
};

function renderSalaries() {
  document.getElementById('salaries-table').innerHTML = state.salaryPayments.length
    ? [...state.salaryPayments].sort((a,b)=>b.date.localeCompare(a.date)).map(s =>
        `<tr><td style="font-weight:700">${s.empName}</td><td>${s.month}</td>
        <td style="color:var(--gold);font-weight:700">${fmt(s.amount)}</td>
        <td>${s.note || '-'}</td><td>${s.date}</td>
        <td><button class="btn btn-danger btn-sm" onclick="delSalary('${s.id}')">🗑</button></td></tr>`
      ).join('')
    : '<tr><td colspan="6" style="text-align:center;color:var(--muted)">لا توجد بيانات</td></tr>';
}

// ── Advances ─────────────────────────────────────────────────
window.addAdvance = async function() {
  const empId  = document.getElementById('adv-emp').value;
  const date   = document.getElementById('adv-date').value;
  const amount = parseFloat(document.getElementById('adv-amount').value);
  const note   = document.getElementById('adv-note').value;
  if (!empId || !amount) { showToast('⚠️ اختر موظفاً وأدخل المبلغ'); return; }
  const emp = state.employees.find(e => e.id == empId);
  const id  = Date.now().toString();
  await fsSet('advances', id, { id, empId, empName: emp.name, date, amount, note, recovered: 0 });
  document.getElementById('adv-amount').value = '';
  document.getElementById('adv-note').value = '';
  showToast('✅ تم تسجيل السلفة');
};

window.recoverAdvance = function(id) {
  const a = state.advances.find(x => x.id == id);
  openModal('تسجيل استرداد', `<div class="form-group"><label>المتبقي: ${fmt(a.amount - a.recovered)}</label>
    <input type="number" id="e-amount" placeholder="المبلغ" inputmode="decimal"></div>`,
  async () => {
    const amt = parseFloat(document.getElementById('e-amount').value);
    if (!isNaN(amt) && amt > 0) {
      await fsSet('advances', id, { ...a, recovered: Math.min(a.recovered + amt, a.amount) });
      showToast('✅ تم الاسترداد');
    }
  });
};

window.delAdvance = async function(id) {
  await fsDel('advances', id); showToast('🗑 تم الحذف');
};

function renderAdvances() {
  document.getElementById('advances-table').innerHTML = state.advances.length
    ? [...state.advances].sort((a,b)=>b.date.localeCompare(a.date)).map(a => {
        const done = a.recovered >= a.amount;
        return `<tr><td style="font-weight:700">${a.empName}</td><td>${a.date}</td>
          <td style="color:var(--gold);font-weight:700">${fmt(a.amount)}</td>
          <td>${a.note || '-'}</td>
          <td><span class="badge ${done?'badge-green':'badge-red'}">${done?'مسترد ✅':`متبقي ${fmtN(a.amount-a.recovered)}`}</span></td>
          <td>${done ? '-' : `<button class="btn btn-gold btn-sm" onclick="recoverAdvance('${a.id}')">↩</button>`}
            <button class="btn btn-danger btn-sm" onclick="delAdvance('${a.id}')">🗑</button></td></tr>`;
      }).join('')
    : '<tr><td colspan="6" style="text-align:center;color:var(--muted)">لا توجد سلف</td></tr>';
  const tot = state.advances.reduce((a,b)=>a+b.amount,0);
  const rec = state.advances.reduce((a,b)=>a+b.recovered,0);
  document.getElementById('adv-total').textContent     = fmt(tot);
  document.getElementById('adv-recovered').textContent = fmt(rec);
  document.getElementById('adv-pending').textContent   = fmt(tot - rec);
}

// ── Dashboard ────────────────────────────────────────────────
function updateDashboard() {
  const today = getLocalDate(), month = getLocalMonth();
  const tr = state.revenues.filter(r => r.date === today).reduce((a,b) => a+b.amount, 0);
  const te = state.expenses.filter(e => e.date === today).reduce((a,b) => a+b.amount, 0);
  const mr = state.revenues.filter(r => r.date.startsWith(month)).reduce((a,b) => a+b.amount, 0);
  document.getElementById('dash-today-rev').textContent   = fmt(tr);
  document.getElementById('dash-today-exp').textContent   = fmt(te);
  document.getElementById('dash-today-net').textContent   = fmt(tr - te);
  document.getElementById('dash-month-rev').textContent   = fmt(mr);
  document.getElementById('dash-debts').textContent       = fmt(state.debts.reduce((a,b)=>a+(b.original-b.paid),0));
  document.getElementById('dash-labs').textContent        = fmt(state.labs.reduce((a,b)=>a+(b.net-b.collected),0));

  const r5 = [...state.revenues].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5);
  document.getElementById('dash-rev-table').innerHTML = r5.length
    ? r5.map(r=>`<tr><td>${r.date}</td><td style="color:var(--green)">${fmt(r.amount)}</td><td><span class="badge badge-teal">${r.method}</span></td></tr>`).join('')
    : '<tr><td colspan="3" style="text-align:center;color:var(--muted)">لا توجد بيانات</td></tr>';

  const e5 = [...state.expenses].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5);
  document.getElementById('dash-exp-table').innerHTML = e5.length
    ? e5.map(e=>`<tr><td>${e.date}</td><td>${e.desc||e.type}</td><td style="color:var(--red)">${fmt(e.amount)}</td></tr>`).join('')
    : '<tr><td colspan="3" style="text-align:center;color:var(--muted)">لا توجد بيانات</td></tr>';
}

// ── Monthly Report ───────────────────────────────────────────
function generateReport() {
  const month = document.getElementById('report-month')?.value;
  if (!month) return;
  const mr = state.revenues.filter(r => r.date.startsWith(month));
  const me = state.expenses.filter(e => e.date.startsWith(month));
  const ms = state.salaryPayments.filter(s => s.month === month);
  const tr = mr.reduce((a,b)=>a+b.amount,0),
        te = me.reduce((a,b)=>a+b.amount,0),
        ts = ms.reduce((a,b)=>a+b.amount,0);
  const net = tr - te - ts;
  document.getElementById('rep-revenue').textContent   = fmt(tr);
  document.getElementById('rep-expenses').textContent  = fmt(te);
  document.getElementById('rep-salaries').textContent  = fmt(ts);
  document.getElementById('rep-net').textContent       = fmt(net);
  document.getElementById('rep-net').style.color       = net >= 0 ? 'var(--green)' : 'var(--red)';
  document.getElementById('rep-methods-summary').innerHTML = (state.settings.paymentMethods||['كاش'])
    .map(m=>`<div class="sum-item"><div class="lbl">${m}</div><div class="val">${fmt(mr.filter(r=>r.method===m).reduce((a,b)=>a+b.amount,0))}</div></div>`).join('');
  const pct = tr > 0 ? Math.min((net / tr) * 100, 100) : 0;
  document.getElementById('rep-profit-label').textContent = `نسبة الربح: ${pct.toFixed(1)}%`;
  document.getElementById('rep-profit-bar').style.width      = Math.max(0, pct) + '%';
  document.getElementById('rep-profit-bar').style.background = net >= 0
    ? 'linear-gradient(90deg,var(--teal),var(--green))'
    : 'linear-gradient(90deg,var(--red),#ff6b6b)';
  const yr = parseInt(month.split('-')[0]), mn = parseInt(month.split('-')[1]);
  const days = new Date(yr, mn, 0).getDate();
  let rows = '';
  for (let d = 1; d <= days; d++) {
    const ds  = `${month}-${String(d).padStart(2,'0')}`;
    const dr  = mr.filter(r=>r.date===ds).reduce((a,b)=>a+b.amount,0);
    const de  = me.filter(e=>e.date===ds).reduce((a,b)=>a+b.amount,0);
    const dsl = state.salaryPayments.filter(s=>s.date===ds).reduce((a,b)=>a+b.amount,0);
    if (!dr && !de && !dsl) continue;
    const dn = dr - de - dsl;
    rows += `<tr><td>${d}/${mn}</td><td style="color:var(--green)">${fmt(dr)}</td>
      <td style="color:var(--red)">${fmt(de)}</td><td style="color:var(--gold)">${fmt(dsl)}</td>
      <td style="color:${dn>=0?'var(--green)':'var(--red)'};font-weight:700">${fmt(dn)}</td></tr>`;
  }
  document.getElementById('rep-daily-table').innerHTML = rows ||
    '<tr><td colspan="5" style="text-align:center;color:var(--muted)">لا توجد بيانات</td></tr>';
}

// ── Export ───────────────────────────────────────────────────
window.exportData = function() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `lab2k-backup-${getLocalDate()}.json`;
  a.click();
  showToast('✅ تم تصدير البيانات');
};

// ── Init UI (after login) ────────────────────────────────────
function initUI() {
  const today = getLocalDate(), month = getLocalMonth();
  ['rev-date','exp-date','debt-date','adv-date'].forEach(id => {
    const el = document.getElementById(id); if (el) el.value = today;
  });
  ['sal-month','lab-period','report-month'].forEach(id => {
    const el = document.getElementById(id); if (el) el.value = month;
  });
  buildPayTags();
  renderDebtSel();
  renderLabSel();
  updateDashboard();
  generateReport();
}
