/* Daily Task — progressive enhancement module.
 * Add this script after js/ui.js and before js/app.js.
 * Uses the existing global tasks/progressData/saveData/Supabase client.
 */
(() => {
  'use strict';

  const XP_PER_TASK = 10;
  const PRIORITIES = [
    { value: 'low', label: 'Rendah' },
    { value: 'medium', label: 'Sedang' },
    { value: 'high', label: 'Tinggi' }
  ];
  let pomo = { timer: null, remaining: 25 * 60, running: false, mode: 'focus' };
  let lastReminderMinute = '';
  let initialized = false;

  const $ = (id) => document.getElementById(id);
  const todayKey = () => {
    if (typeof getTodayDateString === 'function') return getTodayDateString();
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  };
  const safeText = (value) => String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  })[ch]);
  const activeTasks = (date = todayKey()) => {
    if (typeof tasks === 'undefined' || !Array.isArray(tasks)) return [];
    return tasks.filter(task => {
      if (!task || (task.createdDate && task.createdDate > date)) return false;
      if (Array.isArray(task.deletedDates) && task.deletedDates.includes(date)) return false;
      if (typeof isTaskActiveForDate === 'function') return isTaskActiveForDate(task, date);
      return true;
    });
  };
  const dayProgress = (date = todayKey()) => (typeof progressData !== 'undefined' && progressData[date]) || {};
  const isDone = (task, date = todayKey()) => Number(dayProgress(date)[task.id] || 0) >= Math.max(1, Number(task.target || 1));
  const allCompletionCount = () => {
    let count = 0;
    for (const date of Object.keys(typeof progressData !== 'undefined' ? progressData : {})) {
      const p = progressData[date] || {};
      for (const task of (typeof tasks !== 'undefined' ? tasks : [])) {
        if (Number(p[task.id] || 0) >= Math.max(1, Number(task.target || 1))) count++;
      }
    }
    return count;
  };
  const currentStreak = () => {
    let streak = 0;
    const d = new Date();
    for (let i = 0; i < 366; i++) {
      const key = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
      const list = activeTasks(key);
      if (!list.length || !list.every(t => isDone(t, key))) {
        if (i === 0) { d.setDate(d.getDate() - 1); continue; }
        break;
      }
      streak++;
      d.setDate(d.getDate() - 1);
    }
    return streak;
  };
  const persist = async () => {
    if (typeof saveData === 'function') await saveData();
    renderDashboard();
  };

  function ensureDashboard() {
    const statsTab = $('tab-stats');
    if (!statsTab || $('advanced-dashboard') || $('affiliate-schedule-list')) return;
    const panel = document.createElement('section');
    panel.id = 'advanced-dashboard';
    panel.className = 'rounded-2xl border border-indigo-400/20 bg-gradient-to-br from-slate-900 to-indigo-950/60 p-4 shadow-lg';
    panel.innerHTML = `
      <div class="flex items-start justify-between gap-3">
        <div><p class="text-[10px] uppercase tracking-[.2em] text-indigo-300">Ringkasan produktivitas</p>
        <h2 class="mt-1 text-sm font-bold text-white">Progres kamu</h2></div>
        <div class="rounded-xl border border-amber-300/20 bg-amber-300/10 px-3 py-2 text-right">
          <p class="text-[10px] text-amber-200">Total XP</p><p id="adv-xp" class="text-lg font-extrabold text-amber-100">0</p>
        </div>
      </div>
      <div class="mt-3 grid grid-cols-3 gap-2">
        <div class="rounded-xl bg-slate-950/50 p-3"><p class="text-[10px] text-slate-400">Selesai hari ini</p><p id="adv-done" class="mt-1 text-lg font-bold text-emerald-300">0/0</p></div>
        <div class="rounded-xl bg-slate-950/50 p-3"><p class="text-[10px] text-slate-400">Level</p><p id="adv-level" class="mt-1 text-lg font-bold text-indigo-200">1</p></div>
        <div class="rounded-xl bg-slate-950/50 p-3"><p class="text-[10px] text-slate-400">Streak</p><p id="adv-streak" class="mt-1 text-lg font-bold text-orange-200">0 hari</p></div>
      </div>
      <div class="mt-3 h-2 overflow-hidden rounded-full bg-slate-800"><div id="adv-level-progress" class="h-full rounded-full bg-gradient-to-r from-indigo-400 to-cyan-300" style="width:0%"></div></div>
      <p id="adv-level-caption" class="mt-1 text-[10px] text-slate-400">0 / 100 XP menuju level berikutnya</p>
    `;
    // Keep the productivity dashboard in Analytics, not above the task list.
    statsTab.insertBefore(panel, statsTab.firstElementChild);
  }

  function renderDashboard() {
    if (!$('advanced-dashboard')) return;
    const list = activeTasks(todayKey());
    const done = list.filter(t => isDone(t)).length;
    const xp = allCompletionCount() * XP_PER_TASK;
    const level = Math.floor(xp / 100) + 1;
    const inLevel = xp % 100;
    $('adv-xp').textContent = String(xp);
    $('adv-done').textContent = `${done}/${list.length}`;
    $('adv-level').textContent = String(level);
    $('adv-streak').textContent = `${currentStreak()} hari`;
    $('adv-level-progress').style.width = `${inLevel}%`;
    $('adv-level-caption').textContent = `${inLevel} / 100 XP menuju level ${level + 1}`;
  }

  function addTaskFields(modalPrefix) {
    const modal = $(`${modalPrefix}-modal`);
    if (!modal || $(`${modalPrefix}-advanced-fields`)) return;
    const targetInput = $(`${modalPrefix}-task-target`);
    if (!targetInput) return;
    const host = targetInput.parentElement.parentElement;
    const fields = document.createElement('div');
    fields.id = `${modalPrefix}-advanced-fields`;
    fields.className = 'grid grid-cols-2 gap-2';
    fields.innerHTML = `
      <label class="flex flex-col gap-1 text-[11px] text-slate-400">Prioritas
        <select id="${modalPrefix}-task-priority" class="rounded-lg border border-slate-700 bg-slate-800 px-2 py-2 text-xs text-white">
          ${PRIORITIES.map(p => `<option value="${p.value}">${p.label}</option>`).join('')}
        </select>
      </label>
      <label class="flex flex-col gap-1 text-[11px] text-slate-400">Kategori
        <input id="${modalPrefix}-task-category" maxlength="40" placeholder="Pribadi, kerja..." class="rounded-lg border border-slate-700 bg-slate-800 px-2 py-2 text-xs text-white">
      </label>
      <label class="col-span-2 flex items-center gap-2 text-[11px] text-slate-300">
        <input id="${modalPrefix}-task-reminder-enabled" type="checkbox" class="accent-emerald-500"> Pengingat browser untuk tugas ini
      </label>
      <label class="col-span-2 flex flex-col gap-1 text-[11px] text-slate-400">Jam pengingat (opsional)
        <input id="${modalPrefix}-task-reminder-time" type="time" class="rounded-lg border border-slate-700 bg-slate-800 px-2 py-2 text-xs text-white">
      </label>`;
    host.appendChild(fields);
  }

  function readTaskFields(prefix) {
    return {
      priority: $(`${prefix}-task-priority`)?.value || 'medium',
      category: ($(`${prefix}-task-category`)?.value || '').trim().slice(0, 40),
      reminderEnabled: Boolean($(`${prefix}-task-reminder-enabled`)?.checked),
      reminderTime: $(`${prefix}-task-reminder-time`)?.value || ''
    };
  }
  function fillTaskFields(prefix, task) {
    if ($(`${prefix}-task-priority`)) $(`${prefix}-task-priority`).value = task.priority || 'medium';
    if ($(`${prefix}-task-category`)) $(`${prefix}-task-category`).value = task.category || '';
    if ($(`${prefix}-task-reminder-enabled`)) $(`${prefix}-task-reminder-enabled`).checked = Boolean(task.reminderEnabled);
    if ($(`${prefix}-task-reminder-time`)) $(`${prefix}-task-reminder-time`).value = task.reminderTime || '';
  }

  function enhanceSaveFunctions() {
    if (typeof window.saveNewTask === 'function' && !window.saveNewTask.__advancedWrapped) {
      const original = window.saveNewTask;
      const wrapped = function() {
        const extra = readTaskFields('new');
        const before = (typeof tasks !== 'undefined' ? tasks : []).length;
        const result = original.apply(this, arguments);
        const created = (typeof tasks !== 'undefined' ? tasks : []).slice(before);
        const task = created[created.length - 1];
        if (task) Object.assign(task, extra);
        if (task) { persist(); }
        return result;
      };
      wrapped.__advancedWrapped = true;
      window.saveNewTask = wrapped;
    }
    if (typeof window.saveEditTask === 'function' && !window.saveEditTask.__advancedWrapped) {
      const original = window.saveEditTask;
      const wrapped = function() {
        const id = Number($('edit-task-id')?.value);
        const extra = readTaskFields('edit');
        const result = original.apply(this, arguments);
        const task = (typeof tasks !== 'undefined' ? tasks : []).find(t => Number(t.id) === id);
        if (task) { Object.assign(task, extra); persist(); }
        return result;
      };
      wrapped.__advancedWrapped = true;
      window.saveEditTask = wrapped;
    }
    if (typeof window.openAddModal === 'function' && !window.openAddModal.__advancedWrapped) {
      const original = window.openAddModal;
      const wrapped = function() {
        const result = original.apply(this, arguments);
        addTaskFields('new');
        fillTaskFields('new', {});
        return result;
      };
      wrapped.__advancedWrapped = true;
      window.openAddModal = wrapped;
    }
    if (typeof window.openEditModal === 'function' && !window.openEditModal.__advancedWrapped) {
      const original = window.openEditModal;
      const wrapped = function() {
        const result = original.apply(this, arguments);
        addTaskFields('edit');
        const id = Number($('edit-task-id')?.value);
        const task = (typeof tasks !== 'undefined' ? tasks : []).find(t => Number(t.id) === id);
        fillTaskFields('edit', task || {});
        return result;
      };
      wrapped.__advancedWrapped = true;
      window.openEditModal = wrapped;
    }
  }

  // Analisa Produk disimpan di progressData agar tetap kompatibel dengan skema cloud yang ada.
  function getAnalysisProducts() {
    if (!progressData || typeof progressData !== 'object') return [];
    if (!Array.isArray(progressData.__analysisProducts)) progressData.__analysisProducts = [];
    return progressData.__analysisProducts;
  }
  const metricFields = [
    { key: 'orders', label: 'Pesanan' },
    { key: 'ctr', label: 'CTR' },
    { key: 'creators', label: 'Kreator' },
    { key: 'cart', label: 'Add to cart' }
  ];
  function safeProductUrl(value) {
    try { const u = new URL(String(value || '').trim()); return ['https:', 'http:'].includes(u.protocol) ? u.href : ''; } catch (_) { return ''; }
  }
  function hasMetric(value) { return value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) && Number(value) >= 0; }
  function productScore(product) {
    const t = product && product.trend || {};
    const hasCtr = hasMetric(t.ctr);
    const hasOrders = hasMetric(t.orders);
    const hasCreators = hasMetric(t.creators);
    const hasCart = hasMetric(t.cart);
    if (!(hasCtr || hasOrders || hasCreators || hasCart)) return null;

    // Skor deterministik agar konsisten: CTR 35%, pesanan 30%, peluang persaingan 25%, rasio add-to-cart/pesanan 10%.
    // Data yang tidak tersedia tidak ditebak; bobot hanya dinormalisasi dari metrik yang tersedia.
    let score = 0, totalWeight = 0;
    if (hasCtr) {
      const ctr = Number(t.ctr);
      const points = ctr >= 3.5 ? 100 : ctr >= 2.0 ? 70 : 40;
      score += points * 0.35;
      totalWeight += 0.35;
    }
    if (hasOrders) {
      const orders = Number(t.orders);
      const points = orders >= 1000 ? 100 : orders >= 500 ? 90 : orders >= 100 ? 80 : orders >= 50 ? 70 : orders >= 10 ? 55 : orders > 0 ? 40 : 0;
      score += points * 0.30;
      totalWeight += 0.30;
    }
    if (hasCreators) {
      const creators = Number(t.creators);
      const points = creators <= 10 ? 100 : creators <= 50 ? 85 : creators <= 100 ? 70 : creators <= 500 ? 45 : 15;
      score += points * 0.25;
      totalWeight += 0.25;
    }
    if (hasCart && hasOrders && Number(t.orders) > 0) {
      const ratio = Number(t.cart) / Number(t.orders);
      const points = ratio >= 1.5 ? 100 : ratio >= 1 ? 80 : ratio >= 0.5 ? 60 : ratio > 0 ? 40 : 20;
      score += points * 0.10;
      totalWeight += 0.10;
    } else if (hasCart && !hasOrders) {
      // Jika pesanan tidak tersedia, jangan menganggap jumlah keranjang sebagai rasio.
      // Bobot 10% dikeluarkan sampai data pesanan tersedia.
    }
    return totalWeight ? Math.round(score / totalWeight) : null;
  }
  function productStatus(score) {
    if (score === null) return { label: 'Data belum diinput', color: 'text-amber-300', note: 'Masukkan metrik untuk menilai produk' };
    if (score >= 80) return { label: 'Sangat potensial', color: 'text-emerald-300', note: 'Dorong CTA checkout' };
    if (score >= 65) return { label: 'Bagus', color: 'text-yellow-300', note: 'Uji angle dan CTA' };
    return { label: 'Kurang potensial', color: 'text-rose-300', note: 'Evaluasi atau cari produk lain' };
  }
  function compactMetric(value, key) {
    if (!hasMetric(value)) return '—';
    const n = Number(value);
    if (key === 'ctr') return n.toLocaleString('id-ID', { maximumFractionDigits: 2 }) + '%';
    return n.toLocaleString('id-ID');
  }
  function productDateLabel(value) {
    if (!value) return 'Data belum diinput';
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? 'Update: ' + value : 'Update ' + d.toLocaleDateString('id-ID', { day:'2-digit', month:'short', year:'numeric' });
  }
  function openAddProductModal() {
    const modal = $('add-product-modal');
    if (!modal) return;
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  }
  function closeAddProductModal() {
    const modal = $('add-product-modal');
    if (modal) { modal.classList.add('hidden'); modal.classList.remove('flex'); }
  }
  function openProductEditor(id) {
    closeAddProductModal();
    const modal = $('product-editor-modal'); if (!modal) return;
    const product = getAnalysisProducts().find(p => String(p.id) === String(id)) || null;
    $('product-editor-title').textContent = product ? 'Edit produk' : 'Tambah produk';
    $('product-editor-id').value = product ? product.id : '';
    $('product-editor-name').value = product ? product.name || '' : '';
    $('product-editor-url').value = product ? product.url || '' : '';
    $('product-editor-price').value = product && product.priceRupiah != null ? product.priceRupiah : '';
    const trend = product && product.trend || {};
    $('product-editor-orders').value = trend.orders ?? '';
    $('product-editor-ctr').value = trend.ctr ?? '';
    $('product-editor-creators').value = trend.creators ?? '';
    $('product-editor-cart').value = trend.cart ?? '';
    $('product-editor-commission-percent').value = product && product.commission && product.commission.percent != null ? product.commission.percent : '';
    $('product-editor-commission-amount').value = product && product.commission && product.commission.amountRupiah != null ? product.commission.amountRupiah : '';
    $('product-editor-commission-total').value = product && product.commission && product.commission.totalRupiah != null ? product.commission.totalRupiah : '';
    $('product-editor-period-start').value = product && product.trendPeriod && product.trendPeriod.start || '';
    $('product-editor-period-end').value = product && product.trendPeriod && product.trendPeriod.end || '';
    $('product-editor-trend-changes').value = JSON.stringify(product && product.trendChanges || {});
    $('product-editor-price').value = product && product.priceRupiah != null ? product.priceRupiah : '';
    $('product-editor-date').textContent = productDateLabel(product && product.updatedAt);
    $('product-editor-error').classList.add('hidden');
    modal.classList.remove('hidden'); modal.classList.add('flex');
  }
  function closeProductEditor() {
    const modal = $('product-editor-modal'); if (modal) { modal.classList.add('hidden'); modal.classList.remove('flex'); }
  }
  async function saveProductEditor(event) {
    if (event) event.preventDefault();
    const name = $('product-editor-name').value.trim();
    const url = safeProductUrl($('product-editor-url').value);
    const err = $('product-editor-error');
    if (!name || !url) { err.textContent = 'Nama dan link produk yang valid wajib diisi.'; err.classList.remove('hidden'); return; }
    const old = getAnalysisProducts().find(p => String(p.id) === String($('product-editor-id').value));
    const raw = { orders:$('product-editor-orders').value, ctr:$('product-editor-ctr').value, creators:$('product-editor-creators').value, cart:$('product-editor-cart').value };
    const priceRaw = $('product-editor-price')?.value.trim() || '';
    const hasNewMetrics = Object.values(raw).some(v => v.trim() !== '');
    const hasOldMetrics = old && old.trend && Object.values(old.trend).some(v => v !== null && v !== undefined && v !== '');
    const trend = {};
    Object.keys(raw).forEach(k => { trend[k] = raw[k].trim() === '' ? null : Number(raw[k]); });
    const list = getAnalysisProducts();
    const duplicateByUrl = !old ? list.find(p => safeProductUrl(p.url) === url) : null;
    const item = old || duplicateByUrl || { id: 'prod-' + Date.now() };
    item.name = name; item.url = url;
    item.priceRupiah = priceRaw === '' ? (item.priceRupiah ?? null) : Number(priceRaw);
    if (window.__pendingProductAiAnalysis) { item.aiAnalysis = window.__pendingProductAiAnalysis; window.__pendingProductAiAnalysis = null; }
    else if (old && old.trend && JSON.stringify(old.trend) !== JSON.stringify(trend)) item.aiAnalysis = null;
    if (hasNewMetrics || !hasOldMetrics) {
      item.trend = trend;
      item.updatedAt = hasNewMetrics ? new Date().toISOString() : null;
    }
    const periodStart = $('product-editor-period-start')?.value || '';
    const periodEnd = $('product-editor-period-end')?.value || '';
    item.trendPeriod = periodStart || periodEnd ? { start: periodStart || null, end: periodEnd || null } : (item.trendPeriod || null);
    const commission = { percent:$('product-editor-commission-percent')?.value.trim() || null, amountRupiah:$('product-editor-commission-amount')?.value.trim() || null, totalRupiah:$('product-editor-commission-total')?.value.trim() || null };
    let priceForMath = item.priceRupiah != null && Number.isFinite(Number(item.priceRupiah)) && Number(item.priceRupiah) > 0 ? Number(item.priceRupiah) : null;
    let commissionPercent = commission.percent === null ? null : Number(commission.percent);
    let commissionAmount = commission.amountRupiah === null ? null : Number(commission.amountRupiah);
    let priceCalculated = false;
    // Hitung hanya jika dua nilai pendukung tersedia dan valid; jangan memakai total komisi sebagai komisi per penjualan.
    if (commissionPercent === null && priceForMath !== null && commissionAmount !== null && commissionAmount >= 0) {
      commissionPercent = commissionAmount / priceForMath * 100;
    }
    if (commissionAmount === null && priceForMath !== null && commissionPercent !== null && commissionPercent >= 0 && commissionPercent <= 100) {
      commissionAmount = priceForMath * commissionPercent / 100;
    }
    // Jika harga tidak terbaca, turunkan dari komisi per penjualan dan persentase komisi.
    if (priceForMath === null && commissionAmount !== null && commissionAmount >= 0 && commissionPercent !== null && commissionPercent > 0 && commissionPercent <= 100) {
      priceForMath = commissionAmount / (commissionPercent / 100);
      if (Number.isFinite(priceForMath) && priceForMath > 0) {
        item.priceRupiah = Math.round(priceForMath);
        priceForMath = item.priceRupiah;
        priceCalculated = true;
      } else {
        priceForMath = null;
      }
    }
    item.commission = {
      percent: commissionPercent === null || !Number.isFinite(commissionPercent) ? null : Math.round(commissionPercent * 100) / 100,
      amountRupiah: commissionAmount === null || !Number.isFinite(commissionAmount) ? null : Math.round(commissionAmount),
      totalRupiah: commission.totalRupiah === null ? (old && old.commission ? old.commission.totalRupiah ?? null : null) : Number(commission.totalRupiah)
    };
    item.commission.calculatedPercent = commission.percent === null && item.commission.percent !== null;
    item.commission.calculatedAmount = commission.amountRupiah === null && item.commission.amountRupiah !== null;
    item.priceCalculated = priceCalculated || Boolean(old && old.priceCalculated);
    try {
      const changes = JSON.parse($('product-editor-trend-changes')?.value || '{}');
      if (changes && typeof changes === 'object') item.trendChanges = changes;
    } catch (_) {}
    if (!old && !duplicateByUrl) list.push(item);
    const snapshot = { at: new Date().toISOString(), trend: { ...item.trend }, priceRupiah: item.priceRupiah ?? null, commission: item.commission ? { ...item.commission } : null };
    if (!Array.isArray(item.history)) item.history = [];
    const lastSnapshot = item.history[item.history.length - 1];
    if (!lastSnapshot || JSON.stringify(lastSnapshot.trend) !== JSON.stringify(snapshot.trend) || lastSnapshot.priceRupiah !== snapshot.priceRupiah || JSON.stringify(lastSnapshot.commission) !== JSON.stringify(snapshot.commission)) item.history.push(snapshot);
    item.history = item.history.slice(-30);
    progressData.__analysisProducts = list;
    if (typeof saveData === 'function') {
      const ok = await saveData();
      if (!ok) { err.textContent = 'Gagal menyimpan ke cloud. Periksa koneksi lalu coba lagi.'; err.classList.remove('hidden'); return; }
    }
    closeProductEditor(); renderAnalysisTab();
  }
  async function deleteAnalysisProduct(id) {
    if (!confirm('Hapus produk ini?')) return;
    progressData.__analysisProducts = getAnalysisProducts().filter(p => String(p.id) !== String(id));
    if (typeof saveData === 'function') {
      const ok = await saveData();
      if (!ok) { alert('Gagal menyimpan penghapusan ke cloud.'); return; }
    }
    renderAnalysisTab();
  }
  function renderAnalysisTab() {
    const host = $('analysis-products-list'); if (!host) return;
    const all = getAnalysisProducts();
    host.innerHTML = '';
    const ranked = all.map(p => {
      const score = productScore(p), trend = p.trend || {};
      const hasAny = metricFields.some(m => hasMetric(trend[m.key]));
      return { product:p, score, hasData:!!(p.updatedAt && hasAny), hasAny };
    }).sort((a,b) => {
      if (a.hasData !== b.hasData) return a.hasData ? -1 : 1;
      if (a.score === null && b.score !== null) return 1;
      if (b.score === null && a.score !== null) return -1;
      return (b.score ?? -1) - (a.score ?? -1) || String(a.product.name).localeCompare(String(b.product.name));
    });
    const summary = $('analysis-summary');
    if (summary) summary.textContent = all.length ? ranked.filter(x=>x.hasData).length + ' ada data · ' + ranked.filter(x=>!x.hasData).length + ' belum diinput · skor tertinggi di atas' : 'Tempel link produk di atas untuk mulai.';
    if (!ranked.length) { host.innerHTML = '<div class="rounded-xl border border-dashed border-slate-700 p-4 text-center text-xs text-slate-400">Belum ada produk. Tempel link produk di atas.</div>'; return; }
    const cards = document.createElement('div'); cards.className = 'flex flex-col gap-2';
    ranked.forEach((entry, idx) => {
      const p=entry.product, t=p.trend||{}, status=productStatus(entry.score);
      const card=document.createElement('article');
      card.className='w-full min-w-0 rounded-xl border border-slate-800 bg-slate-900/70 p-2.5';
      const top=document.createElement('div'); top.className='flex min-w-0 items-start gap-2';
      const rank=document.createElement('div'); rank.className='flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-800 text-[9px] font-bold text-emerald-300'; rank.textContent=entry.hasData?'#'+(idx+1):'—';
      const info=document.createElement('div'); info.className='min-w-0 flex-1';
      const titleRow=document.createElement('div'); titleRow.className='flex min-w-0 items-start gap-1.5';
      const name=document.createElement('button'); name.type='button'; name.className='min-w-0 flex-1 whitespace-normal break-words text-left text-[11px] leading-snug font-bold text-slate-100'; name.textContent=p.name||'Produk tanpa nama'; name.title='Klik judul untuk membuka tautan produk'; name.addEventListener('click',()=>{const link=safeProductUrl(p.url);if(link)window.open(link,'_blank','noopener,noreferrer');});
      const actions=document.createElement('div'); actions.className='flex shrink-0 items-center gap-1';
      const edit=document.createElement('button'); edit.type='button'; edit.className='flex h-7 w-7 items-center justify-center rounded-md border border-slate-700 text-slate-300'; edit.textContent='✏️'; edit.title='Edit produk'; edit.setAttribute('aria-label','Edit produk'); edit.addEventListener('click',()=>openProductEditor(p.id));
      const del=document.createElement('button'); del.type='button'; del.className='flex h-7 w-7 items-center justify-center rounded-md border border-rose-500/20 text-rose-400'; del.textContent='🗑️'; del.title='Hapus produk'; del.setAttribute('aria-label','Hapus produk'); del.addEventListener('click',()=>deleteAnalysisProduct(p.id));
      actions.append(edit,del);
      titleRow.append(name,actions);
      const date=document.createElement('div'); date.className='mt-0.5 whitespace-normal break-words text-[9px] leading-snug text-slate-500'; date.textContent=entry.hasData?productDateLabel(p.updatedAt):'Metrik belum tersedia · '+(p.url?new URL(p.url).hostname:'link belum tersedia');
      info.append(titleRow,date); top.append(rank,info);
      const right=document.createElement('div'); right.className='flex max-w-[44%] shrink-0 flex-col items-end gap-1 text-right';
      const score=document.createElement('span'); score.className='shrink-0 rounded-md px-1.5 py-1 text-[10px] font-extrabold '+(entry.score===null?'bg-amber-500/10 text-amber-300':entry.score>=80?'bg-emerald-500/15 text-emerald-300':entry.score>=65?'bg-yellow-500/15 text-yellow-300':'bg-rose-500/15 text-rose-300'); score.textContent=entry.score===null?'—':entry.score+'/100';
      const analysis=document.createElement('div'); analysis.className='whitespace-normal break-words text-[9px] leading-tight font-semibold '+status.color; analysis.textContent=status.label;
      const note=document.createElement('div'); note.className='whitespace-normal break-words text-[8px] leading-tight text-slate-500'; note.textContent=status.note;
      right.append(score,analysis,note); top.append(right); card.append(top);
      const detailToggle=document.createElement('button'); detailToggle.type='button'; detailToggle.className='flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-700 text-sm text-sky-300'; detailToggle.textContent='📈'; detailToggle.title='Lihat grafik dan detail data'; detailToggle.setAttribute('aria-label','Lihat grafik dan detail data');
      const metrics=document.createElement('div'); metrics.className='mt-2 min-w-0 hidden border-t border-slate-800 pt-2';
      detailToggle.addEventListener('click',()=>{const isHidden=metrics.classList.toggle('hidden');detailToggle.title=isHidden?'Lihat grafik dan detail data':'Tutup detail data';});
      const scoreLine=document.createElement('div'); scoreLine.className='flex items-center justify-end gap-1'; scoreLine.append(score,detailToggle); right.prepend(scoreLine);
      const history=Array.isArray(p.history)?p.history:[];
      const chartTitle=document.createElement('div'); chartTitle.className='mb-1 text-[10px] font-semibold text-slate-300'; chartTitle.textContent='Grafik pesanan per input';
      metrics.appendChild(chartTitle);
      const chart=document.createElementNS('http://www.w3.org/2000/svg','svg'); chart.setAttribute('viewBox','0 0 300 76'); chart.setAttribute('width','100%'); chart.setAttribute('height','76'); chart.setAttribute('role','img'); chart.setAttribute('aria-label','Grafik perubahan pesanan');
      const points=history.filter(s=>s&&s.trend&&hasMetric(s.trend.orders)).slice(-10);
      if(points.length){
        const max=Math.max(1,...points.map(s=>Number(s.trend.orders))), min=Math.min(...points.map(s=>Number(s.trend.orders)));
        const coords=points.map((s,i)=>({x:points.length===1?150:10+i*280/(points.length-1),y:62-(Number(s.trend.orders)-min)/(max-min||1)*46,v:Number(s.trend.orders)}));
        const axis=document.createElementNS(chart.namespaceURI,'path'); axis.setAttribute('d','M10 62 H290'); axis.setAttribute('stroke','#334155'); axis.setAttribute('stroke-width','1'); chart.appendChild(axis);
        if(coords.length>1){const line=document.createElementNS(chart.namespaceURI,'polyline');line.setAttribute('points',coords.map(c=>c.x+','+c.y).join(' '));line.setAttribute('fill','none');line.setAttribute('stroke','#38bdf8');line.setAttribute('stroke-width','2.5');line.setAttribute('stroke-linecap','round');line.setAttribute('stroke-linejoin','round');chart.appendChild(line);}
        coords.forEach(c=>{const dot=document.createElementNS(chart.namespaceURI,'circle');dot.setAttribute('cx',c.x);dot.setAttribute('cy',c.y);dot.setAttribute('r','3');dot.setAttribute('fill','#38bdf8');chart.appendChild(dot);});
        const label=document.createElementNS(chart.namespaceURI,'text');label.setAttribute('x','10');label.setAttribute('y','11');label.setAttribute('fill','#cbd5e1');label.setAttribute('font-size','9');label.textContent='Pesanan: '+coords[coords.length-1].v.toLocaleString('id-ID');chart.appendChild(label);
      } else { const empty=document.createElementNS(chart.namespaceURI,'text');empty.setAttribute('x','150');empty.setAttribute('y','42');empty.setAttribute('text-anchor','middle');empty.setAttribute('fill','#64748b');empty.setAttribute('font-size','10');empty.textContent='Grafik muncul setelah data disimpan';chart.appendChild(empty); }
      metrics.appendChild(chart);
      const metricRow=document.createElement('div'); metricRow.className='grid grid-cols-4 gap-1 border-y border-slate-800 py-2';
      [['CTR',compactMetric(t.ctr,'ctr')],['Pesanan',compactMetric(t.orders,'orders')],['Kreator',compactMetric(t.creators,'creators')],['Keranjang',compactMetric(t.cart,'cart')]].forEach(([label,value])=>{
        const cell=document.createElement('div'); cell.className='min-w-0 text-center';
        const l=document.createElement('div'); l.className='whitespace-normal break-words text-[8px] leading-tight text-slate-500'; l.textContent=label;
        const v=document.createElement('div'); v.className='mt-1 whitespace-normal break-words text-[10px] leading-tight font-semibold text-slate-200'; v.textContent=value;
        cell.append(l,v); metricRow.appendChild(cell);
      });
      metrics.appendChild(metricRow);
      const detail=document.createElement('div'); detail.className='mt-2 grid grid-cols-1 gap-1 text-[9px] leading-snug text-slate-400';
      const price=document.createElement('div'); price.textContent='Harga produk: '+(p.priceRupiah!=null?'Rp '+Number(p.priceRupiah).toLocaleString('id-ID'):'belum terbaca'); detail.appendChild(price);
      const ps=p.trendPeriod&&p.trendPeriod.start, pe=p.trendPeriod&&p.trendPeriod.end;
      const period=document.createElement('div'); period.textContent='Periode 7 hari: '+(ps||pe ? (ps||'?')+' sampai '+(pe||'?') : 'belum terbaca dari screenshot'); detail.appendChild(period);
      const changes=p.trendChanges||{};
      const changeLabel=(key,label,suffix='')=>{const v=changes[key]; if(v===null||v===undefined||v==='')return label+': perubahan belum terbaca'; const n=Number(v); return label+': '+(n>0?'↑ +':n<0?'↓ ':'')+n.toLocaleString('id-ID')+suffix;};
      ['orders','ctr','creators','cart'].forEach(key=>{if(changes[key]!==undefined&&changes[key]!==null) {const row=document.createElement('div');row.textContent=changeLabel(key,{orders:'Perubahan pesanan',ctr:'Perubahan CTR',creators:'Perubahan kreator',cart:'Perubahan Add to Cart'}[key],key==='ctr'?' poin %':'');detail.appendChild(row);}});
      const commission=p.commission||{};
      if(commission.percent!=null||commission.amountRupiah!=null||commission.totalRupiah!=null){
        const c=document.createElement('div'); c.className='mt-1 border-t border-slate-800 pt-1 text-slate-300';
        c.textContent='Komisi: '+(commission.percent!=null?commission.percent+'%':'—')+' · per penjualan '+(commission.amountRupiah!=null?'Rp '+Number(commission.amountRupiah).toLocaleString('id-ID'):'—')+' · total '+(commission.totalRupiah!=null?'Rp '+Number(commission.totalRupiah).toLocaleString('id-ID'):'—'); detail.appendChild(c);
      }
      const ai=p.aiAnalysis||{};
      if(ai.summary){const s=document.createElement('div');s.className='mt-1 rounded-lg bg-slate-800/70 p-2 text-slate-300';s.textContent='Analisa AI: '+ai.summary;detail.appendChild(s);}
      if(ai.recommendation){const r=document.createElement('div');r.className='text-sky-300';r.textContent='Saran: '+ai.recommendation;detail.appendChild(r);}
      metrics.appendChild(detail); card.append(metrics);
      cards.appendChild(card);
    });
    host.appendChild(cards);
  }
  function productNameFromUrl(url) {
    try {
      const u = new URL(url);
      const parts = u.pathname.split('/').filter(Boolean);
      let candidate = decodeURIComponent(parts[parts.length-1] || '').replace(/[-_]+/g,' ').replace(/\.(html?|php)$/i,'').replace(/\?.*$/,'').trim();
      candidate = candidate.replace(/\b(?:product|item|goods)\s*\d+\b/ig, '').replace(/\b\d{8,}\b/g, '').replace(/\s+/g, ' ').trim();
      if (/^product\s*\d+$/i.test(candidate) || /^\d+$/.test(candidate) || candidate.length < 3) candidate = '';
      return candidate.slice(0,120);
    } catch (_) { return ''; }
  }
  async function addProductFromPastedLink() {
    const input = $('analysis-paste-url'), feedback = $('analysis-paste-feedback');
    const pastedText = String(input && input.value || '').replace(/\s+/g, ' ').trim();
    // Clipboard text can contain both a product title and URL; separate them before validating.
    const urlMatch = pastedText.match(/https?:\/\/[^\s<>"']+/i);
    const extractedUrl = urlMatch ? urlMatch[0].replace(/[),.;]+$/, '') : pastedText;
    const url = safeProductUrl(extractedUrl);
    const titleBeforeUrl = urlMatch ? pastedText.slice(0, pastedText.indexOf(urlMatch[0])).trim() : '';
    const pastedName = titleBeforeUrl
      .replace(/^[\s|—–:-]+|[\s|—–:-]+$/g, '')
      .split(/\s+/).filter(Boolean).slice(0, 4).join(' ');
    const say = (message, kind='text-slate-500') => { if(feedback){feedback.textContent=message;feedback.className='mt-2 text-[10px] '+kind;} };
    if (!url) { say('Tempel teks nama produk beserta link HTTPS, atau link produk HTTPS yang valid.', 'text-rose-400'); return; }
    const existing = getAnalysisProducts().find(p => safeProductUrl(p.url) === url);
    if (existing) { say('Link ini sudah ada di daftar. Membuka edit produk.', 'text-amber-300'); openProductEditor(existing.id); return; }
    const button = document.querySelector('button[onclick="addProductFromPastedLink()"]');
    if (button) { button.disabled=true; button.textContent='Mencari…'; }
    say('Sedang mencoba membaca nama dan metadata dari halaman produk…');
    let metadata = null, metadataError = '';
    try {
      if (typeof supabaseClient !== 'undefined' && supabaseClient && supabaseClient.functions) {
        const result = await supabaseClient.functions.invoke('product-metadata', { body: { url } });
        if (!result.error && result.data && result.data.ok) metadata = result.data;
        else if (result.error) { metadataError = result.error.message || 'Permintaan metadata gagal.'; console.warn('Metadata produk:', metadataError); }
        else if (result.data && result.data.error) metadataError = result.data.error;
      }
    } catch (e) { metadataError = String(e && e.message || 'Koneksi metadata tidak tersedia.'); console.warn('Metadata produk tidak tersedia:', e); }
    const guessedName = productNameFromUrl(url);
    const cleanTitle = value => {
      const title = String(value || '').replace(/\s+/g, ' ').trim();
      if (!title || /security check|verify (that )?you are human|captcha|access denied|just a moment|checking your browser|robot or human|periksa keamanan|verifikasi keamanan/i.test(title)) return '';
      return title;
    };
    const productTitle = cleanTitle(pastedName) || cleanTitle(metadata && metadata.title) || cleanTitle(guessedName);
    const item = {
      id:'prod-'+Date.now(),
      name:productTitle || 'Nama produk belum terbaca',
      url,
      trend:{orders:null,ctr:null,creators:null,cart:null},
      updatedAt:null,
      metadata: metadata ? {description:metadata.description||'',image:metadata.image||'',price:metadata.price||'',currency:metadata.currency||''} : null
    };
    getAnalysisProducts().push(item);
    if (typeof saveData === 'function') {
      const ok = await saveData();
      if (!ok) {
        progressData.__analysisProducts = getAnalysisProducts().filter(p=>String(p.id)!==String(item.id));
        say('Gagal menyimpan produk. Periksa koneksi lalu coba lagi.', 'text-rose-400');
        if (button) {button.disabled=false;button.textContent='Tambah';}
        return;
      }
    }
    input.value='';
    closeAddProductModal();
    renderAnalysisTab();
    if (productTitle) {
      say(pastedName ? 'Nama dan link berhasil dipisahkan otomatis. Nama diambil maksimal 4 kata dari teks sebelum link.' : (metadata && cleanTitle(metadata.title) ? 'Nama produk berhasil dibaca dari metadata halaman. Statistik performa belum diambil otomatis.' : 'Nama diambil dari metadata atau link, bukan diverifikasi dari halaman. Statistik performa belum diambil otomatis.'), 'text-emerald-300');
    } else {
      say('TikTok menampilkan Security Check atau tidak memberikan nama produk. Link tersimpan, tetapi nama tidak ditebak. Buka Edit produk dan isi nama yang benar. '+(metadataError ? metadataError+' ' : '')+'CTR, pesanan, add-to-cart, dan kreator belum terhubung ke sumber data resmi.', 'text-amber-300');
      openProductEditor(item.id);
    }
    if (button) {button.disabled=false;button.textContent='Tambah';}
  }
  // OCR screenshot runs in the browser. It reads visible text; extracted values must be reviewed before saving.
  let analysisOcrWorkerPromise = null;
  function loadAnalysisOcr() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    if (analysisOcrWorkerPromise) return analysisOcrWorkerPromise;
    analysisOcrWorkerPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
      script.async = true;
      script.onload = () => window.Tesseract ? resolve(window.Tesseract) : reject(new Error('Pustaka OCR tidak tersedia.'));
      script.onerror = () => reject(new Error('Gagal memuat OCR. Periksa koneksi internet lalu coba lagi.'));
      document.head.appendChild(script);
    });
    return analysisOcrWorkerPromise;
  }
  function parseAnalysisScreenshotText(text) {
    const lines = String(text || '').split(/\r?\n/)
      .map(s => s.replace(/[|]/g, ' ').replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    const labelRules = {
      // Match metric labels, not any mention of these words elsewhere in the screenshot.
      orders: /\b(?:pesanan|orders?|jumlah\s+penjualan|total\s+pesanan)\b/i,
      ctr: /\b(?:CTR|click.?through.?rate|rasio klik(?: tayang)?|rasio klik)\b/i,
      creators: /\b(?:jumlah\s+kreator|jumlah\s+creator(?:s)?|affiliate\s+creator(?:s)?|creator\s+affiliate)\b/i,
      cart: /\b(?:pembeli|memasukkan|menambahkan|masuk\s+ke|add.?to.?cart|cart\s+adds?|keranjang|tambah(?:kan)?|ditambahkan|produk\s+ditambahkan)\b/i
    };
    const metricKeys = Object.keys(labelRules);
    const unrelatedMetric = /\b(?:views?|tayangan|ditonton|penayangan|video|likes?|suka|komentar|comments?|shares?|dibagikan|impressions?|jangkauan|kreator\s+challenge|tren\s+produk|7\s+hari\s+terakhir)\b/i;
    const parseNumber = raw => {
      const match = String(raw || '').match(/(\d[\d.,]*)(?:\s*([KMB]))?\s*(%|％)?/i);
      if (!match) return null;
      let token = match[1].replace(/\s/g, '');
      if (/^\d{1,3}(?:\.\d{3})+$/.test(token)) token = token.replace(/\./g, '');
      else if (/^\d{1,3}(?:,\d{3})+$/.test(token)) token = token.replace(/,/g, '');
      else token = token.replace(',', '.');
      let value = Number(token);
      const suffix = String(match[2] || '').toLowerCase();
      if (suffix === 'k') value *= 1e3;
      if (suffix === 'm') value *= 1e6;
      if (suffix === 'b') value *= 1e9;
      return Number.isFinite(value) && value >= 0 ? value : null;
    };
    const isNumericOnly = line => /^\s*\d[\d.,]*\s*[KMB]?\s*%?\s*$/i.test(String(line || ''));
    const findMetric = key => {
      const rule = labelRules[key];
      const readValue = raw => {
        const source = String(raw || '');
        if (key === 'ctr') {
          const match = source.match(/(\d[\d.,]*)\s*(?:%|％)/);
          return match ? parseNumber(match[1]) : null;
        }
        return parseNumber(source);
      };
      // Prefer a value on the same line as its own label; stop before another metric label.
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const label = rule.exec(line);
        if (!label) continue;
        let tail = line.slice(label.index + label[0].length);
        const otherLabels = metricKeys.filter(k => k !== key)
          .map(k => labelRules[k].exec(tail)).filter(Boolean).sort((a,b) => a.index-b.index);
        if (otherLabels.length) tail = tail.slice(0, otherLabels[0].index);
        const inline = readValue(tail);
        if (inline !== null) return inline;
        const before = readValue(line.slice(0, label.index));
        if (before !== null) return before;
        // A value below a label is valid only before the next metric label.
        // This avoids borrowing the neighboring card's value in a 2x2 layout.
        for (let j = i + 1; j < Math.min(i + 4, lines.length); j++) {
          const next = lines[j];
          if (unrelatedMetric.test(next)) break;
          if (metricKeys.some(k => labelRules[k].test(next))) break;
          if (key === 'ctr') {
            const pct = readValue(next);
            if (pct !== null) return pct;
          } else if (isNumericOnly(next)) {
            const value = readValue(next);
            if (value !== null) return value;
          }
          if (next.length > 55 || /[A-Za-zÀ-ÿ]{3,}/.test(next)) break;
        }
      }
      return null;
    };

    const shopBadge = /\b(?:mall|power\s*shop|powershop|beli\s*lokal|belilokal|official\s*store|star\s*shop)\b/i;
    const ignored = /^(?:analisa|analisis|tren|trend|statistik|produk|product|tiktok shop|data|7 hari|7 days|overview|ringkasan|performa produk|product performance|produk terlaris|mall|power\s*shop|powershop|beli\s*lokal|belilokal|official\s*store|star\s*shop)$/i;
    const metricLine = line => metricKeys.some(key => labelRules[key].test(line)) ||
      /\b(?:revenue|pendapatan|klik|views|tayangan|komisi|gmv|conversion|konversi|stok|harga|rp\s?\d|terjual)\b/i.test(line);
    const plausibleTitle = line => {
      const clean = String(line || '').replace(/^[•·|\-–—]+\s*/, '').trim();
      return clean.length >= 4 && clean.length <= 180 &&
        !ignored.test(clean) && !metricLine(clean) &&
        !/^https?:/i.test(clean) &&
        !/^\d[\d.,]*\s*(?:%|K|M|B)?$/i.test(clean) &&
        !/^(?:Rp\s*)?[\d.,]+(?:\s*(?:rb|ribu|jt|juta))?$/i.test(clean);
    };

    // Judul produk berada pada bagian setelah "Ringkasan" dan menempel pada label toko.
    // Jangan mengambil label toko/judul yang muncul di bagian lain screenshot.
    let name = '';
    const summaryIndex = lines.findIndex(line => /\bringkasan\b/i.test(line));
    if (summaryIndex >= 0) {
      for (let i = summaryIndex; i < lines.length; i++) {
        const line = lines[i];
        const match = line.match(shopBadge);
        if (!match) continue;
        const remainder = line.slice(match.index + match[0].length)
          .replace(/^[\s:|·•\-–—]+/, '').trim();
        if (plausibleTitle(remainder)) { name = remainder; break; }
        // Some OCR engines split the shop badge and product title into adjacent lines.
        for (let j = i + 1; j <= Math.min(i + 2, lines.length - 1); j++) {
          const next = lines[j];
          if (shopBadge.test(next) || metricLine(next) || /\bringkasan\b/i.test(next)) break;
          if (plausibleTitle(next)) { name = next; break; }
          if (next.length > 180) break;
        }
        if (name) break;
      }
    }
    name = name.replace(/^[•·|\-–—]+\s*/, '').trim();
    if (name && name === name.toLocaleUpperCase('id-ID') && /[A-ZÀ-Þ]/.test(name)) {
      name = name.toLocaleLowerCase('id-ID').replace(/(^|[\s/\-(])([a-zà-ÿ])/g, (m, lead, letter) => lead + letter.toLocaleUpperCase('id-ID'));
    }
    return { name, orders: findMetric('orders'), ctr: findMetric('ctr'), creators: findMetric('creators'), cart: findMetric('cart') };
  }
  // Prefer OCR word coordinates over flattened text: metric cards are arranged in a 2x2 grid,
  // so their values must be matched to labels in the same horizontal card.
  function parseAnalysisScreenshotLayout(data) {
    const words=(data&&data.words||[]).filter(w=>w&&String(w.text||'').trim()&&w.bbox&&
      Number.isFinite(w.bbox.x0)&&Number.isFinite(w.bbox.x1)&&Number.isFinite(w.bbox.y0)&&Number.isFinite(w.bbox.y1))
      .map(w=>({...w,text:String(w.text).trim(),cx:(w.bbox.x0+w.bbox.x1)/2,cy:(w.bbox.y0+w.bbox.y1)/2}));
    if(words.length<4) return null;
    const sorted=[...words].sort((a,b)=>a.cy-b.cy||a.bbox.x0-b.bbox.x0);
    const rows=[];
    for(const w of sorted){
      const tolerance=Math.max(7,(w.bbox.y1-w.bbox.y0)*0.55);
      let row=rows.find(r=>Math.abs(r.cy-w.cy)<=tolerance);
      if(!row){row={cy:w.cy,words:[]};rows.push(row);}
      row.words.push(w); row.cy=row.words.reduce((sum,x)=>sum+x.cy,0)/row.words.length;
    }
    rows.sort((a,b)=>a.cy-b.cy);
    rows.forEach(r=>{r.words.sort((a,b)=>a.bbox.x0-b.bbox.x0);r.text=r.words.map(w=>w.text).join(' ').replace(/\s+/g,' ').trim();});
    const rules={
      orders:/\b(?:pesanan|orders?|jumlah\s+penjualan|total\s+pesanan)\b/i,
      ctr:/\b(?:CTR|click.?through.?rate|rasio\s+klik(?:\s+tayang)?)\b/i,
      creators:/\b(?:(?:jumlah\s+)?kreator(?:\s+aktif)?|(?:jumlah\s+)?creators?|affiliate\s+creator(?:s)?|creator\s+affiliate)\b/i,
      // TikTok Shop labels can wrap: "Pembeli yang menambahkan ke" / "keranjang".
      // Match each distinctive fragment so the bottom-right card still gets an anchor.
      cart:/\b(?:pembeli|menambahkan|memasukkan|masuk\s+ke|add.?to.?cart|cart\s+adds?|keranjang|tambah(?:kan)?|ditambahkan|produk\s+ditambahkan)\b/i
    };
    // Keep this filter local to the layout parser; it runs independently from the text parser.
    const unrelatedMetric = /\b(?:views?|tayangan|ditonton|penayangan|video|likes?|suka|komentar|comments?|shares?|dibagikan|impressions?|jangkauan|kreator\s+challenge|tren\s+produk|7\s+hari\s+terakhir)\b/i;
    const parseNum=(text,key)=>{
      const src=String(text||'');
      const m=key==='ctr'?src.match(/(\d[\d.,]*)\s*(?:%|％)/):src.match(/(\d[\d.,]*)(?:\s*([KMB]))?/i);
      if(!m)return null;
      let t=m[1];
      if(/^\d{1,3}(?:\.\d{3})+$/.test(t))t=t.replace(/\./g,'');
      else if(/^\d{1,3}(?:,\d{3})+$/.test(t))t=t.replace(/,/g,'');
      else t=t.replace(',','.');
      let n=Number(t);const suf=String(m[2]||'').toLowerCase();
      if(suf==='k')n*=1e3;if(suf==='m')n*=1e6;if(suf==='b')n*=1e9;
      return Number.isFinite(n)&&n>=0?n:null;
    };
    const findPhraseCenter=(row,match)=>{
      // Map the matched phrase's character span back to OCR words, retaining their real x coordinates.
      let cursor=0;const spans=[];
      row.words.forEach(w=>{const start=cursor;const end=start+w.text.length;spans.push({w,start,end});cursor=end+1;});
      const hitStart=match.index,hitEnd=hitStart+match[0].length;
      const hit=spans.filter(s=>s.end>hitStart&&s.start<hitEnd).map(s=>s.w);
      if(hit.length)return (Math.min(...hit.map(w=>w.bbox.x0))+Math.max(...hit.map(w=>w.bbox.x1)))/2;
      return row.words[0]?.cx||0;
    };
    const out={name:'',orders:null,ctr:null,creators:null,cart:null};
    const found=[];
    rows.forEach((row,ri)=>{
      for(const key of Object.keys(rules)){
        const re=new RegExp(rules[key].source,rules[key].flags);const match=re.exec(row.text);
        if(!match)continue;
        // Add-to-cart label is long and often fragmented by OCR. Use the whole row
        // as its anchor so the count below the bottom-right card stays in the same column.
        const x=key==='cart' ? row.words.reduce((sum,w)=>sum+w.cx,0)/row.words.length : findPhraseCenter(row,match);
        const tail=row.text.slice(match.index+match[0].length);
        // Only accept an inline metric value when it is the first token after the label.
        // OCR rows often flatten the delta below the value (e.g. "Jumlah kreator 6,4K ▲ 459");
        // searching the whole tail can accidentally select the delta instead of the total.
        const inlineMatch=tail.match(/^\s*[:：]?\s*(\d[\d.,]*(?:\s*[KMB])?\s*(?:%|％)?)(?=\s|$)/i);
        const inline=inlineMatch?parseNum(inlineMatch[1],key):null;
        if(inline!==null&&(key!=='ctr'||/%|％/.test(inlineMatch[1])))out[key]=inline;
        found.push({key,ri,x});
      }
    });
    // Associate values spatially. OCR commonly breaks a long label such as
    // "Pembeli yang memasukkan ke keranjang" into several adjacent rows.
    // A repeated fragment of the SAME label is not a boundary; only a different
    // metric label can stop a search. This prevents the cart value being lost
    // when its label is split, and prevents values leaking between cards.
    for(const label of found){
      if(out[label.key]!==null)continue;
      const sameKeyRows=found.filter(x=>x.key===label.key && Math.abs(x.ri-label.ri)<=2);
      const anchorX=sameKeyRows.length
        ? sameKeyRows.reduce((sum,x)=>sum+x.x,0)/sameKeyRows.length
        : label.x;
      const lastLabelRow=Math.max(label.ri,...sameKeyRows.map(x=>x.ri));
      for(let ri=lastLabelRow+1;ri<Math.min(rows.length,lastLabelRow+8);ri++){
        const row=rows[ri];
        const otherMetric=found.some(x=>x.key!==label.key && x.ri===ri);
        if(otherMetric)break;
        // Ignore further fragments of the same label, but do not treat them as data.
        if(rules[label.key].test(row.text))continue;
        if(unrelatedMetric.test(row.text))break;
        // Change indicators (▲/▼ and their values) are a separate row beneath the
        // main metric. Never treat that row as the metric value itself.
        if(/[▲▼▴▾↑↓]/.test(row.text) || /\b(?:naik|turun|perubahan|change)\b/i.test(row.text)) continue;
        const candidates=row.words.map(w=>({w,n:parseNum(w.text,label.key)}))
          .filter(x=>x.n!==null&&(label.key!=='ctr'||/%|％/.test(x.w.text))
            &&(label.key==='ctr'||!['orders','creators','cart'].includes(label.key)||Number.isInteger(x.n))
            // The value belongs directly below its label in the same card column.
            &&Math.abs(x.w.cx-anchorX)<=Math.max(90,(row.words.reduce((m,w)=>Math.max(m,w.bbox.x1),0)-row.words.reduce((m,w)=>Math.min(m,w.bbox.x0),Infinity))*0.38));
        if(!candidates.length)continue;
        candidates.sort((a,b)=>{
          const dy=a.w.bbox.y0-b.w.bbox.y0;
          if(Math.abs(dy)>1)return dy;
          return Math.abs(a.w.cx-anchorX)-Math.abs(b.w.cx-anchorX);
        });
        const pick=candidates[0];
        // Reject a number clearly closer to a neighboring metric card's label.
        const peers=found.filter(x=>x.key!==label.key && Math.abs(x.ri-label.ri)<=2);
        const peer=peers.sort((a,b)=>Math.abs(a.x-pick.w.cx)-Math.abs(b.x-pick.w.cx))[0];
        if(peer && Math.abs(pick.w.cx-peer.x)+8 < Math.abs(pick.w.cx-anchorX)) break;
        out[label.key]=pick.n;break;
      }
    }
    const badge=/\b(?:mall|power\s*shop|powershop|beli\s*lokal|belilokal|official\s*store|star\s*shop)\b/i;
    const summary=rows.findIndex(r=>/\bringkasan\b/i.test(r.text));
    if(summary>=0){
      for(let i=summary;i<rows.length;i++){
        const row=rows[i],m=badge.exec(row.text);if(!m)continue;
        const before=row.text.slice(0,m.index).replace(/^[\s:|·•\-–—]+|[\s:|·•\-–—]+$/g,'').trim();
        const after=row.text.slice(m.index+m[0].length).replace(/^[\s:|·•\-–—]+/,'').trim();
        const plausibleName=t=>t.length>=4&&t.length<=180&&
          !/\bringkasan\b/i.test(t)&&!Object.values(rules).some(re=>re.test(t))&&
          !/\b(?:statistik|analisis|tren|pesanan|produk terlaris)\b/i.test(t)&&
          !/^\d[\d.,]*\s*(?:%|K|M|B)?$/i.test(t);
        // In some seller dashboards the product title is BEFORE the Mall/PowerShop badge;
        // in others OCR places it after the badge. Test both sides, never the badge itself.
        if(plausibleName(before)){out.name=before;break;}
        if(plausibleName(after)){out.name=after;break;}
        const badgeX=findPhraseCenter(row,m);
        const right=row.words.filter(w=>w.cx>badgeX+2).map(w=>w.text).join(' ').trim();
        if(right.length>=4&&!Object.values(rules).some(re=>re.test(right))){out.name=right;break;}
        for(let j=i+1;j<=Math.min(i+2,rows.length-1);j++){
          const t=rows[j].text;
          if(badge.test(t)||Object.values(rules).some(re=>re.test(t))||/\bringkasan\b/i.test(t))break;
          if(t.length>=4&&t.length<=180&&!/^\d[\d.,]*$/.test(t)){out.name=t;break;}
        }
        if(out.name)break;
      }
    }
    out.name=out.name.replace(/^[•·|\-–—]+/,'').trim();
    return out;
  }

  async function readAnalysisScreenshot() {
    const fileInput = $('analysis-screenshot'), file = fileInput && fileInput.files && fileInput.files[0];
    const urlInput = $('analysis-paste-url'), feedback = $('analysis-paste-feedback');
    const preview = $('analysis-screenshot-preview'), img = $('analysis-screenshot-image');
    const status = $('analysis-screenshot-status'), button = $('analysis-read-screenshot');
    const say = (message, kind='text-slate-400') => {
      if (feedback) { feedback.textContent = message; feedback.className = 'mt-2 text-[10px] ' + kind; }
    };
    if (!file || !/^image\//i.test(file.type)) { say('Pilih screenshot berupa gambar terlebih dahulu.', 'text-rose-400'); return; }
    if (file.size > 12 * 1024 * 1024) { say('Ukuran gambar terlalu besar. Gunakan screenshot di bawah 12 MB.', 'text-rose-400'); return; }
    const pasted = String(urlInput && urlInput.value || '').replace(/\s+/g, ' ').trim();
    const urlMatch = pasted.match(/https?:\/\/[^\s<>"']+/i);
    const productUrl = safeProductUrl(urlMatch ? urlMatch[0].replace(/[),.;]+$/, '') : pasted);
    const pastedTitle = urlMatch ? pasted.slice(0, pasted.indexOf(urlMatch[0])).trim().replace(/^[\s|—–:-]+|[\s|—–:-]+$/g, '').split(/\s+/).filter(Boolean).slice(0,4).join(' ') : '';
    if (preview) preview.classList.remove('hidden');
    if (img) img.src = URL.createObjectURL(file);
    if (button) { button.disabled = true; button.textContent = 'Membaca dengan AI…'; }
    if (status) status.textContent = 'Mengirim screenshot ke Gemini AI…';
    say('Hanya Gemini AI yang digunakan. OCR dinonaktifkan.', 'text-sky-300');
    try {
      if (typeof supabaseClient === 'undefined' || !supabaseClient || !supabaseClient.functions) throw new Error('Koneksi Supabase belum tersedia.');
      const imageDataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Gagal memuat gambar.'));
        reader.readAsDataURL(file);
      });
      const response = await supabaseClient.functions.invoke('analyze-product-screenshot', { body: { image: imageDataUrl, productUrl: productUrl || '' } });
      const data = response && response.data && response.data.data;
      if (response.error || !response.data || !response.data.ok || !data) {
        const payload = response && response.data || {};
        const code = payload.errorCode || (response && response.error ? 'SUPABASE_FUNCTION_INVOKE_ERROR' : 'GEMINI_EMPTY_RESULT');
        const stage = payload.stage ? ' tahap=' + payload.stage : '';
        const http = payload.providerStatus ? ' HTTP_GEMINI=' + payload.providerStatus : '';
        const detail = payload.providerDetail || payload.detail || '';
        const message = payload.error || (response && response.error ? response.error.message : 'Gemini tidak mengembalikan hasil.');
        throw new Error('KODE=' + code + stage + http + ': ' + message + (detail ? ' | Detail: ' + detail : ''));
      }
      const existing = productUrl ? getAnalysisProducts().find(p => safeProductUrl(p.url) === productUrl) : null;
      closeAddProductModal();
      if (existing) openProductEditor(existing.id);
      else { openProductEditor(); $('product-editor-id').value = ''; }
      $('product-editor-name').value = pastedTitle || String(data.name || data.fullName || '').trim();
      $('product-editor-price').value = data.priceRupiah ?? '';
      $('product-editor-url').value = productUrl || '';
      $('product-editor-orders').value = data.orders ?? '';
      $('product-editor-ctr').value = data.ctr ?? '';
      $('product-editor-creators').value = data.creators ?? '';
      $('product-editor-cart').value = data.cart ?? '';
      $('product-editor-period-start').value = data.periodStart || '';
      $('product-editor-period-end').value = data.periodEnd || '';
      $('product-editor-trend-changes').value = JSON.stringify(data.changes || {});
      // Isi persentase komisi secara deterministik bila screenshot menampilkan harga dan komisi per penjualan tetapi persentasenya tidak terbaca.
      const detectedPrice = Number(data.priceRupiah);
      const detectedCommissionAmount = Number(data.commissionAmountRupiah);
      let detectedCommissionPercent = data.commissionPercent;
      if ((detectedCommissionPercent === null || detectedCommissionPercent === undefined || detectedCommissionPercent === '') &&
          Number.isFinite(detectedPrice) && detectedPrice > 0 &&
          Number.isFinite(detectedCommissionAmount) && detectedCommissionAmount >= 0) {
        detectedCommissionPercent = Math.round((detectedCommissionAmount / detectedPrice * 100) * 100) / 100;
      }
      $('product-editor-commission-percent').value = detectedCommissionPercent ?? '';
      $('product-editor-commission-amount').value = data.commissionAmountRupiah ?? '';
      $('product-editor-commission-total').value = data.commissionTotalRupiah ?? '';
      window.__pendingProductAiAnalysis = data.aiAnalysis || null;
      const missing = [
        (data.name || data.fullName || pastedTitle) ? '' : 'nama produk',
        data.orders == null ? 'Pesanan' : '',
        data.ctr == null ? 'CTR' : '',
        data.creators == null ? 'Jumlah Kreator' : '',
        data.cart == null ? 'Add to Cart' : ''
      ].filter(Boolean);
      const message = 'Hasil Gemini AI diterima. ' + (missing.length ? 'Periksa: ' + missing.join(', ') + '.' : 'Empat metrik terisi; periksa sebelum menyimpan.');
      const error = $('product-editor-error');
      if (error) { error.textContent = missing.length ? 'Gemini belum membaca dengan yakin: ' + missing.join(', ') + '.' : ''; error.classList.toggle('hidden', !missing.length); }
      if (status) status.textContent = message;
      say(message, missing.length ? 'text-amber-300' : 'text-emerald-300');
    } catch (e) {
      console.error('Gemini AI screenshot gagal:', e);
      const message = 'Gemini AI gagal: ' + String(e && e.message || 'Kesalahan tidak diketahui') + '. OCR tidak dijalankan. Periksa konfigurasi/koneksi lalu coba lagi.';
      if (status) status.textContent = message;
      say(message, 'text-rose-400');
    } finally {
      if (button) { button.disabled = false; button.textContent = 'Baca Screenshot dengan AI'; }
    }
  }
  window.openAddProductModal = openAddProductModal;
  window.closeAddProductModal = closeAddProductModal;
  window.readAnalysisScreenshot = readAnalysisScreenshot;
  window.addProductFromPastedLink = addProductFromPastedLink;
  window.openProductEditor = openProductEditor;
  window.closeProductEditor = closeProductEditor;
  window.saveProductEditor = saveProductEditor;
  window.renderAnalysisTab = renderAnalysisTab;


  // Interactive affiliate schedule: 30 days including today, with sticky date column.
  let affiliateGridTimes = ['07:00','08:00','09:00','10:00','11:00','12:00','13:00','14:00','15:00'];
  let affiliateGridBase = ['A','B','C','D','E','A','B','C','D'];
  function affiliateScheduleSettings() {
    if(typeof progressData==='undefined'||!progressData||typeof progressData!=='object') return {productsPerDay:3,videosPerDay:3};
    const raw=progressData.__affiliateScheduleSettings||{};
    return {
      productsPerDay:Math.max(1,Math.min(5,Number(raw.productsPerDay)||3)),
      videosPerDay:Math.max(1,Math.min(15,Number(raw.videosPerDay)||3)),
      startTime:/^([01]\d|2[0-3]):[0-5]\d$/.test(raw.startTime||'')?raw.startTime:'07:00',
      endTime:/^([01]\d|2[0-3]):[0-5]\d$/.test(raw.endTime||'')?raw.endTime:'21:00',
      orderMode:raw.orderMode==='grouped'?'grouped':'alternating'
    };
  }
  function buildAffiliateDaySequence(dayIndex, previousLast, previousSequence, olderSequence) {
    const settings=affiliateScheduleSettings();
    const products=['A','B','C','D','E'].slice(0,settings.productsPerDay);
    const videosPerProduct=Math.max(1,Math.min(5,settings.videosPerDay));
    const totalVideos=Math.min(15,products.length*videosPerProduct);
    if(settings.orderMode!=='alternating') return products.flatMap(code=>Array.from({length:videosPerProduct},()=>code)).slice(0,totalVideos);
    const counts=products.map(()=>videosPerProduct);
    const targetGap=totalVideos/Math.max(1,videosPerProduct);
    const search=(remaining,last,path)=>{
      if(path.length===totalVideos) return last!==previousLast?path.slice():null;
      const order=products.map((code,index)=>({code,index,left:remaining[index]}))
        .filter(item=>item.left>0&&item.code!==last&&(path.length!==0||item.code!==previousLast))
        .map(item=>{
          const lastPos=path.lastIndexOf(item.code);
          const gap=lastPos<0?targetGap:path.length-lastPos;
          const spacingPenalty=lastPos<0?Math.abs(path.length-(item.index*targetGap/products.length)):Math.abs(gap-targetGap)*3;
          const todaySlotPenalty=previousSequence&&previousSequence[path.length]===item.code?18:0;
          const olderSlotPenalty=olderSequence&&olderSequence[path.length]===item.code?7:0;
          const samePatternPenalty=previousSequence&&previousSequence[path.length-1]===item.code?30:0;
          const rotation=(item.index-dayIndex-path.length+products.length*10)%Math.max(1,products.length);
          return {...item,score:spacingPenalty+todaySlotPenalty+olderSlotPenalty+samePatternPenalty+rotation*0.01};
        })
        .sort((a,b)=>a.score-b.score||b.left-a.left);
      for(const item of order){
        remaining[item.index]--;
        const result=search(remaining,item.code,path.concat(item.code));
        remaining[item.index]++;
        if(result) return result;
      }
      return null;
    };
    const found=search(counts,null,[]);
    if(found) return found;
    // Keep the hard no-adjacent and cross-day rules for feasible configurations.
    const fallback=[];
    for(let round=0;round<videosPerProduct;round++){
      const offset=(dayIndex+round)%Math.max(1,products.length);
      const row=products.slice(offset).concat(products.slice(0,offset));
      fallback.push(...row);
    }
    return fallback.slice(0,totalVideos);
  }
  function affiliateSequenceForDay(dayIndex) {
    let previousLast=null, previousSequence=null, olderSequence=null, sequence=[];
    for(let day=0;day<=dayIndex;day++){
      sequence=buildAffiliateDaySequence(day,previousLast,previousSequence,olderSequence);
      if(sequence.length) {
        olderSequence=previousSequence;
        previousSequence=sequence;
        previousLast=sequence[sequence.length-1];
      }
    }
    return sequence;
  }
  function configureAffiliateSchedule() {
    const settings=affiliateScheduleSettings();
    const products=['A','B','C','D','E'].slice(0,settings.productsPerDay);
    const videosPerProduct=Math.max(1,Math.min(5,settings.videosPerDay));
    const totalVideos=Math.min(15,products.length*videosPerProduct);
    affiliateGridBase=affiliateSequenceForDay(0);
    const scheduleSettings=affiliateScheduleSettings();
    const start=scheduleSettings.startTime.split(':').map(Number);
    const end=scheduleSettings.endTime.split(':').map(Number);
    const startMinutes=start[0]*60+start[1], endMinutes=end[0]*60+end[1];
    affiliateGridTimes=Array.from({length:totalVideos},(_,i)=>{
      const minutes=totalVideos===1?startMinutes:startMinutes+Math.round(((endMinutes-startMinutes)*i)/(totalVideos-1));
      return String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
    });
  }
  async function saveAffiliateScheduleSettings() {
    const productsInput=$('affiliate-settings-products'), videosInput=$('affiliate-settings-videos');
    if(!productsInput||!videosInput) return;
    const productsPerDay=Math.max(1,Math.min(5,Number(productsInput.value)||1));
    const maxVideosPerProduct=Math.max(1,Math.min(5,Math.floor(15/productsPerDay)));
    const videosPerDay=Math.max(1,Math.min(maxVideosPerProduct,Number(videosInput.value)||1));
    const startTime=$('affiliate-settings-start')?.value||'07:00';
    const endTime=$('affiliate-settings-end')?.value||'21:00';
    const toMinutes=value=>{const p=value.split(':').map(Number);return p[0]*60+p[1];};
    const totalVideos=productsPerDay*videosPerDay;
    const interval=totalVideos>1?(toMinutes(endTime)-toMinutes(startTime))/(totalVideos-1):Infinity;
    const summary=$('affiliate-settings-summary');
    if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(endTime)||toMinutes(endTime)<toMinutes(startTime)||interval<60){
      if(summary) summary.textContent='Rentang jam tidak valid. Atur jam akhir setelah jam mulai dan pastikan jarak setiap upload minimal 1 jam.';
      return;
    }
    if(typeof progressData==='undefined'||!progressData||typeof progressData!=='object') return;
    const modeInput=$('affiliate-settings-order');
    const previousSettings=progressData.__affiliateScheduleSettings?{...progressData.__affiliateScheduleSettings}:null;
    affiliateGridSnapshotPastDays(previousSettings);
    progressData.__affiliateScheduleSettings={productsPerDay,videosPerDay,startTime,endTime,orderMode:modeInput&&modeInput.value==='alternating'?'alternating':'grouped'};
    configureAffiliateSchedule();
    const saved=typeof saveData==='function'?await saveData():false;
    if(saved!==true){
      if(previousSettings) progressData.__affiliateScheduleSettings=previousSettings;
      else delete progressData.__affiliateScheduleSettings;
      configureAffiliateSchedule();
      renderAffiliateSchedule();
      const summary=$('affiliate-settings-summary');
      if(summary) summary.textContent='Gagal menyimpan pengaturan ke cloud. Periksa koneksi/login, lalu coba lagi. Pengaturan lama dipertahankan.';
      if($('affiliate-settings-order')) $('affiliate-settings-order').value=previousSettings?.orderMode==='grouped'?'grouped':'alternating';
      if($('affiliate-settings-products')) $('affiliate-settings-products').value=String(previousSettings?.productsPerDay||3);
      if($('affiliate-settings-videos')) $('affiliate-settings-videos').value=String(previousSettings?.videosPerDay||3);
      if($('affiliate-settings-start')) $('affiliate-settings-start').value=previousSettings?.startTime||'07:00';
      if($('affiliate-settings-end')) $('affiliate-settings-end').value=previousSettings?.endTime||'21:00';
      return;
    }
    renderAffiliateSchedule();
    // Close only after the chosen settings have been saved and the schedule refreshed.
    const panel=$('affiliate-schedule-settings');
    if(panel) panel.style.display='none';
    const currentSettings=affiliateScheduleSettings();
    if($('affiliate-settings-order')) $('affiliate-settings-order').value=currentSettings.orderMode;
    if($('affiliate-settings-products')) $('affiliate-settings-products').value=String(currentSettings.productsPerDay);
    if($('affiliate-settings-videos')) $('affiliate-settings-videos').value=String(Math.max(1,Math.min(5,currentSettings.videosPerDay)));
    if($('affiliate-settings-start')) $('affiliate-settings-start').value=currentSettings.startTime;
    if($('affiliate-settings-end')) $('affiliate-settings-end').value=currentSettings.endTime;
  }
  function ensureAffiliateScheduleSettingsUI() {
    const range=$('affiliate-grid-range');
    const section=range&&range.closest('section');
    if(!section||$('affiliate-schedule-settings')) return;
    const launcher=document.createElement('button');
    launcher.id='affiliate-schedule-settings-launcher'; launcher.type='button';
    launcher.className='fixed bottom-24 right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full border border-emerald-300/40 bg-emerald-600 text-2xl text-white shadow-xl';
    launcher.textContent='⚙'; launcher.title='Pengaturan jadwal'; launcher.setAttribute('aria-label','Buka pengaturan jadwal');
    const panel=document.createElement('div');
    panel.id='affiliate-schedule-settings';
    panel.className='fixed bottom-40 right-4 z-50 w-[min(340px,calc(100vw-2rem))] rounded-2xl border border-slate-700 bg-slate-950 p-4 shadow-2xl';
    panel.style.display='none';
    panel.innerHTML='<div class="mb-3 flex items-center justify-between gap-2"><p class="text-sm font-bold text-slate-100">Pengaturan jadwal upload</p><button id="affiliate-settings-close" type="button" class="rounded-lg px-2 py-1 text-lg text-slate-300" aria-label="Tutup pengaturan">×</button></div><div class="mb-2"><label class="text-xs text-slate-300">Urutan produk<select id="affiliate-settings-order" class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm"><option value="alternating">Selang-seling (A-B-C-D, lalu bergantian)</option><option value="grouped">Berkelompok (AAAA-BBBB-CCCC)</option></select></label></div><div class="grid grid-cols-2 gap-2"><label class="text-xs text-slate-300">Produk per hari<select id="affiliate-settings-products" class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm"><option value="1">1 produk</option><option value="2">2 produk</option><option value="3">3 produk</option><option value="4">4 produk</option><option value="5">5 produk</option></select></label><label class="text-xs text-slate-300">Video per produk<select id="affiliate-settings-videos" class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm"><option value="1">1 video</option><option value="2">2 video</option><option value="3">3 video</option><option value="4">4 video</option><option value="5">5 video</option></select></label></div><div class="mt-2 grid grid-cols-2 gap-2"><label class="text-xs text-slate-300">Jam mulai<input id="affiliate-settings-start" type="time" value="07:00" class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm"></label><label class="text-xs text-slate-300">Jam akhir<input id="affiliate-settings-end" type="time" value="21:00" class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm"></label></div><p id="affiliate-settings-summary" class="mt-3 text-xs leading-relaxed text-emerald-300"></p><p class="mt-2 text-[10px] leading-relaxed text-slate-400">Jadwal dimulai pukul 07.00 dan membagi waktu sampai 21.00. Ini rencana/pengingat di aplikasi, bukan unggah atau jeda otomatis di TikTok/Shopee.</p><button id="affiliate-settings-save" type="button" class="mt-3 w-full rounded-xl bg-emerald-700 px-3 py-2.5 text-xs font-bold text-white">Simpan pengaturan</button>';
    document.body.append(launcher,panel);
    // The schedule settings FAB must only appear while the Schedule tab is active.
    const syncScheduleFabVisibility=()=>{
      const scheduleTab=$('tab-stats');
      const isScheduleActive=!!scheduleTab&&!scheduleTab.classList.contains('hidden');
      launcher.style.display=isScheduleActive?'flex':'none';
      if(!isScheduleActive) panel.style.display='none';
    };
    syncScheduleFabVisibility();
    const scheduleTabForObserver=$('tab-stats');
    if(scheduleTabForObserver&&!scheduleTabForObserver.dataset.scheduleFabObserver){
      const observer=new MutationObserver(syncScheduleFabVisibility);
      observer.observe(scheduleTabForObserver,{attributes:true,attributeFilter:['class']});
      scheduleTabForObserver.dataset.scheduleFabObserver='1';
    }
    const settings=affiliateScheduleSettings();
    $('affiliate-settings-order').value=settings.orderMode==='alternating'?'alternating':'grouped';
    $('affiliate-settings-products').value=String(settings.productsPerDay);
    $('affiliate-settings-videos').value=String(Math.max(1,Math.min(5,settings.videosPerDay)));
    $('affiliate-settings-start').value=settings.startTime;
    $('affiliate-settings-end').value=settings.endTime;
    const updateSummary=()=>{
      const products=Number($('affiliate-settings-products').value)||1;
      const orderSelect=$('affiliate-settings-order');
      const videoSelect=$('affiliate-settings-videos');
      const alternatingOption=Array.from(orderSelect.options).find(option=>option.value==='alternating');
      const alternatingUnavailable=products<3;
      if(alternatingOption) alternatingOption.disabled=alternatingUnavailable;
      if(alternatingUnavailable&&orderSelect.value==='alternating') orderSelect.value='grouped';
      const order=orderSelect.value;
      const maxVideos=Math.max(1,Math.min(5,Math.floor(15/products)));
      Array.from(videoSelect.options).forEach(option=>{option.disabled=Number(option.value)>maxVideos;});
      if(Number(videoSelect.value)>maxVideos) videoSelect.value=String(maxVideos);
      const videos=Number(videoSelect.value)||1, total=products*videos;
      const start=$('affiliate-settings-start').value||'07:00', end=$('affiliate-settings-end').value||'21:00';
      const toMin=value=>{const p=value.split(':').map(Number);return p[0]*60+p[1];};
      const gap=total>1?(toMin(end)-toMin(start))/(total-1):Infinity;
      const valid=toMin(end)>=toMin(start)&&gap>=60;
      const previewTimes=Array.from({length:total},(_,i)=>{const m=toMin(start)+Math.round(((toMin(end)-toMin(start))*i)/Math.max(1,total-1));return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');});
      const previewCodes=order==='alternating'?Array.from({length:total},(_,i)=>String.fromCharCode(65+(i%products))):Array.from({length:total},(_,i)=>String.fromCharCode(65+Math.floor(i/videos)));
      $('affiliate-settings-summary').textContent='Total '+total+' video per hari ('+products+' produk × '+videos+' video per produk). Urutan: '+(order==='alternating'?'selang-seling':'berkelompok')+'. Jam '+start+'–'+end+'. '+(valid?'Jarak antarupload sekitar '+Math.floor(gap/60)+' jam atau lebih.':'Rentang tidak cukup: jarak minimal 1 jam antarupload. Perlebar jam atau kurangi jumlah video.')+(alternatingUnavailable?' Mode selang-seling memerlukan minimal 3 produk.':'')+' Pratinjau: '+previewTimes.map((time,i)=>time+' '+previewCodes[i]).join(' · ');
    };
    launcher.addEventListener('click',()=>{const opening=panel.style.display==='none';if(opening){configureAffiliateSchedule();renderAffiliateSchedule();const current=affiliateScheduleSettings();$('affiliate-settings-order').value=current.orderMode==='alternating'?'alternating':'grouped';$('affiliate-settings-products').value=String(current.productsPerDay);$('affiliate-settings-videos').value=String(Math.max(1,Math.min(5,current.videosPerDay)));}panel.style.display=opening?'block':'none';if(opening)updateSummary();});
    $('affiliate-settings-close').addEventListener('click',()=>{panel.style.display='none';});
    $('affiliate-settings-products').addEventListener('change',updateSummary);
    $('affiliate-settings-order').addEventListener('change',updateSummary);
    $('affiliate-settings-videos').addEventListener('change',updateSummary);
    $('affiliate-settings-start').addEventListener('change',updateSummary);
    $('affiliate-settings-end').addEventListener('change',updateSummary);
    $('affiliate-settings-save').addEventListener('click',saveAffiliateScheduleSettings);
    updateSummary();
  }
  function affiliateGridStartDate() {
    const d = new Date();
    d.setHours(12,0,0,0);
    d.setDate(d.getDate()-1);
    return d;
  }
  function affiliateGridDateKey(d) {
    return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  }
  function affiliateGridDateLabel(d) {
    return d.toLocaleDateString('id-ID',{day:'2-digit',month:'2-digit',year:'numeric'});
  }
  function affiliateGridDaySchedules() {
    if(typeof progressData==='undefined'||!progressData||typeof progressData!=='object') return {};
    if(!progressData.__affiliateGridDaySchedules||typeof progressData.__affiliateGridDaySchedules!=='object') progressData.__affiliateGridDaySchedules={};
    return progressData.__affiliateGridDaySchedules;
  }
  function affiliateGridMigrateCompletedDaySnapshots() {
    const snapshots=affiliateGridDaySchedules(), done=affiliateGridDoneData(), products=affiliateGridSlotProducts();
    let changed=false;
    const grouped={};
    Object.keys(done).forEach(key=>{
      if(done[key]!==true) return;
      const match=key.match(/^(\d{4}-\d{2}-\d{2})_(\d{2}:\d{2})$/);
      if(!match||snapshots[match[1]]) return;
      (grouped[match[1]]||(grouped[match[1]]=[])).push(match[2]);
    });
    Object.keys(grouped).forEach(dateKey=>{
      const times=Array.from(new Set(grouped[dateKey])).sort();
      const sequence=times.map(time=>products[dateKey+'_'+time]);
      const validCodes=sequence.every(code=>['A','B','C','D','E'].includes(code));
      const codes=Array.from(new Set(sequence));
      const counts=codes.map(code=>sequence.filter(item=>item===code).length);
      // Safely recover fully completed historical days (e.g. 3 products × 3 videos)
      // from the immutable completed-slot timestamps and product snapshots.
      const evenlyCompleted=counts.length>0&&counts.every(count=>count===counts[0]);
      if(validCodes&&times.length>=3&&times.length<=15&&evenlyCompleted&&times[0]==='07:00'&&times[times.length-1]==='21:00'){
        snapshots[dateKey]={times,sequence,settings:{productsPerDay:codes.length,videosPerDay:counts[0],startTime:times[0],endTime:times[times.length-1],orderMode:'saved-history'}};
        changed=true;
      }
    });
    return changed;
  }
  function affiliateGridTimesForDate(dateKey) {
    const saved=affiliateGridDaySchedules()[dateKey];
    return saved&&Array.isArray(saved.times)&&saved.times.length?saved.times:affiliateGridTimes;
  }
  function affiliateGridSequenceForDate(dateKey, dayIndex) {
    const saved=affiliateGridDaySchedules()[dateKey];
    return saved&&Array.isArray(saved.sequence)&&saved.sequence.length?saved.sequence:affiliateSequenceForDay(dayIndex);
  }
  function affiliateGridSnapshotPastDays(previousSettings) {
    if(!previousSettings) return;
    const snapshots=affiliateGridDaySchedules();
    const current=progressData.__affiliateScheduleSettings;
    const today=new Date();today.setHours(12,0,0,0);
    const todayKey=affiliateGridDateKey(today);
    // Generate each past day's schedule using the settings that were active before this save.
    progressData.__affiliateScheduleSettings={...previousSettings};
    configureAffiliateSchedule();
    const start=new Date(today);start.setDate(start.getDate()-30);
    for(let offset=0;offset<30;offset++){
      const date=new Date(start);date.setDate(start.getDate()+offset);
      const key=affiliateGridDateKey(date);
      if(key>=todayKey||snapshots[key]) continue;
      const dayIndex=Math.max(0,Math.floor((date.getTime()-affiliateGridStartDate().getTime())/86400000));
      snapshots[key]={times:affiliateGridTimes.slice(),sequence:affiliateSequenceForDay(dayIndex),settings:{...previousSettings}};
    }
    progressData.__affiliateScheduleSettings=current;
    configureAffiliateSchedule();
  }
  function affiliateGridDoneData() {
    if(typeof progressData==='undefined'||!progressData||typeof progressData!=='object') return {};
    if(!progressData.__affiliateGridDone||typeof progressData.__affiliateGridDone!=='object') progressData.__affiliateGridDone={};
    return progressData.__affiliateGridDone;
  }
  // Snapshot product identity for completed slots so later setting changes do not rewrite history.
  function affiliateGridSlotProducts() {
    if(typeof progressData==='undefined'||!progressData||typeof progressData!=='object') return {};
    if(!progressData.__affiliateGridSlotProducts||typeof progressData.__affiliateGridSlotProducts!=='object') progressData.__affiliateGridSlotProducts={};
    return progressData.__affiliateGridSlotProducts;
  }
  function affiliateGridSlotNoteIds() {
    if(typeof progressData==='undefined'||!progressData||typeof progressData!=='object') return {};
    if(!progressData.__affiliateGridSlotNoteIds||typeof progressData.__affiliateGridSlotNoteIds!=='object') progressData.__affiliateGridSlotNoteIds={};
    return progressData.__affiliateGridSlotNoteIds;
  }
  async function toggleAffiliateSlotDone(dateKey, time, productCode) {
    const itemKey=dateKey+'_'+time;
    const state=affiliateGridDoneData(), products=affiliateGridSlotProducts(), noteIds=affiliateGridSlotNoteIds();
    const wasDone=state[itemKey]===true, previousProduct=products[itemKey], previousNoteId=noteIds[itemKey];
    let movedNote=null, previousNoteIndex=-1;
    if(wasDone) { delete state[itemKey]; delete products[itemKey]; delete noteIds[itemKey]; }
    else {
      state[itemKey]=true;
      if(['A','B','C','D','E'].includes(productCode)) products[itemKey]=productCode;
      const assignedNoteId=affiliateGridProductNoteMap()[dateKey+'_'+productCode];
      if(assignedNoteId) {
        noteIds[itemKey]=String(assignedNoteId);
        const notes=getNotes();
        previousNoteIndex=notes.findIndex(note=>String(note.id)===String(assignedNoteId));
        if(previousNoteIndex>0) {
          movedNote=notes.splice(previousNoteIndex,1)[0];
          notes.unshift(movedNote);
        }
      } else delete noteIds[itemKey];
    }
    const saved=typeof saveData==='function'?await saveData():false;
    if(saved!==true){
      if(wasDone){state[itemKey]=true;if(previousProduct)products[itemKey]=previousProduct;if(previousNoteId)noteIds[itemKey]=previousNoteId;}
      else {
        delete state[itemKey];delete products[itemKey];delete noteIds[itemKey];
        if(movedNote){const notes=getNotes();notes.splice(Math.min(previousNoteIndex,notes.length),0,movedNote);}
      }
      renderAffiliateSchedule();
      const detail=$('affiliate-product-detail-title');
      if(detail) detail.textContent='Perubahan belum tersimpan ke cloud. Periksa koneksi/login lalu coba lagi.';
      return false;
    }
    renderAffiliateSchedule();
    if(typeof renderNotes==='function') renderNotes();
    return true;
  }

  function showAffiliateDayTimes(dateKey) {
    const title=$('affiliate-product-detail-title'), timesHost=$('affiliate-product-detail-times');
    if(!title||!timesHost) return;
    const parts=dateKey.split('-').map(Number);
    const d=new Date(parts[0],parts[1]-1,parts[2],12,0,0,0);
    const dayNames=['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];
    title.textContent='Semua jadwal · '+dayNames[d.getDay()]+', '+affiliateGridDateLabel(d);
    timesHost.innerHTML='';
    const dayIndex=Math.max(0,Math.floor((d.getTime()-affiliateGridStartDate().getTime())/86400000));
    const sequence=affiliateGridSequenceForDate(dateKey,dayIndex), dayTimes=affiliateGridTimesForDate(dateKey);
    const done=affiliateGridDoneData(), savedProducts=affiliateGridSlotProducts();
    dayTimes.forEach((time,slot)=>{
      const itemKey=dateKey+'_'+time, code=(done[itemKey]===true&&savedProducts[itemKey])||sequence[slot]||'—';
      const chip=document.createElement('button');
      chip.type='button';
      chip.className='rounded-md border px-3 py-2 text-sm font-bold transition-colors';
      chip.style.borderColor=done[itemKey]===true?'#2563eb':'#0f766e';
      chip.style.background=done[itemKey]===true?'#2563eb':'#064e3b';
      chip.style.color='#ffffff';
      chip.textContent=(done[itemKey]===true?'✓ ':'')+time+' · '+code;
      chip.title=done[itemKey]===true?'Tandai belum selesai':'Tandai sudah upload';
      chip.setAttribute('aria-pressed',done[itemKey]===true?'true':'false');
      chip.addEventListener('click',async()=>{
        const saved=await toggleAffiliateSlotDone(dateKey,time,code);
        if(saved) showAffiliateDayTimes(dateKey);
      });
      timesHost.appendChild(chip);
    });
  }

  function affiliateGridProductNoteMap() {
    if(typeof progressData==='undefined'||!progressData||typeof progressData!=='object') return {};
    if(!progressData.__affiliateGridProductNoteMap||typeof progressData.__affiliateGridProductNoteMap!=='object') progressData.__affiliateGridProductNoteMap={};
    return progressData.__affiliateGridProductNoteMap;
  }
  function showAffiliateProductAssignment(dateKey, productCode) {
    const host=$('affiliate-product-detail-times');
    if(!host) return;
    const notes=getNotes(), mapping=affiliateGridProductNoteMap(), assignmentKey=dateKey+'_'+productCode, current=mapping[assignmentKey]||'';
    const wrap=document.createElement('div'); wrap.className='w-full rounded-lg border border-emerald-500/25 bg-slate-900/70 p-2';
    const label=document.createElement('label'); label.className='mb-1 block text-xs font-semibold text-emerald-200'; label.textContent='Produk '+productCode+' ini produk apa?';
    const select=document.createElement('select'); select.className='w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white';
    const placeholder=document.createElement('option'); placeholder.value=''; placeholder.textContent='Pilih dari daftar Catatan'; select.appendChild(placeholder);
    notes.forEach(note=>{const opt=document.createElement('option');opt.value=String(note.id);opt.textContent=note.name||'Catatan tanpa nama';select.appendChild(opt);});
    select.value=current;
    const status=document.createElement('p'); status.className='mt-1 text-[10px] text-slate-400'; status.textContent=current?'Terhubung dengan produk di Catatan.':'Daftar diambil langsung dari tab Catatan.';
    select.addEventListener('change',async()=>{
      const previous=mapping[assignmentKey]; if(select.value) mapping[assignmentKey]=select.value; else delete mapping[assignmentKey];
      const saved=typeof saveData==='function'?await saveData():false;
      if(saved!==true){if(previous)mapping[assignmentKey]=previous;else delete mapping[assignmentKey];select.value=previous||'';status.textContent='Gagal menyimpan. Periksa koneksi lalu coba lagi.';return;}
      status.textContent=select.value?'Tersimpan: '+(notes.find(n=>String(n.id)===select.value)?.name||'Produk'):'Hubungan produk dihapus.';
      renderNotes();
    });
    wrap.append(label,select,status); host.prepend(wrap);
  }

  function showAffiliateProductTimes(dateKey, productCode) {
    const title=$('affiliate-product-detail-title'), timesHost=$('affiliate-product-detail-times');
    if(!title||!timesHost) return;
    const parts=dateKey.split('-').map(Number);
    const d=new Date(parts[0],parts[1]-1,parts[2],12,0,0,0);
    const dayNames=['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];
    title.textContent='Produk '+productCode+' · '+dayNames[d.getDay()]+', '+affiliateGridDateLabel(d)+' — ketuk jam untuk menandai selesai';
    timesHost.innerHTML='';
    // Keep the selected product/date highlighted green until another cell is selected.
    window.__affiliateGridSelected={dateKey,productCode};
    const dayIndex=Math.max(0,Math.floor((d.getTime()-affiliateGridStartDate().getTime())/86400000));
    const daySequence=affiliateGridSequenceForDate(dateKey,dayIndex), dayTimes=affiliateGridTimesForDate(dateKey);
    const done=affiliateGridDoneData(), savedProducts=affiliateGridSlotProducts();
    const matching=[];
    daySequence.forEach((plannedCode,slot)=>{
      const time=dayTimes[slot], itemKey=dateKey+'_'+time;
      const code=done[itemKey]===true?(savedProducts[itemKey]||plannedCode):plannedCode;
      if(code===productCode) matching.push({time,done:done[itemKey]===true});
    });
    if(!matching.length){
      const empty=document.createElement('span');empty.className='text-xs text-slate-400';empty.textContent='Tidak ada slot untuk produk ini.';timesHost.appendChild(empty);return;
    }
    matching.forEach(item=>{
      const chip=document.createElement('button');
      chip.type='button';
      chip.className='rounded-md border px-3 py-2 text-sm font-bold transition-colors';
      chip.style.borderColor=item.done?'#2563eb':'#0f766e';
      chip.style.background=item.done?'#2563eb':'#064e3b';
      chip.style.color='#ffffff';
      chip.textContent=(item.done?'✓ ':'')+item.time;
      chip.title=item.done?'Tandai belum selesai':'Tandai jam ini selesai';
      chip.setAttribute('aria-pressed',item.done?'true':'false');
      chip.addEventListener('click',async()=>{
        const saved=await toggleAffiliateSlotDone(dateKey,item.time,productCode);
        if(saved) { showAffiliateProductTimes(dateKey,productCode); showAffiliateProductAssignment(dateKey,productCode); }
      });
      timesHost.appendChild(chip);
    });
  }

  function renderAffiliateSchedule() {
    if(!document.getElementById('affiliate-grid-hide-scrollbar')) {
      const style=document.createElement('style');
      style.id='affiliate-grid-hide-scrollbar';
      style.textContent='#affiliate-grid-scroll{scrollbar-width:none;-ms-overflow-style:none}#affiliate-grid-scroll::-webkit-scrollbar{display:none;width:0;height:0}';
      document.head.appendChild(style);
    }
    const head=$('affiliate-grid-head'), body=$('affiliate-grid-body');
    if(!head||!body) return;
    configureAffiliateSchedule();
    ensureAffiliateScheduleSettingsUI();
    const section=$('affiliate-grid-range').closest('section');
    $('affiliate-grid-range').textContent='Riwayat & jadwal 30 hari';
    // Replace the dense timetable with a compact lifetime counter and a navigable monthly calendar.
    let summary=$('affiliate-upload-summary'), calendar=$('affiliate-upload-calendar');
    if(!summary){
      summary=document.createElement('button');
      summary.id='affiliate-upload-summary'; summary.type='button';
      summary.className='mb-2 flex w-full items-center justify-between rounded-xl border border-emerald-500/25 bg-emerald-950/40 p-3 text-left';
      section.insertBefore(summary,section.firstChild);
    }
    if(!calendar){
      calendar=document.createElement('div'); calendar.id='affiliate-upload-calendar';
      calendar.className='mb-3 rounded-xl border border-slate-700 bg-slate-900/70 p-3';
      calendar.style.display='none';
      calendar.innerHTML='<div class="mb-3 flex items-center justify-between gap-2"><button id="affiliate-calendar-prev" type="button" class="rounded-lg bg-slate-800 px-3 py-2 text-white" aria-label="Bulan sebelumnya">‹</button><div id="affiliate-calendar-month" class="text-sm font-bold text-white"></div><button id="affiliate-calendar-next" type="button" class="rounded-lg bg-slate-800 px-3 py-2 text-white" aria-label="Bulan berikutnya">›</button></div><div class="grid grid-cols-7 gap-1 text-center text-[10px] text-slate-400"><span>Min</span><span>Sen</span><span>Sel</span><span>Rab</span><span>Kam</span><span>Jum</span><span>Sab</span></div><div id="affiliate-calendar-days" class="mt-2 grid grid-cols-7 gap-1"></div><div id="affiliate-calendar-detail" class="mt-3 rounded-lg border border-slate-700 bg-slate-950/60 p-3"><p class="text-xs text-slate-400">Pilih tanggal untuk melihat jumlah video yang sudah di-upload.</p></div>';
      summary.after(calendar);
    }
    let insights=$('affiliate-schedule-insights');
    if(!insights){
      insights=document.createElement('div');insights.id='affiliate-schedule-insights';
      insights.className='mb-3 grid grid-cols-2 gap-2';
      summary.after(insights);
    }
    // Keep a rolling history window: 30 previous days, today, and 30 upcoming days.
    const stickyHead=head.closest('div');
    const legend=stickyHead&&stickyHead.previousElementSibling;
    const scroll=$('affiliate-grid-scroll');
    const detail=$('affiliate-product-detail');
    // Header and body scroll in separate vertical regions; keep their horizontal
    // positions mirrored so hour labels stay aligned with product columns.
    if(stickyHead&&scroll&&!stickyHead.dataset.horizontalSync){
      let syncing=false;
      const mirrorScroll=(source,target)=>()=>{
        if(syncing) return;
        syncing=true;
        target.scrollLeft=source.scrollLeft;
        syncing=false;
      };
      stickyHead.addEventListener('scroll',mirrorScroll(stickyHead,scroll),{passive:true});
      scroll.addEventListener('scroll',mirrorScroll(scroll,stickyHead),{passive:true});
      stickyHead.dataset.horizontalSync='1';
    }
    [stickyHead,legend,scroll,detail].forEach(el=>{if(el)el.style.display='';});
    const now=new Date(); now.setHours(12,0,0,0);
    const done=affiliateGridDoneData();
    const migratedSnapshots=affiliateGridMigrateCompletedDaySnapshots();
    if(migratedSnapshots&&typeof saveData==='function') saveData();
    const uploadedKeys=Object.keys(done).filter(k=>done[k]===true);
    const validUploadKeys=uploadedKeys.map(k=>k.match(/^(\d{4}-\d{2}-\d{2})_(\d{2}:\d{2})$/)).filter(Boolean);

    const todayKey=affiliateGridDateKey(now);
    const todayDone=Object.keys(done).filter(k=>k.startsWith(todayKey+'_')&&done[k]===true).length;
    const targetToday=affiliateGridTimes.length;
    const weekStart=new Date(now);weekStart.setDate(now.getDate()-6);
    const weekDone=uploadedKeys.filter(k=>{const m=k.match(/^(\d{4}-\d{2}-\d{2})_/);return m&&m[1]>=affiliateGridDateKey(weekStart)&&m[1]<=todayKey;}).length;
    const weekTarget=targetToday*7;
    summary.innerHTML='<span class="min-w-0 flex-1"><span class="block text-[10px] text-emerald-200">Total video di-upload</span><span class="mt-0.5 block text-2xl font-extrabold text-white tabular-nums">'+uploadedKeys.length+'</span><span class="mt-0.5 block text-[9px] text-slate-400">Semua tanggal</span></span><span class="mx-2 h-9 w-px shrink-0 bg-slate-700"></span><span class="grid shrink-0 grid-cols-2 gap-x-3 text-center"><span><span class="block text-[9px] text-slate-400">7 hari terakhir</span><strong class="mt-0.5 block text-base font-bold text-white tabular-nums">'+weekDone+'</strong><span class="block text-[8px] text-slate-500">video</span></span><span><span class="block text-[9px] text-slate-400">Target 7 hari</span><strong class="mt-0.5 block text-base font-bold text-white tabular-nums">'+weekTarget+'</strong><span class="block text-[8px] text-slate-500">video</span></span></span><span class="ml-2 shrink-0 rounded-full bg-emerald-600 px-2 py-1.5 text-[9px] font-bold text-white">Kalender　⌄</span>';
    const nextSlot=affiliateGridTimes.find(time=>time>String(now.getHours()).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0')&&!done[todayKey+'_'+time]);
    const intervalMinutes=affiliateGridTimes.length>1?Math.round(((()=>{const first=affiliateGridTimes[0].split(':').map(Number),last=affiliateGridTimes[affiliateGridTimes.length-1].split(':').map(Number);return (last[0]*60+last[1])-(first[0]*60+first[1]);})())/(affiliateGridTimes.length-1)):0;
    const intervalLabel=intervalMinutes?((Math.floor(intervalMinutes/60)?Math.floor(intervalMinutes/60)+' jam ':'')+(intervalMinutes%60?intervalMinutes%60+' menit':'')):'—';
    const todayPercent=targetToday?Math.min(100,Math.round(todayDone/targetToday*100)):0;
    insights.className='mb-2 grid grid-cols-1 gap-1';
    insights.innerHTML='<div class="rounded-lg border border-emerald-500/20 bg-slate-900/70 px-2 py-1.5"><div class="flex items-center justify-between text-[10px]"><span class="font-semibold text-slate-200">Progres hari ini</span><strong class="text-emerald-300 tabular-nums">'+todayDone+'/'+targetToday+' video · '+todayPercent+'%</strong></div><div class="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-700"><div class="h-full rounded-full bg-emerald-500" style="width:'+todayPercent+'%"></div></div><div class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[9px] text-slate-400"><span>'+(nextSlot?'Slot berikutnya belum selesai: '+nextSlot:todayDone>=targetToday?'Target hari ini tercapai.':'Tidak ada slot berikutnya hari ini.')+'</span><span class="text-emerald-300">Jadwal video tiap '+(intervalMinutes?intervalLabel:'—')+'</span></div></div>';
    const latestKey=validUploadKeys.map(m=>m[1]).sort().slice(-1)[0];
    const latestDate=latestKey?new Date(Number(latestKey.slice(0,4)),Number(latestKey.slice(5,7))-1,Number(latestKey.slice(8,10)),12):now;
    if(!window.__affiliateCalendarMonth) window.__affiliateCalendarMonth={year:latestDate.getFullYear(),month:latestDate.getMonth()};
    if(!window.__affiliateCalendarSelected) window.__affiliateCalendarSelected=latestKey||affiliateGridDateKey(now);
    // Always read upload history from the latest progressData when the calendar is redrawn.
    const countForDate=key=>Object.keys(affiliateGridDoneData()).filter(k=>k.startsWith(key+'_')&&affiliateGridDoneData()[k]===true).length;

    // Rebuild the original 30-day product/hour planner, preserving every saved completion.
    const headRow=document.createElement('tr');
    const dateHead=document.createElement('th'); dateHead.textContent='Tanggal';
    dateHead.className='sticky left-0 z-30 min-w-[68px] w-[68px] border border-slate-700 px-1 py-1 text-left text-[9px] text-white'; dateHead.style.width='68px';
    dateHead.style.background='#244d35'; headRow.appendChild(dateHead);
    const gridStartDateForHeader=affiliateGridStartDate();
    const gridDates=Array.from({length:7},(_,dayIndex)=>{const date=new Date(gridStartDateForHeader);date.setDate(gridStartDateForHeader.getDate()+dayIndex);return affiliateGridDateKey(date);});
    const maxSlots=Math.max(0,...gridDates.map(key=>affiliateGridTimesForDate(key).length));
    const dateColWidth=74;
    const gridAvailableWidth=Math.max(320,(scroll&&scroll.clientWidth)||600);
    const slotColWidth=Math.max(38,Math.floor((gridAvailableWidth-dateColWidth)/Math.max(1,maxSlots)));
    const gridTableWidth=dateColWidth+(slotColWidth*maxSlots);
    const headTable=$('affiliate-grid-head-table'), bodyTable=$('affiliate-grid-table');
    [headTable,bodyTable].forEach(table=>{if(table){table.style.width=gridTableWidth+'px';table.style.minWidth=gridTableWidth+'px';table.style.maxWidth='none';}});
    dateHead.style.width=dateColWidth+'px';dateHead.style.minWidth=dateColWidth+'px';dateHead.style.maxWidth=dateColWidth+'px';
    dateHead.className='sticky left-0 z-30 border border-slate-700 px-1 py-1 text-left text-[10px] font-bold text-white';
    for(let slot=0;slot<maxSlots;slot++){
      const th=document.createElement('th'); th.textContent='Slot '+(slot+1);
      th.className='border border-slate-700 px-0 py-1 text-[10px] font-bold text-white'; th.style.width=slotColWidth+'px';th.style.minWidth=slotColWidth+'px';th.style.maxWidth=slotColWidth+'px';
      th.style.background='#244d35'; headRow.appendChild(th);
    }
    head.innerHTML=''; head.appendChild(headRow);
    body.innerHTML='';
    const gridStart=affiliateGridStartDate();
    for(let dayIndex=0;dayIndex<7;dayIndex++){
      const date=new Date(gridStart); date.setDate(gridStart.getDate()+dayIndex);
      const isToday=affiliateGridDateKey(date)===affiliateGridDateKey(now);
      const dateKey=affiliateGridDateKey(date);
      const sequence=affiliateGridSequenceForDate(dateKey,dayIndex), dayTimes=affiliateGridTimesForDate(dateKey);
      const tr=document.createElement('tr');
      if(dateKey===affiliateGridDateKey(new Date(now.getFullYear(),now.getMonth(),now.getDate()-1,12))) tr.dataset.affiliateYesterday='true';
      if(isToday) tr.dataset.affiliateToday='true';
      const dateCell=document.createElement('th');
      dateCell.className='sticky left-0 z-10 border border-slate-800 px-1 py-1 text-left text-[9px] font-semibold leading-tight text-slate-200'; dateCell.style.width=dateColWidth+'px'; dateCell.style.minWidth=dateColWidth+'px'; dateCell.style.maxWidth=dateColWidth+'px';
      dateCell.style.background=isToday?'#14532d':'#1f2937';
      dateCell.innerHTML='<span class="block font-bold">'+date.toLocaleDateString('id-ID',{weekday:'short'})+(isToday?' · HARI INI':'')+'</span><span class="mt-0.5 block">'+affiliateGridDateLabel(date)+'</span>';
      dateCell.style.cursor='pointer';
      dateCell.title='Ketuk untuk melihat semua jam upload tanggal ini';
      dateCell.addEventListener('click',()=>showAffiliateDayTimes(dateKey));
      tr.appendChild(dateCell);
      const savedProducts=affiliateGridSlotProducts();
      for(let slot=0;slot<maxSlots;slot++){
        const td=document.createElement('td'); td.className='border border-slate-800 p-0'; td.style.width=slotColWidth+'px'; td.style.minWidth=slotColWidth+'px'; td.style.maxWidth=slotColWidth+'px';
        const time=dayTimes[slot];
        if(!time){td.className+=' bg-slate-950/40';tr.appendChild(td);continue;}
        const itemKey=dateKey+'_'+time, isDone=done[itemKey]===true;
        const code=(isDone&&savedProducts[itemKey])||sequence[slot]||'—';
        const cell=document.createElement('button'); cell.type='button';
        cell.className='flex h-[42px] min-h-[42px] w-full flex-col items-center justify-center leading-tight'; cell.style.width='100%'; cell.style.minWidth='0';
        cell.innerHTML='<span class="text-[10px] font-bold text-white">'+time+'</span><span class="text-[12px] font-extrabold text-white">'+(isDone?'✓ ':'')+safeText(code)+'</span>';
        const isSelected=!!(window.__affiliateGridSelected&&window.__affiliateGridSelected.itemKey===itemKey);
        cell.style.background=isDone?'#1d4ed8':(isSelected?'#0f766e':'#10251d');
        if(isSelected){cell.style.outline='2px solid #6ee7b7';cell.style.outlineOffset='-2px';}
        cell.style.color=isDone?'#fff':'#b7d7c5';
        cell.setAttribute('aria-pressed',isDone?'true':'false');
        cell.title=dateKey+' · '+time+' · Produk '+code+(isDone?' · sudah upload':' · tandai sudah upload');
        cell.addEventListener('click',()=>{window.__affiliateGridSelected={dateKey,productCode:code,itemKey};renderAffiliateSchedule();showAffiliateProductTimes(dateKey,code);showAffiliateProductAssignment(dateKey,code);});
        td.appendChild(cell); tr.appendChild(td);
      }
      body.appendChild(tr);
    }
    if(scroll) {
      scroll.style.display='block';
      // Exactly seven dates are rendered: yesterday first, today second.
      // Vertical scrolling is disabled; horizontal scrolling remains available.
      scroll.scrollTop=0;
      scroll.style.overflowY='hidden';
      scroll.style.overflowX='auto';
    }
    const renderCalendar=()=>{
      // Do not rely on the upload snapshot captured during the initial page render.
      // Month navigation must reflect the complete, latest history for every date.
      const calendarDone=affiliateGridDoneData();
      const calendarUploadedKeys=Object.keys(calendarDone).filter(k=>calendarDone[k]===true&&/^\d{4}-\d{2}-\d{2}_\d{2}:\d{2}$/.test(k));
      const calendarCountForDate=key=>calendarUploadedKeys.filter(k=>k.startsWith(key+'_')).length;
      const selected=window.__affiliateCalendarSelected;
      const state=window.__affiliateCalendarMonth;
      $('affiliate-calendar-month').textContent=new Date(state.year,state.month,1).toLocaleDateString('id-ID',{month:'long',year:'numeric'});
      const host=$('affiliate-calendar-days'); host.innerHTML='';
      const first=new Date(state.year,state.month,1,12), offset=first.getDay();
      const days=new Date(state.year,state.month+1,0).getDate();
      for(let n=0;n<offset;n++){const blank=document.createElement('span');host.appendChild(blank);}
      for(let day=1;day<=days;day++){
        const d=new Date(state.year,state.month,day,12), key=affiliateGridDateKey(d), count=calendarCountForDate(key);
        const b=document.createElement('button');b.type='button';
        b.className='relative flex min-h-[48px] flex-col items-center justify-center rounded-lg border text-xs';
        b.style.borderColor=key===selected?'#34d399':'#334155';
        b.style.background=key===selected?'#065f46':count?'#123d2c':'#111827';
        b.style.color='#f8fafc';
        b.innerHTML='<span class="font-bold">'+day+'</span><span class="mt-0.5 text-[9px]" style="color:'+(count?'#6ee7b7':'#64748b')+'">'+(count?count+' video':'—')+'</span>';
        b.addEventListener('click',()=>{window.__affiliateCalendarSelected=key;renderCalendar();});
        host.appendChild(b);
      }
      const parts=selected.split('-').map(Number), date=new Date(parts[0],parts[1]-1,parts[2],12);
      const dayNames=['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];
      const count=calendarCountForDate(selected);
      const detail=$('affiliate-calendar-detail');
      const selectedDayIndex=Math.max(0,Math.floor((date.getTime()-affiliateGridStartDate().getTime())/86400000));
      const plannedSequence=affiliateGridSequenceForDate(selected,selectedDayIndex), plannedTimes=affiliateGridTimesForDate(selected);
      const plannedCount=plannedSequence.length, remaining=Math.max(0,plannedCount-count);
      detail.innerHTML='<div class="flex items-center justify-between gap-2"><div><p class="text-sm font-bold text-white">'+dayNames[date.getDay()]+', '+affiliateGridDateLabel(date)+'</p><p class="mt-1 text-xs text-emerald-300">'+count+' dari '+plannedCount+' video selesai · '+remaining+' belum selesai</p></div><span class="rounded-lg bg-slate-800 px-2 py-1 text-xs text-slate-300">'+(count?'Ada aktivitas':'Belum ada upload')+'</span></div>';
      if(plannedCount){
        const list=document.createElement('div');list.className='mt-3 flex flex-wrap gap-2';
        plannedTimes.forEach((time,index)=>{
          const itemKey=selected+'_'+time, isDone=calendarDone[itemKey]===true;
          const code=(isDone&&affiliateGridSlotProducts()[itemKey])||plannedSequence[index]||'—';
          const chip=document.createElement('span');chip.className='rounded-md border px-2 py-1 text-xs font-semibold '+(isDone?'border-blue-500/40 bg-blue-600/20 text-blue-200':'border-slate-600 bg-slate-800 text-slate-300');
          chip.textContent=(isDone?'✓ ':'○ ')+time+' · '+code;
          list.appendChild(chip);
        });
        detail.appendChild(list);
      }
    };
    if(!summary.dataset.bound){
      summary.addEventListener('click',()=>{calendar.style.display=calendar.style.display==='none'?'block':'none';});
      const changeCalendarMonth=(delta)=>{const m=window.__affiliateCalendarMonth;m.month+=delta;if(m.month<0){m.month=11;m.year--;}else if(m.month>11){m.month=0;m.year++;}const prefix=String(m.year)+'-'+String(m.month+1).padStart(2,'0')+'-';const latestMonthKey=Object.keys(affiliateGridDoneData()).filter(k=>affiliateGridDoneData()[k]===true&&k.startsWith(prefix)).map(k=>k.slice(0,10)).sort()[0];window.__affiliateCalendarSelected=latestMonthKey||prefix+'01';renderCalendar();};
      $('affiliate-calendar-prev').addEventListener('click',()=>changeCalendarMonth(-1));
      $('affiliate-calendar-next').addEventListener('click',()=>changeCalendarMonth(1));
      summary.dataset.bound='1';
    }
    renderCalendar();
  }
  window.renderAffiliateSchedule=renderAffiliateSchedule;

  // Notes are stored alongside progress data so they sync through the existing cloud save and backup.
  function getNotes() {
    if (typeof progressData === 'undefined' || !progressData) return [];
    if (!Array.isArray(progressData.__notes)) progressData.__notes = [];
    return progressData.__notes;
  }
  async function saveNotes() {
    if (typeof progressData !== 'undefined' && progressData) {
      progressData.__notes = getNotes();
      if (typeof saveData === 'function') await saveData();
    }
    renderNotes();
  }
  function renderNotes() {
    const host = $('notes-list');
    if (!host) return;
    host.innerHTML = '';
    const notes = getNotes();
    if (!notes.length) {
      const empty = document.createElement('div');
      empty.className = 'rounded-2xl border border-dashed border-slate-700 bg-slate-900/50 p-6 text-center';
      empty.innerHTML = '<div class="text-2xl mb-2">📝</div><p class="text-sm font-semibold text-slate-200">Belum ada catatan</p><p class="mt-1 text-xs text-slate-500">Simpan teks dan kumpulan link favoritmu di sini.</p>';
      host.appendChild(empty);
      return;
    }
    notes.forEach((note, index) => {
      const card = document.createElement('section');
      card.className = 'rounded-xl border border-slate-800 bg-slate-900/80 px-2 py-1 flex items-center gap-1.5 shadow-sm';
      const icon = document.createElement('div');
      icon.className = 'shrink-0 flex items-center justify-center w-6 h-6 rounded-md bg-emerald-500/10 text-emerald-300 text-xs';
      icon.textContent = '🗒️';
      const main = document.createElement('div');
      main.className = 'flex-1 min-w-0';
      const name = document.createElement('p');
      name.className = 'text-sm font-semibold text-slate-100 truncate';
      name.title = note.name || 'Catatan tanpa nama';
      name.textContent = note.name || 'Catatan tanpa nama';
      const meta = document.createElement('p');
      meta.className = 'mt-0.5 text-[10px] leading-tight text-slate-500';
      const doneSlots=affiliateGridDoneData(), slotNoteIds=affiliateGridSlotNoteIds();
      const slotProducts=affiliateGridSlotProducts(), productAssignments=affiliateGridProductNoteMap();
      const uploadCount=Object.keys(doneSlots).filter(key=>{
        if(doneSlots[key]!==true||!/^\d{4}-\d{2}-\d{2}_\d{2}:\d{2}$/.test(key)) return false;
        // Prefer the date-specific product assignment over an old slot snapshot.
        // This prevents a stale note ID (e.g. Wiper) from overriding today's A assignment.
        const split=key.split('_'), dateKey=split[0], time=split[1];
        const code=slotProducts[key];
        if(code) {
          const assigned=productAssignments[dateKey+'_'+code];
          if(assigned) return String(assigned)===String(note.id);
          return String(slotNoteIds[key]||'')===String(note.id);
        }
        if(String(slotNoteIds[key]||'')===String(note.id)) return true;
        // Backfill older completed slots that have no stored product code.
        const parts=dateKey.split('-').map(Number), slotDate=new Date(parts[0],parts[1]-1,parts[2],12);
        const startDate=affiliateGridStartDate();
        const dayIndex=Math.max(0,Math.floor((slotDate.getTime()-startDate.getTime())/86400000));
        const sequence=affiliateSequenceForDay(dayIndex), slotIndex=affiliateGridTimes.indexOf(time);
        const plannedCode=slotIndex>=0?sequence[slotIndex]:null;
        return !!plannedCode&&String(productAssignments[dateKey+'_'+plannedCode]||'')===String(note.id);
      }).length;
      const rawCaptionValues = Array.isArray(note.captionVariations) ? note.captionVariations : [note.caption !== undefined ? (note.caption || '') : (note.content || '')];
      const tiktokValues = Array.isArray(note.tiktokCaptionVariations) ? note.tiktokCaptionVariations : [];
      const legacyRaw = String(note.caption !== undefined ? (note.caption || '') : (note.content || '')).trim();
      const legacyUrls = legacyRaw.match(/https?:\/\/[^\s]+/g) || [];
      const legacyIsLinkOnly = !note.link && !Array.isArray(note.captionVariations) && legacyUrls.length > 0 && legacyUrls.join('') === legacyRaw.replace(/\s+/g, '');
      const captionText = rawCaptionValues.filter(v => String(v || '').trim()).filter(v => !(legacyIsLinkOnly && String(v).trim() === legacyRaw));
      const linkText = note.link || (legacyIsLinkOnly ? legacyUrls.join('\n') : '');
      const chars = captionText.reduce((sum, value) => sum + String(value).length, 0);
      const linkCount = (String(linkText || '').match(/(?:https?:\/\/|www\.)[^\s,;]+|(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s,;]*)?/gi) || []).length;
      meta.textContent = 'Link: ' + linkCount + ' · Shopee: ' + captionText.length + ' · TikTok: ' + tiktokValues.filter(v => String(v || '').trim()).length;
      main.append(name, meta);
      const actions = document.createElement('div');
      actions.className = 'flex shrink-0 items-center gap-0.5';
      const copyAll = document.createElement('button');
      copyAll.type = 'button';
      copyAll.className = 'h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/25 px-2 text-[10px] font-semibold text-emerald-300 active:scale-95';
      copyAll.textContent = 'Shopee';
      copyAll.title = 'Salin link dan satu variasi caption Shopee secara acak';
      copyAll.disabled = !linkText.trim() && !captionText.length;
      copyAll.classList.toggle('opacity-40', copyAll.disabled);
      copyAll.addEventListener('click', () => copyNote(note.id));
      const copyTikTok = document.createElement('button');
      copyTikTok.type = 'button';
      copyTikTok.className = 'h-7 rounded-lg border border-sky-400/25 bg-sky-500/15 px-1.5 text-[10px] font-semibold text-sky-300 active:scale-95';
      copyTikTok.textContent = 'TikTok';
      copyTikTok.title = 'Salin satu variasi caption TikTok secara acak';
      copyTikTok.disabled = !tiktokValues.some(v => String(v || '').trim());
      copyTikTok.classList.toggle('opacity-40', copyTikTok.disabled);
      copyTikTok.addEventListener('click', () => copyNote(note.id, 'tiktok'));
      const counter = document.createElement('span');
      counter.className = 'flex h-7 min-w-[1.75rem] shrink-0 items-center justify-center px-0.5 text-[20px] leading-none font-extrabold tabular-nums text-orange-400';
      counter.textContent = String(uploadCount);
      counter.title = uploadCount + ' video selesai di-upload dari jadwal';
      counter.setAttribute('aria-label', uploadCount + ' video selesai di-upload');
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'flex h-7 w-7 items-center justify-center rounded-lg bg-slate-800 text-[10px] text-slate-200 active:scale-95';
      edit.textContent = '✏️';
      edit.title = 'Edit catatan';
      edit.addEventListener('click', () => editNote(note.id));
      const deleteButton = document.createElement('button');
      deleteButton.type = 'button';
      deleteButton.className = 'flex h-7 w-7 items-center justify-center rounded-lg border border-rose-500/25 bg-rose-500/10 text-[10px] text-rose-300 active:scale-95';
      deleteButton.textContent = '🗑';
      deleteButton.title = 'Hapus catatan';
      deleteButton.setAttribute('aria-label', 'Hapus catatan ' + (note.name || 'tanpa nama'));
      deleteButton.addEventListener('click', () => deleteNote(note.id));
      const more = document.createElement('details');
      more.className = 'relative';
      const summary = document.createElement('summary');
      summary.className = 'list-none cursor-pointer flex h-7 w-6 items-center justify-center rounded-lg bg-slate-800 text-xs text-slate-300 active:scale-95';
      summary.textContent = '⋮';
      const menu = document.createElement('div');
      menu.className = 'absolute right-0 top-10 z-20 flex min-w-32 flex-col gap-1 rounded-xl border border-slate-700 bg-slate-950 p-1.5 shadow-xl';
      const makeMenuButton = (label, title, action, disabled) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'rounded-lg px-3 py-2 text-left text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-30';
        b.textContent = label;
        b.title = title;
        b.disabled = !!disabled;
        b.addEventListener('click', () => { more.open = false; action(); });
        return b;
      };
      menu.append(
        makeMenuButton('↑ Pindah ke atas', 'Pindah ke atas', () => moveNote(note.id, -1), index === 0),
        makeMenuButton('↓ Pindah ke bawah', 'Pindah ke bawah', () => moveNote(note.id, 1), index === notes.length - 1),
        makeMenuButton('🗑 Hapus', 'Hapus catatan', () => deleteNote(note.id), false)
      );
      more.append(summary, menu);
      actions.append(counter, edit, deleteButton, copyTikTok, more, copyAll);
      card.append(icon, main, actions);
      host.appendChild(card);
    });
  }
  let editingNoteId = null;
  function openNoteEditor(note) {
    const modal = $('note-editor-modal');
    const nameInput = $('note-editor-name');
    const contentInput = $('note-editor-content');
    const variationInputs = [1, 2, 3].map(i => $('note-editor-content-' + i));
    const tiktokInputs = [1, 2, 3].map(i => $('note-editor-tiktok-' + i));
    const linkInput = $('note-editor-link');
    const title = $('note-editor-title');
    const error = $('note-editor-error');
    if (!modal || !nameInput || !contentInput) return;
    editingNoteId = note ? note.id : null;
    if (title) title.textContent = note ? 'Edit Catatan' : 'Tambah Catatan';
    nameInput.value = note ? (note.name || '') : '';
    let savedCaption = note ? (note.caption !== undefined ? (note.caption || '') : (note.content || '')) : '';
    const savedVariations = note && Array.isArray(note.captionVariations) ? note.captionVariations : [];
    let savedLink = note ? (note.link || '') : '';
    if (note && !savedLink && savedCaption.trim()) {
      const extracted = savedCaption.match(/https?:\/\/[^\s]+/g) || [];
      if (extracted.length && extracted.join('') === savedCaption.replace(/\s+/g, '')) {
        savedLink = extracted.join('\n');
        savedCaption = '';
      }
    }
    const legacyCaption = [savedCaption.trim(), (note && note.hashtags || '').trim()].filter(Boolean).join(' ');
    const values = savedVariations.length ? savedVariations : [legacyCaption, '', ''];
    contentInput.value = values[0] || '';
    variationInputs.forEach((input, index) => { if (input) input.value = values[index] || ''; });
    const tiktokValues = note && Array.isArray(note.tiktokCaptionVariations) ? note.tiktokCaptionVariations : [];
    tiktokInputs.forEach((input, index) => { if (input) input.value = tiktokValues[index] || ''; });
    bindNotePlatformWarnings();
    updateNotePlatformWarnings();
    if (linkInput) linkInput.value = savedLink;
    if (error) { error.textContent = ''; error.classList.add('hidden'); }
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    setTimeout(() => nameInput.focus(), 50);
  }
  function closeNoteEditor() {
    const modal = $('note-editor-modal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    editingNoteId = null;
  }
  function notePlatformIssues(shopeeValues, tiktokValues) {
    const hasTikTok = value => /\btik\s?tok\b/i.test(String(value || ''));
    const hasShopee = value => /\bshopee\b/i.test(String(value || ''));
    return {
      shopee: shopeeValues.some(hasTikTok),
      tiktok: tiktokValues.some(hasShopee)
    };
  }
  function bindNotePlatformWarnings() {
    ['note-editor-content', 'note-editor-content-2', 'note-editor-content-3', 'note-editor-tiktok-1', 'note-editor-tiktok-2', 'note-editor-tiktok-3'].forEach(id => {
      const input = $(id);
      if (input && !input.dataset.platformWarningBound) {
        input.dataset.platformWarningBound = '1';
        input.addEventListener('input', updateNotePlatformWarnings);
      }
    });
  }
  function updateNotePlatformWarnings() {
    const shopeeValues = [1, 2, 3].map(i => $('note-editor-content' + (i === 1 ? '' : '-' + i))?.value || '');
    const tiktokValues = [1, 2, 3].map(i => $('note-editor-tiktok-' + i)?.value || '');
    const issues = notePlatformIssues(shopeeValues, tiktokValues);
    const warning = $('note-editor-platform-warning');
    if (warning) {
      const messages = [];
      if (issues.shopee) messages.push('Caption Shopee tidak boleh memuat kata TikTok atau hashtag TikTok.');
      if (issues.tiktok) messages.push('Caption TikTok tidak boleh memuat kata Shopee atau hashtag Shopee.');
      warning.textContent = messages.join(' ');
      warning.classList.toggle('hidden', !messages.length);
    }
    return issues;
  }
  async function saveNoteEditor() {
    const nameInput = $('note-editor-name');
    const contentInput = $('note-editor-content');
    const linkInput = $('note-editor-link');
    const error = $('note-editor-error');
    const name = nameInput ? nameInput.value.trim() : '';
    const content = contentInput ? contentInput.value : '';
    const captionVariations = [content, ...[2, 3].map(i => $('note-editor-content-' + i)?.value || '')].map(v => String(v).trim().slice(0, 150));
    const tiktokCaptionVariations = [1, 2, 3].map(i => String($('note-editor-tiktok-' + i)?.value || '').trim());
    const link = linkInput ? linkInput.value.trim() : '';
    const platformIssues = updateNotePlatformWarnings();
    if (platformIssues.shopee || platformIssues.tiktok) {
      if (error) { error.textContent = 'Periksa kembali pemisahan teks Shopee dan TikTok.'; error.classList.remove('hidden'); }
      return;
    }
    if (!name) {
      if (error) { error.textContent = 'Nama catatan wajib diisi.'; error.classList.remove('hidden'); }
      return;
    }
    const notes = getNotes();
    if (editingNoteId !== null) {
      const note = notes.find(n => String(n.id) === String(editingNoteId));
      if (note) { note.name = name; note.captionVariations = captionVariations; note.caption = captionVariations[0]; note.content = captionVariations[0]; note.tiktokCaptionVariations = tiktokCaptionVariations; note.link = link; delete note.hashtags; }
    } else {
      notes.push({ id: Date.now(), name, link, captionVariations, tiktokCaptionVariations, caption: captionVariations[0], content: captionVariations[0] });
    }
    closeNoteEditor();
    await saveNotes();
    showNotesFeedback('Catatan berhasil disimpan.');
  }
  let notesFeedbackTimer = null;
  function showNotesFeedback(message, success = false) {
    let el = $('notes-feedback-popup');
    if (!el) {
      el = document.createElement('div');
      el.id = 'notes-feedback-popup';
      el.className = 'fixed inset-0 z-[9999] flex items-center justify-center bg-black/45 px-6';
      el.style.pointerEvents = 'none';
      const card = document.createElement('div');
      card.className = 'w-full max-w-xs rounded-2xl border border-emerald-400/30 bg-slate-900 px-5 py-4 text-center shadow-2xl';
      card.style.pointerEvents = 'auto';
      const icon = document.createElement('div');
      icon.className = 'mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-emerald-500/20 text-2xl text-emerald-300';
      icon.textContent = '✓';
      const title = document.createElement('div');
      title.className = 'mb-1 text-base font-bold text-white';
      title.id = 'notes-feedback-popup-title';
      title.textContent = 'Info Catatan';
      const body = document.createElement('div');
      body.id = 'notes-feedback-popup-message';
      body.className = 'text-sm leading-relaxed text-slate-200';
      card.append(icon, title, body);
      el.appendChild(card);
      document.body.appendChild(el);
    }
    const body = $('notes-feedback-popup-message');
    const title = $('notes-feedback-popup-title');
    const isCopySuccess = success || /berhasil disalin/i.test(message);
    if (title) title.textContent = isCopySuccess ? 'Berhasil disalin' : 'Info Catatan';
    if (body) body.textContent = message;
    el.classList.remove('hidden');
    if (notesFeedbackTimer) clearTimeout(notesFeedbackTimer);
    notesFeedbackTimer = setTimeout(() => {
      el.classList.add('hidden');
      notesFeedbackTimer = null;
    }, 2400);
  }
  function addNote() { openNoteEditor(null); }
  function editNote(id) {
    const note = getNotes().find(n => String(n.id) === String(id));
    if (note) openNoteEditor(note);
  }
  window.addNote = addNote;
  window.renderNotes = renderNotes;
  window.closeNoteEditor = closeNoteEditor;
  window.saveNoteEditor = saveNoteEditor;

  async function copyNote(id, platform = 'shopee') {
    const index = getNotes().findIndex(n => String(n.id) === String(id));
    if (index < 0) return;
    const note = getNotes()[index];
    const legacyCaption = [note.caption !== undefined ? (note.caption || '') : (note.content || ''), (note.hashtags || '')].map(v => String(v).trim()).filter(Boolean).join(' ');
    const variations = (Array.isArray(note.captionVariations) ? note.captionVariations : []).map(v => String(v || '').trim()).filter(Boolean);
    const availableCaptions = platform === 'tiktok'
      ? (Array.isArray(note.tiktokCaptionVariations) ? note.tiktokCaptionVariations : []).map(v => String(v || '').trim()).filter(Boolean)
      : (variations.length ? variations : (legacyCaption ? [legacyCaption] : []));
    const selectedCaption = availableCaptions.length ? availableCaptions[Math.floor(Math.random() * availableCaptions.length)] : '';
    const link = platform === 'shopee' ? (note.link || '').trim() : '';
    const entries = [];
    if (link) entries.push({ label: 'link', text: link });
    if (selectedCaption) entries.push({ label: 'caption + hashtag', text: selectedCaption });
    if (!entries.length) { showNotesFeedback(platform === 'tiktok' ? 'Caption TikTok untuk "' + note.name + '" masih kosong.' : 'Link dan caption Shopee untuk "' + note.name + '" masih kosong.'); return; }
    try {
      for (let i = 0; i < entries.length; i++) {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(entries[i].text);
        } else {
          const area = document.createElement('textarea');
          area.value = entries[i].text;
          area.style.position = 'fixed';
          area.style.opacity = '0';
          area.setAttribute('readonly', '');
          document.body.appendChild(area);
          area.select();
          const ok = document.execCommand('copy');
          area.remove();
          if (!ok) throw new Error('copy failed');
        }
        if (i < entries.length - 1) await new Promise(resolve => setTimeout(resolve, 350));
      }
      // Only a successful Shopee copy moves the note to the bottom.
      if (platform === 'shopee') {
        const currentIndex = getNotes().findIndex(n => String(n.id) === String(id));
        if (currentIndex >= 0 && currentIndex < getNotes().length - 1) {
          const [copiedNote] = getNotes().splice(currentIndex, 1);
          getNotes().push(copiedNote);
          await saveNotes();
        }
      }
      showNotesFeedback(note.name, true);
    } catch (_) {
      showNotesFeedback('Penyalinan tidak lengkap. Catatan tidak dipindahkan. Coba lagi dan periksa izin clipboard.');
    }
  }
  function moveNote(id, direction) {
    const notes = getNotes();
    const i = notes.findIndex(n => String(n.id) === String(id));
    const j = i + direction;
    if (i < 0 || j < 0 || j >= notes.length) return;
    [notes[i], notes[j]] = [notes[j], notes[i]];
    saveNotes();
  }
  function deleteNote(id) {
    const note = getNotes().find(n => String(n.id) === String(id));
    if (!note) return;
    const ok = window.confirm ? window.confirm('Hapus catatan "' + note.name + '"?') : false;
    if (!ok) { showNotesFeedback('Penghapusan dibatalkan.'); return; }
    progressData.__notes = getNotes().filter(n => String(n.id) !== String(id));
    saveNotes();
  }
  window.addNote = addNote;
  window.renderNotes = renderNotes;

  function init() {
    if (initialized) return;
    initialized = true;
    // The old productivity dashboard is intentionally disabled; Analitik is now the Affiliate upload planner.
    addTaskFields('new');
    addTaskFields('edit');
    enhanceSaveFunctions();
    renderAnalysisTab();
    renderAffiliateSchedule();
    const scheduleDate = $('affiliate-schedule-date');
    if (scheduleDate) scheduleDate.addEventListener('change', renderAffiliateSchedule);
    ensureAiAssistant();
    ensureReminderSettings();
    renderDashboard();
    decorateTaskList();
    // Refresh stats after existing UI actions re-render task DOM.
    const list = $('todo-list');
    if (list && 'MutationObserver' in window) new MutationObserver(decorateTaskList).observe(list, { childList: true, subtree: true });
    checkReminders();
    setInterval(checkReminders, 15000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) checkReminders(); });
    window.addEventListener('focus', checkReminders);
    // Keep dashboard XP derived from progress, so cloud restores don't duplicate reward points.
    setInterval(renderDashboard, 30000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  window.addEventListener('load', () => { init(); renderDashboard(); decorateTaskList(); });
})();
