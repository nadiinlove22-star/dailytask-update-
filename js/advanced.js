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
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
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
  function getContentStockData() {
    if (!progressData || typeof progressData !== 'object') return {};
    if (!progressData.__contentStock || typeof progressData.__contentStock !== 'object') progressData.__contentStock = {};
    return progressData.__contentStock;
  }
  function buildAffiliateUploadCountByNote() {
    const counts=new Map();
    try {
      const doneSlots=affiliateGridDoneData(), slotNoteIds=affiliateGridSlotNoteIds();
      const slotProducts=affiliateGridSlotProducts(), productAssignments=affiliateGridProductNoteMap();
      const startDate=affiliateGridStartDate(), sequenceByDay=new Map();
      Object.keys(doneSlots).forEach(key=>{
        if(doneSlots[key]!==true||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}_[0-9]{2}:[0-9]{2}$/.test(key)) return;
        const split=key.split('_'), dateKey=split[0], time=split[1], code=slotProducts[key];
        let noteId='';
        if(code) {
          const assigned=productAssignments[dateKey+'_'+code];
          noteId=assigned?String(assigned):String(slotNoteIds[key]||'');
        } else {
          noteId=String(slotNoteIds[key]||'');
          if(!noteId) {
            const parts=dateKey.split('-').map(Number), slotDate=new Date(parts[0],parts[1]-1,parts[2],12);
            const dayIndex=Math.max(0,Math.floor((slotDate.getTime()-startDate.getTime())/86400000));
            if(!sequenceByDay.has(dayIndex)) sequenceByDay.set(dayIndex,affiliateSequenceForDay(dayIndex));
            const sequence=sequenceByDay.get(dayIndex), slotIndex=affiliateGridTimes.indexOf(time);
            const plannedCode=slotIndex>=0?sequence[slotIndex]:null;
            if(plannedCode) noteId=String(productAssignments[dateKey+'_'+plannedCode]||'');
          }
        }
        if(noteId) counts.set(noteId,(counts.get(noteId)||0)+1);
      });
    } catch(err) { console.error('Gagal menghitung jumlah upload produk:',err); }
    return counts;
  }
  function getNoteUploadCount(note) {
    const doneSlots=affiliateGridDoneData(), slotNoteIds=affiliateGridSlotNoteIds();
    const slotProducts=affiliateGridSlotProducts(), productAssignments=affiliateGridProductNoteMap();
    return Object.keys(doneSlots).filter(key=>{
      if(doneSlots[key]!==true||!/^\d{4}-\d{2}-\d{2}_\d{2}:\d{2}$/.test(key)) return false;
      const split=key.split('_'), dateKey=split[0], time=split[1], code=slotProducts[key];
      if(code) {
        const assigned=productAssignments[dateKey+'_'+code];
        if(assigned) return String(assigned)===String(note.id);
        return String(slotNoteIds[key]||'')===String(note.id);
      }
      if(String(slotNoteIds[key]||'')===String(note.id)) return true;
      const parts=dateKey.split('-').map(Number), slotDate=new Date(parts[0],parts[1]-1,parts[2],12);
      const startDate=affiliateGridStartDate();
      const dayIndex=Math.max(0,Math.floor((slotDate.getTime()-startDate.getTime())/86400000));
      const sequence=affiliateSequenceForDay(dayIndex), slotIndex=affiliateGridTimes.indexOf(time);
      const plannedCode=slotIndex>=0?sequence[slotIndex]:null;
      return !!plannedCode&&String(productAssignments[dateKey+'_'+plannedCode]||'')===String(note.id);
    }).length;
  }
  function estimateContentVideos(rawSeconds) {
    const seconds=Math.max(0,Math.floor(Number(rawSeconds)||0));
    const unusable=Math.floor(seconds/360)*30;
    const usable=Math.max(0,seconds-unusable);
    return {rawSeconds:seconds,usableSeconds:usable,min:Math.floor(usable/20),max:Math.floor(usable/13),expected:Math.round(usable/16.5)};
  }
  function formatDuration(seconds) {
    const n=Math.max(0,Math.floor(seconds||0)), h=Math.floor(n/3600), m=Math.floor((n%3600)/60), sec=n%60;
    return h ? h+':'+String(m).padStart(2,'0')+':'+String(sec).padStart(2,'0') : m+':'+String(sec).padStart(2,'0');
  }
  let editingStockNoteId = null;
  function openStockModal(noteId) {
    const modal=$('content-stock-modal'), select=$('content-stock-product'), minutes=$('content-stock-minutes'), seconds=$('content-stock-seconds'), error=$('content-stock-error');
    if(!modal||!select||!minutes||!seconds) return;
    editingStockNoteId = null;
    const notes=getNotes();
    select.innerHTML='';
    notes.forEach(note=>{
      const opt=document.createElement('option');opt.value=String(note.id);opt.textContent=note.name||'Catatan tanpa nama';select.appendChild(opt);
    });
    if(noteId) select.value=String(noteId);
    select.disabled=false;
    minutes.value='';
    seconds.value='';
    const title=modal.querySelector('h3'), submit=modal.querySelector('button[type="submit"]');
    if(title)title.textContent='Tambah Stok Rekaman';
    if(submit)submit.textContent='Hitung & Simpan';
    if(error){error.textContent='';error.classList.add('hidden');}
    modal.classList.remove('hidden');modal.classList.add('flex');
  }
  function openEditStockModal(noteId) {
    const modal=$('content-stock-modal'), select=$('content-stock-product'), minutes=$('content-stock-minutes'), seconds=$('content-stock-seconds'), error=$('content-stock-error');
    const note=getNotes().find(n=>String(n.id)===String(noteId));
    const active=getContentStockData()[String(noteId)]?.active;
    if(!modal||!select||!minutes||!seconds||!note||!active)return;
    editingStockNoteId=String(noteId);
    select.innerHTML='';
    const opt=document.createElement('option');opt.value=String(note.id);opt.textContent=note.name||'Catatan tanpa nama';select.appendChild(opt);
    select.value=String(note.id);select.disabled=true;
    const raw=Math.max(0,Math.floor(Number(active.rawSeconds)||0));
    minutes.value=String(Math.floor(raw/60));
    seconds.value=String(raw%60);
    const title=modal.querySelector('h3'), submit=modal.querySelector('button[type="submit"]');
    if(title)title.textContent='Edit Durasi Stok';
    if(submit)submit.textContent='Simpan Perubahan';
    if(error){error.textContent='';error.classList.add('hidden');}
    modal.classList.remove('hidden');modal.classList.add('flex');
  }
  function closeStockModal() {
    const modal=$('content-stock-modal');if(modal){modal.classList.add('hidden');modal.classList.remove('flex');}
    editingStockNoteId=null;
  }
  async function saveContentStock() {
    const select=$('content-stock-product'), minutesInput=$('content-stock-minutes'), secondsInput=$('content-stock-seconds'), error=$('content-stock-error');
    const showError=message=>{if(error){error.textContent=message;error.classList.remove('hidden');}};
    const note=getNotes().find(n=>String(n.id)===String(select?.value));
    const minutesRaw=String(minutesInput?.value??'').trim(), secondsRaw=String(secondsInput?.value??'').trim();
    const minutes=minutesRaw===''?0:Number(minutesRaw), secondsPart=secondsRaw===''?0:Number(secondsRaw);
    if(!note){showError('Pilih produk dari Catatan.');return;}
    if(!Number.isInteger(minutes)||minutes<0){showError('Menit harus berupa angka 0 atau lebih.');return;}
    if(!Number.isInteger(secondsPart)||secondsPart<0||secondsPart>59){showError('Detik harus berupa angka 0–59.');return;}
    const seconds=minutes*60+secondsPart;
    if(!seconds){showError('Masukkan durasi rekaman terlebih dahulu.');return;}
    const estimate=estimateContentVideos(seconds);
    if(!estimate.expected){showError('Durasi terlalu singkat untuk menghasilkan estimasi video.');return;}
    const uploads=getNoteUploadCount(note), stock=getContentStockData(), key=String(note.id);
    const current=stock[key]||{history:[]};
    const editing=editingStockNoteId!==null;
    if(editing && editingStockNoteId!==key){showError('Produk stok berubah. Tutup lalu buka ulang edit stok.');return;}
    const active=current.active;
    if(editing && !active){showError('Stok aktif tidak ditemukan. Muat ulang tab Analisa.');return;}
    if(!editing && active) {
      const remaining=Math.max(0,Number(active.expected||0)-Math.max(0,uploads-Number(active.uploadsAtStart||0)));
      if(remaining>0){showError('Stok lama masih diperkirakan tersisa '+remaining+' video. Habiskan dulu sebelum menambah rekaman baru.');return;}
      current.history=Array.isArray(current.history)?current.history:[];
      current.history.push({...active,uploadsAtEnd:uploads,finishedAt:new Date().toISOString()});
    }
    const previous=active?{...active}:null;
    if(editing) {
      const used=Math.max(0,uploads-Number(active.uploadsAtStart||0));
      current.active={...active,...estimate,expected:estimate.expected,editedAt:new Date().toISOString()};
      const remaining=Math.max(0,estimate.expected-used);
      if(typeof saveData==='function'){
        const ok=await saveData();
        if(ok!==true){current.active=previous;showError('Gagal menyimpan perubahan ke cloud. Data stok lama dipertahankan. Coba lagi.');return;}
      }
      closeStockModal();renderAnalysisTab();
      return;
    }
    current.active={...estimate,expected:estimate.expected,uploadsAtStart:uploads,createdAt:new Date().toISOString()};
    stock[key]=current;
    if(typeof saveData==='function'){
      const ok=await saveData();
      if(ok!==true){if(previous)current.active=previous;else delete current.active;showError('Gagal menyimpan stok ke cloud. Coba lagi.');return;}
    }
    closeStockModal();renderAnalysisTab();
  }
  async function cancelActiveContentStock(noteId) {
    const note=getNotes().find(n=>String(n.id)===String(noteId));
    if(!note)return;
    const stock=getContentStockData(), key=String(note.id), current=stock[key], active=current?.active;
    if(!active)return;
    const uploads=getNoteUploadCount(note);
    const used=Math.max(0,uploads-Number(active.uploadsAtStart||0));
    if(!window.confirm('Batalkan stok aktif '+(note.name||'produk ini')+'? Riwayat pembatalan akan disimpan dan counter upload Catatan tidak berubah.'))return;
    const savedActive={...active,cancelledAt:new Date().toISOString(),uploadsAtCancel:uploads,usedAtCancel:used,status:'cancelled'};
    current.history=Array.isArray(current.history)?current.history:[];
    current.history.push(savedActive);
    delete current.active;
    if(typeof saveData==='function'){
      const ok=await saveData();
      if(ok!==true){current.active=active;current.history=current.history.filter(item=>item!==savedActive);alert('Gagal menyimpan pembatalan ke cloud. Stok aktif dipulihkan.');return;}
    }
    renderAnalysisTab();
  }
  async function finishActiveContentStock(noteId) {
    const note=getNotes().find(n=>String(n.id)===String(noteId));
    if(!note)return;
    const stock=getContentStockData(), key=String(note.id), current=stock[key], active=current?.active;
    if(!active)return;
    const uploads=getNoteUploadCount(note);
    const used=Math.max(0,uploads-Number(active.uploadsAtStart||0));
    const remaining=Math.max(0,Number(active.expected||0)-used);
    if(!window.confirm('Tandai stok rekaman '+(note.name||'produk ini')+' sebagai selesai? Sisa estimasi akan direset menjadi 0 dan kamu bisa menambahkan stok baru. Counter upload Catatan tetap aman.'))return;
    const finished={...active,finishedAt:new Date().toISOString(),uploadsAtFinish:uploads,usedAtFinish:used,remainingAtFinish:remaining,status:'finished'};
    current.history=Array.isArray(current.history)?current.history:[];
    current.history.push(finished);
    delete current.active;
    if(typeof saveData==='function'){
      const ok=await saveData();
      if(ok!==true){current.active=active;current.history=current.history.filter(item=>item!==finished);alert('Gagal menyimpan stok selesai ke cloud. Stok aktif dipulihkan.');return;}
    }
    renderAnalysisTab();
  }
  function renderAnalysisTab() {
    const host=$('analysis-products-list');if(!host)return;
    const notes=getNotes(), stock=getContentStockData();
    const uploadCountByNote=buildAffiliateUploadCountByNote();
    host.innerHTML='';
    const total=notes.length;
    let low=0, empty=0, ready=0;
    const rows=notes.map(note=>{
      const uploads=uploadCountByNote.get(String(note.id))||0;
      const batch=stock[String(note.id)]?.active||null;
      const used=batch?Math.max(0,uploads-Number(batch.uploadsAtStart||0)):0;
      const remaining=batch?Math.max(0,Number(batch.expected||0)-used):0;
      if(!batch||remaining===0)empty++;else if(remaining<=15)low++;else ready++;
      return {note,uploads,batch,used,remaining};
    });
    const summary=$('analysis-summary');
    if(summary)summary.innerHTML=
      '<div class="flex items-center justify-between gap-2">'+
        '<div><div class="text-[10px] font-semibold uppercase tracking-[.16em] text-emerald-300/80">Ringkasan stok</div>'+
        '<div class="mt-1 flex items-baseline gap-1.5"><strong class="text-3xl font-extrabold tracking-tight text-white tabular-nums">'+total+'</strong><span class="text-xs font-medium text-slate-300">produk terdaftar</span></div></div>'+
      '</div>'+
      '<div class="mt-3 grid grid-cols-3 gap-2">'+
        '<div class="min-w-0 rounded-xl border border-emerald-400/20 bg-emerald-400/10 px-2 py-2"><div class="text-lg font-bold leading-none text-emerald-300 tabular-nums">'+ready+'</div><div class="mt-1 text-[10px] font-medium text-emerald-100/80">Stok cukup</div></div>'+
        '<div class="min-w-0 rounded-xl border border-amber-400/20 bg-amber-400/10 px-2 py-2"><div class="text-lg font-bold leading-none text-amber-300 tabular-nums">'+low+'</div><div class="mt-1 text-[10px] font-medium text-amber-100/80">Menipis</div></div>'+
        '<div class="min-w-0 rounded-xl border border-rose-400/20 bg-rose-400/10 px-2 py-2"><div class="text-lg font-bold leading-none text-rose-300 tabular-nums">'+empty+'</div><div class="mt-1 text-[10px] font-medium text-rose-100/80">Perlu stok</div></div>'+
      '</div>';
    if(!rows.length){host.innerHTML='<div class="rounded-xl border border-dashed border-slate-700 p-4 text-center text-xs text-slate-400">Belum ada produk di Catatan. Tambahkan produk melalui tab Catatan.</div>';return;}
    rows.sort((a,b)=>a.remaining-b.remaining||a.note.name.localeCompare(b.note.name));
    const fragment=document.createDocumentFragment();
    rows.forEach(({note,uploads,batch,used,remaining})=>{
      const card=document.createElement('article');
      card.className='rounded-lg border border-slate-800 bg-slate-900/60 px-2.5 py-2';
      const top=document.createElement('div');top.className='flex items-center justify-between gap-2';
      const name=document.createElement('div');name.className='min-w-0 flex-1 text-xs font-semibold leading-snug text-slate-100';name.textContent=note.name||'Produk tanpa nama';name.title=name.textContent;
      const badge=document.createElement('span');badge.className='shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold '+(!batch||remaining===0?'bg-rose-500/15 text-rose-300':remaining<=15?'bg-amber-500/15 text-amber-300':'bg-emerald-500/15 text-emerald-300');badge.textContent=!batch?'Belum ada stok':remaining===0?'Habis':remaining<=15?'Menipis':'Tersedia';
      top.append(name,badge);
      const bottom=document.createElement('div');bottom.className='mt-1.5 flex items-center justify-between gap-2';
      const stats=document.createElement('div');stats.className='flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] leading-tight';
      const uploaded=document.createElement('span');uploaded.className='text-slate-400';uploaded.textContent='Upload ';const uploadedVal=document.createElement('b');uploadedVal.className='font-bold text-slate-100 tabular-nums';uploadedVal.textContent=String(uploads);uploaded.append(uploadedVal);
      const left=document.createElement('span');left.className='text-slate-400';left.textContent='Sisa ';const leftVal=document.createElement('b');leftVal.className='font-bold text-emerald-300 tabular-nums';leftVal.textContent=batch?String(remaining):'0';left.append(leftVal);
      stats.append(uploaded,left);
      const actions=document.createElement('div');actions.className='flex shrink-0 items-center gap-1';
      if(batch){
        const edit=document.createElement('button');edit.type='button';edit.className='rounded-md bg-sky-700/80 px-2 py-1 text-[10px] font-semibold text-white';edit.textContent='Edit';edit.addEventListener('click',()=>openEditStockModal(note.id));
        const finish=document.createElement('button');finish.type='button';finish.className='rounded-md bg-emerald-700 px-2 py-1 text-[10px] font-semibold text-white';finish.textContent='Selesai';finish.title='Tutup stok aktif dan reset sisa estimasi';finish.addEventListener('click',()=>finishActiveContentStock(note.id));
        const cancel=document.createElement('button');cancel.type='button';cancel.className='rounded-md bg-rose-900/70 px-2 py-1 text-[10px] font-semibold text-rose-200';cancel.textContent='Batalkan';cancel.addEventListener('click',()=>cancelActiveContentStock(note.id));
        actions.append(edit,finish,cancel);
      } else {
        const action=document.createElement('button');action.type='button';action.className='rounded-md bg-emerald-700 px-2 py-1 text-[10px] font-semibold text-white';action.textContent='＋ Tambah stok';action.title='Tambah stok rekaman';action.addEventListener('click',()=>openStockModal(note.id));actions.append(action);
      }
      bottom.append(stats,actions);
      const details=document.createElement('p');details.className='mt-1 truncate text-[9px] leading-tight text-slate-500';details.textContent=batch?'Rekaman '+formatDuration(batch.rawSeconds)+' · awal '+batch.expected+' video ('+batch.min+'–'+batch.max+') · terpakai '+used:(Array.isArray(stock[String(note.id)]?.history)&&stock[String(note.id)].history.some(item=>item.status==='finished')?'Stok sebelumnya selesai · tambah stok baru':'Belum ada data rekaman');
      details.title=details.textContent;
      card.append(top,bottom,details);
      fragment.appendChild(card);
    });
    host.appendChild(fragment);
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

  window.openStockModal=openStockModal;
  window.closeStockModal=closeStockModal;
  window.saveContentStock=saveContentStock;
  window.openAddProductModal = openAddProductModal;
  window.closeAddProductModal = closeAddProductModal;
  window.readAnalysisScreenshot = readAnalysisScreenshot;
  window.addProductFromPastedLink = addProductFromPastedLink;
  window.openProductEditor = openProductEditor;
  window.closeProductEditor = closeProductEditor;
  window.saveProductEditor = saveProductEditor;
  window.renderAnalysisTab = renderAnalysisTab;
  // Expose Jadwal renderer so tab navigation can refresh it after cloud data loads.
  window.renderAffiliateSchedule = renderAffiliateSchedule;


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
  // Cache generated day sequences. Catatan and Analisa both inspect historical
  // completed slots; rebuilding every prior day's sequence for every note can
  // block the UI when an account has a long upload history.
  const affiliateSequenceCache = new Map();
  function affiliateSequenceForDay(dayIndex) {
    const settings=affiliateScheduleSettings();
    const signature=[settings.productsPerDay,settings.videosPerDay,settings.startTime,settings.endTime,settings.orderMode].join('|');
    let previousLast=null, previousSequence=null, olderSequence=null, sequence=[];
    const target=Math.max(0,Math.floor(Number(dayIndex)||0));
    for(let day=0;day<=target;day++){
      const cacheKey=signature+'|'+day;
      if(affiliateSequenceCache.has(cacheKey)) {
        sequence=affiliateSequenceCache.get(cacheKey);
      } else {
        sequence=buildAffiliateDaySequence(day,previousLast,previousSequence,olderSequence);
        affiliateSequenceCache.set(cacheKey,sequence.slice());
      }
      if(sequence.length) {
        olderSequence=previousSequence;
        previousSequence=sequence;
        previousLast=sequence[sequence.length-1];
      }
    }
    return sequence.slice();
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
    launcher.addEventListener('click',()=>{const opening=panel.style.display==='none';if(opening){const current=affiliateScheduleSettings();$('affiliate-settings-order').value=current.orderMode==='alternating'?'alternating':'grouped';$('affiliate-settings-products').value=String(current.productsPerDay);$('affiliate-settings-videos').value=String(Math.max(1,Math.min(5,current.videosPerDay)));$('affiliate-settings-start').value=current.startTime;$('affiliate-settings-end').value=current.endTime;}panel.style.display=opening?'block':'none';if(opening)updateSummary();});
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
  function affiliateCaptionCopyLog() {
    if(!Array.isArray(progressData.__affiliateCaptionCopyLog)) progressData.__affiliateCaptionCopyLog=[];
    return progressData.__affiliateCaptionCopyLog;
  }
  function affiliateUploadCaptionLog() {
    if(!Array.isArray(progressData.__affiliateUploadCaptionLog)) progressData.__affiliateUploadCaptionLog=[];
    return progressData.__affiliateUploadCaptionLog;
  }
  function latestCopiedCaption(noteId, dateKey) {
    return affiliateCaptionCopyLog().filter(x=>String(x.noteId)===String(noteId)&&x.dateKey===dateKey&&x.caption)
      .sort((a,b)=>String(b.copiedAt).localeCompare(String(a.copiedAt)))[0]||null;
  }
  async function toggleAffiliateSlotDone(dateKey, time, productCode) {
    const itemKey=dateKey+'_'+time;
    const state=affiliateGridDoneData(), products=affiliateGridSlotProducts(), noteIds=affiliateGridSlotNoteIds();
    const wasDone=state[itemKey]===true, previousProduct=products[itemKey], previousNoteId=noteIds[itemKey];
    const uploadLogs=affiliateUploadCaptionLog();
    const previousUploadLogIndex=uploadLogs.findIndex(x=>x.slotKey===itemKey);
    const previousUploadLog=previousUploadLogIndex>=0?uploadLogs[previousUploadLogIndex]:null;
    let movedNote=null, previousNoteIndex=-1;
    if(wasDone) {
      delete state[itemKey]; delete products[itemKey]; delete noteIds[itemKey];
      if(previousUploadLogIndex>=0) uploadLogs.splice(previousUploadLogIndex,1);
    }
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
      const resolvedNoteId=noteIds[itemKey]||affiliateGridProductNoteMap()[dateKey+'_'+productCode]||'';
      const copied=resolvedNoteId?latestCopiedCaption(resolvedNoteId,dateKey):null;
      if(previousUploadLogIndex>=0) uploadLogs.splice(previousUploadLogIndex,1);
      uploadLogs.push({
        slotKey:itemKey,dateKey,time,productCode:String(productCode||''),
        noteId:String(resolvedNoteId||''),productName:(getNotes().find(n=>String(n.id)===String(resolvedNoteId))||{}).name||'',
        platform:copied?.platform||'',caption:copied?.caption||'',variationIndex:copied?.variationIndex??null,
        copiedAt:copied?.copiedAt||'',uploadedAt:new Date().toISOString(),
        captureStatus:copied?'caption_captured':'caption_not_copied'
      });
    }
    const saved=typeof saveData==='function'?await saveData():false;
    if(saved!==true){
      if(wasDone){state[itemKey]=true;if(previousProduct)products[itemKey]=previousProduct;if(previousNoteId)noteIds[itemKey]=previousNoteId;if(previousUploadLog)uploadLogs.push(previousUploadLog);}
      else {
        delete state[itemKey];delete products[itemKey];delete noteIds[itemKey];
        const failedIndex=uploadLogs.findIndex(x=>x.slotKey===itemKey);if(failedIndex>=0)uploadLogs.splice(failedIndex,1);
        if(movedNote){const notes=getNotes();notes.splice(Math.min(previousNoteIndex,notes.length),0,movedNote);}
      }
      renderAffiliateSchedule();
      const detail=$('affiliate-product-detail-title');
      if(detail) detail.textContent='Perubahan belum tersimpan ke cloud. Periksa koneksi/login lalu coba lagi.';
      return false;
    }
    renderAffiliateSchedule();
    if(typeof renderNotes==='function') renderNotes();
    if(typeof renderAnalysisTab==='function') renderAnalysisTab();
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
  function affiliateGridNoteOrderSnapshots() {
    if(!progressData.__affiliateGridNoteOriginalIndexes || typeof progressData.__affiliateGridNoteOriginalIndexes!=='object') progressData.__affiliateGridNoteOriginalIndexes={};
    return progressData.__affiliateGridNoteOriginalIndexes;
  }
  function affiliateGridMoveAssignedNoteToTop(noteId) {
    const notes=getNotes(), id=String(noteId), index=notes.findIndex(note=>String(note.id)===id);
    if(index<0) return;
    const snapshots=affiliateGridNoteOrderSnapshots();
    if(!Object.prototype.hasOwnProperty.call(snapshots,id)) snapshots[id]=index;
    if(index>0) notes.unshift(notes.splice(index,1)[0]);
    progressData.__notesOrder=notes.map(note=>String(note.id));
  }
  function affiliateGridHasUpcomingAssignment(noteId, mapping) {
    const id=String(noteId), source=mapping||affiliateGridProductNoteMap();
    const today=new Date();today.setHours(12,0,0,0);
    const todayKey=affiliateGridDateKey(today);
    return Object.keys(source).some(key=>{
      const match=key.match(/^(\\d{4}-\\d{2}-\\d{2})_[A-E]$/);
      return !!match && match[1]>=todayKey && String(source[key])===id;
    });
  }
  function affiliateGridRestoreUnassignedNote(noteId) {
    const id=String(noteId), mapping=affiliateGridProductNoteMap();
    // Past-day mappings are retained as history, but must not prevent restoring
    // Catatan after the product is removed from all current/future schedules.
    if(affiliateGridHasUpcomingAssignment(id,mapping)) return;
    const snapshots=affiliateGridNoteOrderSnapshots();
    if(!Object.prototype.hasOwnProperty.call(snapshots,id)) return;
    const notes=getNotes(), current=notes.findIndex(note=>String(note.id)===id);
    if(current<0){delete snapshots[id];return;}
    const originalIndex=Math.max(0,Math.min(Number(snapshots[id])||0,notes.length-1));
    const note=notes.splice(current,1)[0];
    notes.splice(Math.min(originalIndex,notes.length),0,note);
    delete snapshots[id];
    progressData.__notesOrder=notes.map(item=>String(item.id));
  }
  function getSortedAffiliateProductNotes() {
    // Always read the live Catatan array; never use a cached list from when Jadwal was first opened.
    return getNotes().filter(note=>note && note.id!==undefined && note.id!==null)
      .slice().sort((a,b)=>String(a.name||'Catatan tanpa nama').trim().localeCompare(
        String(b.name||'Catatan tanpa nama').trim(),'id',{sensitivity:'base',numeric:true}
      ) || String(a.id).localeCompare(String(b.id)));
  }
  function refreshAffiliateProductAssignmentOptions(targetSelect) {
    const select=targetSelect || $('affiliate-product-assignment-select');
    if(!select || !select.isConnected) return;
    const selected=select.value;
    const notes=getSortedAffiliateProductNotes();
    // Do not touch the native select when its options are already current.
    // Replacing identical options can flash the popup and interrupt touch selection in Android WebView.
    const expected=[['','Pilih produk dari Catatan'],...notes.map(note=>[String(note.id),String(note.name||'Catatan tanpa nama')])];
    const unchanged=select.options.length===expected.length && expected.every((item,index)=>
      select.options[index].value===item[0] && select.options[index].textContent===item[1]
    );
    if(unchanged) return;
    const fragment=document.createDocumentFragment();
    expected.forEach(([value,label])=>{
      const opt=document.createElement('option');
      opt.value=value; opt.textContent=label; fragment.appendChild(opt);
    });
    select.replaceChildren(fragment);
    select.value=expected.some(item=>item[0]===selected)?selected:'';
  }
  function showAffiliateProductAssignment(dateKey, productCode) {
    const host=$('affiliate-product-detail-times');
    if(!host) return;
    const assignmentKey=dateKey+'_'+productCode, current=affiliateGridProductNoteMap()[assignmentKey]||'';
    const wrap=document.createElement('div'); wrap.className='w-full rounded-lg border border-emerald-500/25 bg-slate-900/70 p-2';
    const label=document.createElement('label'); label.className='mb-1 block text-xs font-semibold text-emerald-200'; label.textContent='Produk '+productCode+' ini produk apa?';
    const select=document.createElement('select'); select.id='affiliate-product-assignment-select'; select.className='w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white';
    const status=document.createElement('p'); status.className='mt-1 text-[10px] text-slate-400';
    status.textContent=current?'Terhubung dengan produk di Catatan.':'Pilih nama produk dari daftar Catatan.';

    select.addEventListener('change',async()=>{
      const next=select.value||'';
      const activeMapping=affiliateGridProductNoteMap();
      const previous=activeMapping[assignmentKey]||'';
      const previousOrder=getNotes().slice();
      const previousSnapshots={...affiliateGridNoteOrderSnapshots()};
      const previousMapping={...activeMapping};
      if(next) activeMapping[assignmentKey]=next; else delete activeMapping[assignmentKey];
      // A selected Jadwal product is promoted in Catatan immediately. If the assignment is
      // replaced or cancelled, restore the former note to the position it had beforehand.
      if(previous && previous!==next) affiliateGridRestoreUnassignedNote(previous);
      if(next && previous!==next) affiliateGridMoveAssignedNoteToTop(next);
      const saved=typeof saveData==='function'?await saveData():false;
      if(saved!==true){
        progressData.__affiliateGridProductNoteMap=previousMapping;
        progressData.__notes=previousOrder;
        progressData.__affiliateGridNoteOriginalIndexes=previousSnapshots;
        select.value=previous;
        status.textContent='Gagal menyimpan. Perubahan Catatan dikembalikan.';
        reorderRenderedNotes();
        refreshAffiliateProductAssignmentOptions(select);
        return;
      }
      let cloudSaved=true;
      if(typeof window.flushDailyTaskSync==='function' && navigator.onLine) {
        cloudSaved=await window.flushDailyTaskSync();
      }
      // Re-read the active map after sync: cloud-priority conflict handling may
      // have accepted another device's newer version while the request ran.
      const persistedSelection=affiliateGridProductNoteMap()[assignmentKey]||'';
      const latestNotes=getSortedAffiliateProductNotes();
      if(String(persistedSelection)!==String(next)) {
        status.textContent='Pilihan berubah karena data cloud lebih baru. Pilih kembali jika memang ingin menggantinya.';
      } else if(!cloudSaved && navigator.onLine) {
        status.textContent='Tersimpan di HP, tetapi sync cloud tertunda. Jangan hapus data aplikasi.';
      } else if(!navigator.onLine) {
        status.textContent='Tersimpan di HP · menunggu koneksi untuk sync cloud.';
      } else {
        status.textContent=next?'Tersimpan di cloud: '+(latestNotes.find(n=>String(n.id)===next)?.name||'Produk'):'Hubungan produk dihapus dan tersinkron.';
      }
      // Only reorder existing Catatan cards. Do not rebuild the whole list or Analysis
      // after a dropdown choice; the stock/analysis data did not change.
      reorderRenderedNotes();
    });
    wrap.append(label,select,status); host.prepend(wrap);
    refreshAffiliateProductAssignmentOptions(select);
    // Restore the saved choice for this exact date + product code whenever the panel is reopened.
    if(current && Array.from(select.options).some(option=>option.value===String(current))) {
      select.value=String(current);
      const savedNote=getSortedAffiliateProductNotes().find(note=>String(note.id)===String(current));
      status.textContent='Tersimpan: '+(savedNote?.name||'Produk');
    } else {
      select.value='';
    }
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


  // Deterministic five-role affiliate recommendation engine.
  function affiliateRecommendationData(advanceRotation=false) {
    const report=progressData?.__tiktokAffiliateReportV1;
    const notes=getNotes().filter(n=>n&&n.id&&String(n.name||'').trim());
    if(!notes.length) return {items:[],audit:['Belum ada Catatan produk.'],trap:null,blindSpot:'Belum ada data produk untuk dinilai.',referenceDate:todayKey()};
    const normalize=v=>String(v||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
    const stop=new Set(['dan','atau','untuk','dengan','yang','dari','di','ke','the','and','for','new','original','ori','produk','barang','murah','promo','diskon','viral','terlaris','official','resmi']);
    const tokens=v=>[...new Set(normalize(v).split(' ').filter(x=>x&&!stop.has(x)))];
    const fuzzyNote=name=>{
      const src=tokens(name); if(!src.length)return null;
      const ranked=notes.map(note=>{
        const dst=tokens(note.name), common=dst.filter(t=>src.includes(t));
        const coverage=dst.length?common.length/dst.length:0, precision=src.length?common.length/src.length:0;
        const distinctive=common.filter(t=>t.length>=4).length;
        const score=coverage*.78+precision*.12+Math.min(distinctive,2)/2*.10;
        const enough=dst.length>=2?coverage>=.8&&distinctive>=1:(common.length===1&&common[0].length>=6&&src.length===1);
        return {note,score,enough,coverage};
      }).sort((a,b)=>b.score-a.score);
      if(!ranked.length||!ranked[0].enough||ranked[0].score<.78)return null;
      if(ranked[1]&&(ranked[0].score-ranked[1].score<.12||(ranked[0].coverage===1&&ranked[1].coverage===1)))return null;
      return ranked[0].note;
    };
    const mapping=progressData?.__tiktokReportAiMatches?.mapping||{};
    const byId=new Map(notes.map(n=>[String(n.id),n]));
    const stats=new Map(notes.map(n=>[String(n.id),{
      note:n,allOrders:new Set(),paid:new Set(),cancelled:new Set(),returned:new Set(),pending:new Set(),
      units:0,gmv:0,commission:0,commissionKnown:false,rows:0,
      lastOrderDate:'',recent7:0,prior7:0,recent30:0,videoIds:new Map()
    }]));
    const audit=[];
    const unmatched=new Set(), ambiguous=new Set(), seenRows=new Set();
    const rows=Array.isArray(report?.rows)?report.rows:[];
    for(const row of rows){
      const product=String(row.product||'').trim();
      const mapped=byId.get(String(mapping[product]||''))||null;
      const exact=notes.find(n=>normalize(n.name)===normalize(product))||null;
      const fuzzy=(!mapped&&!exact)?fuzzyNote(product):null;
      const note=mapped||exact||fuzzy;
      if(!note){if(product)unmatched.add(product);continue;}
      const x=stats.get(String(note.id)); if(!x)continue;
      const order=String(row.orderId||'').trim();
      const content=String(row.contentId||'').trim();
      const sku=String(row.sku||'').trim();
      const productId=String(row.productId||'').trim();
      const rowKey=[order||'no-order',productId||normalize(product),sku,content].join('|');
      if(seenRows.has(rowKey))continue; seenRows.add(rowKey);
      x.rows++;
      const status=normalize(row.status);
      const isReturn=/return|returned|refund|refunded|dikembalikan|retur/.test(status);
      const isCancel=!isReturn&&/cancel|canceled|cancelled|batal/.test(status);
      const isPaid=!isReturn&&!isCancel&&/paid|settled|complete|completed|dibayar|selesai|berhasil|pesanan diterima/.test(status);
      const isPending=!isReturn&&!isCancel&&!isPaid&&/pending|process|processing|menunggu|belum bayar/.test(status);
      const key=order||rowKey;
      x.allOrders.add(key);
      if(isPaid)x.paid.add(key);
      else if(isCancel)x.cancelled.add(key);
      else if(isReturn)x.returned.add(key);
      else if(isPending)x.pending.add(key);
      x.units+=Math.max(0,Number(row.quantity)||0);
      const orderDate=String(row.orderDate||'').slice(0,10);
      if(/^\d{4}-\d{2}-\d{2}$/.test(orderDate)&&orderDate>x.lastOrderDate)x.lastOrderDate=orderDate;
      const today=new Date(todayKey()+'T12:00:00');
      const orderDay=/^\d{4}-\d{2}-\d{2}$/.test(orderDate)?new Date(orderDate+'T12:00:00'):null;
      const age=orderDay?Math.floor((today-orderDay)/86400000):9999;
      if(age>=0&&age<=6)x.recent7++;
      if(age>=7&&age<=13)x.prior7++;
      if(age>=0&&age<=29)x.recent30++;
      const gmv=Number(row.gmv); if(Number.isFinite(gmv))x.gmv+=gmv;
      const commission=Number(row.finalEarnings||row.actualCommission||row.estimatedCommission);
      if(Number.isFinite(commission)&&commission>0){x.commission+=commission;x.commissionKnown=true;}
      if(content){const v=x.videoIds.get(content)||{orders:new Set(),units:0};if(order)v.orders.add(order);v.units+=Math.max(0,Number(row.quantity)||0);x.videoIds.set(content,v);}
    }
    if(unmatched.size)audit.push(unmatched.size+' nama produk laporan belum cocok ke Catatan ('+[...unmatched].slice(0,4).join(', ')+(unmatched.size>4?', …':'')+').');
    const done=affiliateGridDoneData(), products=affiliateGridSlotProducts(), noteIds=affiliateGridSlotNoteIds(), assignments=affiliateGridProductNoteMap();
    const uploads=new Map(notes.map(n=>[String(n.id),[]]));
    for(const key of Object.keys(done||{})){
      if(done[key]!==true)continue;
      const m=key.match(/^(\d{4}-\d{2}-\d{2})_(\d{2}:\d{2})$/);if(!m)continue;
      const id=String(noteIds[key]||assignments[m[1]+'_'+(products[key]||'')]||'');
      if(id&&uploads.has(id))uploads.get(id).push({date:m[1],time:m[2]});
    }
    const refDate=todayKey(), ref=new Date(refDate+'T12:00:00');
    const daysSince=date=>{if(!date)return null;const d=new Date(date+'T12:00:00');return Number.isNaN(d.getTime())?null:Math.max(0,Math.floor((ref-d)/86400000));};
    const candidates=notes.map(note=>{
      const x=stats.get(String(note.id));
      const history=(uploads.get(String(note.id))||[]).sort((a,b)=>(a.date+' '+a.time).localeCompare(b.date+' '+b.time));
      const uploadCount=history.length,last=history[history.length-1]||null,age=last?daysSince(last.date):null;
      const totalOrders=x.allOrders.size,orders=x.paid.size,cancelled=x.cancelled.size,returned=x.returned.size,interest=totalOrders;
      const successPoints=Math.min(35,totalOrders*7);
      const interestPoints=Math.min(25,interest*4);
      const recencyPoints=age===null?6:age<=2?20:age<=7?16:age<=14?12:age<=30?8:4;
      const efficiencyPoints=x.commissionKnown?Math.min(20,10+Math.log10(Math.max(1,x.commission))*2):10;
      const raw=Math.min(100,successPoints+interestPoints+recencyPoints+efficiencyPoints);
      const multiplier=(uploadCount<=2&&totalOrders>=1)?.88:(uploadCount>=3&&uploadCount<=5||totalOrders>=2&&totalOrders<=4)?.95:1;
      const penalty=0;
      const finalScore=Math.max(0,Math.round(raw*multiplier*100)/100);
      const growth=x.recent7-x.prior7;
      const confidence=uploadCount>=6&&totalOrders>=3?'high':uploadCount>=3&&totalOrders>=1?'moderate':'low';
      return {id:String(note.id),note,totalOrders,orders,units:x.units,cancelled,returned,pending:x.pending.size,interest,
        uploadCount,lastUpload:last?last.date+' '+last.time:'',daysSinceLastUpload:age,
        rawScore:Math.round(raw*100)/100,multiplier,returnPenalty:penalty,finalScore,
        commission:x.commissionKnown?x.commission:null,gmv:x.gmv,commissionKnown:x.commissionKnown,
        recent7:x.recent7,prior7:x.prior7,recent30:x.recent30,growth,
        videoIds:[...x.videoIds.entries()].map(([id,v])=>({id,orders:v.orders.size,units:v.units})).sort((a,b)=>b.orders-a.orders),
        confidence,reason:'',role:'',overrideUsed:false,overrideReason:''};
    });
    const sort=(a,b)=>b.finalScore-a.finalScore||b.totalOrders-a.totalOrders||b.multiplier-a.multiplier||(b.daysSinceLastUpload??-1)-(a.daysSinceLastUpload??-1);
    const selected=[],used=new Set();
    const rotation=progressData?.__affiliateRecommendationRotation||{};
    const lastByRole=rotation.lastByRole||{};
    const todaySelection=rotation.daily?.date===todayKey()?(rotation.daily.ids||{}):{};
    const pick=(role,predicate,fallbackReason)=>{
      const pool=candidates.filter(x=>!used.has(x.id)&&predicate(x)).sort(sort);
      const fallback=candidates.filter(x=>!used.has(x.id)).sort((a,b)=>{
        if(role==='Revival')return (b.daysSinceLastUpload??-1)-(a.daysSinceLastUpload??-1)||sort(a,b);
        if(role==='Fresh Test')return a.uploadCount-b.uploadCount||sort(a,b);
        if(role==='Early Signal Retest')return (b.interest-a.interest)||sort(a,b);
        return sort(a,b);
      });
      const eligible=pool.length?pool:fallback;
      let item=null;
      // Keep today's chosen product stable on tab switches/re-renders.
      if(!advanceRotation&&todaySelection[role]){
        item=eligible.find(x=>x.id===String(todaySelection[role]))||null;
      }
      // On an explicit refresh, advance to the next eligible product after
      // yesterday's pick instead of pinning the same score leader every day.
      if(!item){
        const previous=String(lastByRole[role]||'');
        const previousIndex=eligible.findIndex(x=>x.id===previous);
        item=previousIndex>=0?eligible[(previousIndex+1)%eligible.length]:eligible[0]||null;
      }
      if(!item)return;
      item.role=role;item.overrideUsed=!pool.length;item.overrideReason=pool.length?'':fallbackReason;
      used.add(item.id);selected.push(item);
    };
    pick('Winner',x=>x.interest>=2&&x.uploadCount>=3,'Tidak ada produk yang memenuhi syarat Winner; dipilih kandidat dengan skor tertinggi.');
    pick('Rising',x=>x.growth>0||x.recent7>0,'Sinyal kenaikan 7 hari belum cukup; dipilih kandidat terkuat yang belum terpakai.');
    pick('Revival',x=>x.interest>=1&&x.daysSinceLastUpload!==null&&x.daysSinceLastUpload>=7,'Belum ada produk terbukti yang cukup lama tidak diunggah; dipilih produk dengan jeda upload terpanjang.');
    pick('Fresh Test',x=>x.uploadCount<=2&&x.interest===0,'Kandidat minim riwayat dipilih sebagai eksperimen; bukan klaim produk potensial.');
    pick('Early Signal Retest',x=>x.uploadCount<=2&&x.interest>=1,'Belum ada kandidat early-signal ideal; dipilih kandidat dengan minat checkout tertinggi.');
    if(selected.length<5)for(const item of candidates.filter(x=>!used.has(x.id)).sort(sort).slice(0,5-selected.length)){item.role='Cadangan';item.overrideUsed=true;item.overrideReason='Jumlah kandidat sesuai peran tidak cukup; dipilih berdasarkan skor keseluruhan.';selected.push(item);}
    selected.forEach(x=>{
      x.reason=x.role==='Winner'?'Riwayat pesanan berulang dengan riwayat upload memadai.':
        x.role==='Rising'?(x.growth>0?'Aktivitas pesanan 7 hari naik dibanding 7 hari sebelumnya.':'Ada pesanan pada periode terbaru.'):
        x.role==='Revival'?'Produk memiliki riwayat pesanan dan jeda upload relatif panjang.':
        x.role==='Fresh Test'?'Riwayat upload/penjualan masih minim; layak diuji terbatas.':
        x.role==='Early Signal Retest'?'Ada riwayat pesanan dengan sampel upload kecil.':
        'Kandidat cadangan berdasarkan skor.';
    });
    if(!rows.length)audit.push('Laporan penjualan belum diimpor atau kosong; skor penjualan tidak tersedia.');
    if(rows.length&&unmatched.size===rows.length)audit.push('Tidak ada baris laporan yang berhasil dicocokkan ke Catatan; jangan anggap skor nol sebagai produk gagal.');
    const duplicates=rows.length-seenRows.size;if(duplicates>0)audit.push(duplicates+' baris duplikat laporan diabaikan.');
    const noDate=rows.filter(r=>!r.orderDate).length;if(noDate)audit.push(noDate+' baris tidak memiliki tanggal pesanan; tidak dipakai untuk tren 7/30 hari.');
    if(!audit.length)audit.push('Pencocokan dan deduplikasi selesai; status pesanan dihitung terpisah.');
    const trap=candidates.filter(x=>x.cancelled+x.returned>0).sort((a,b)=>((b.cancelled+b.returned)/Math.max(1,b.interest))-((a.cancelled+a.returned)/Math.max(1,a.interest))||sort(a,b))[0]||null;
    const blindSpot=rows.some(r=>!r.contentId)?'Sebagian baris penjualan tidak memiliki Content ID. Hubungan penjualan dengan video tertentu belum terverifikasi; jadwal dan tanggal pesanan hanya memberi indikasi waktu.':'Content ID tersedia pada baris penjualan, tetapi tanggal unggah video tidak berasal dari Content ID; atribusi tetap perlu dicocokkan dengan riwayat unggah.';
    const finalItems=selected.slice(0,5);
    if(advanceRotation){
      const last=Object.assign({},lastByRole);
      const ids={};
      finalItems.forEach(item=>{last[item.role]=item.id;ids[item.role]=item.id;});
      progressData.__affiliateRecommendationRotation={lastByRole:last,daily:{date:refDate,ids}};
    }
    return {items:finalItems,candidates:candidates.map(x=>({...x,note:{id:String(x.note.id),name:String(x.note.name||'')}})),audit,trap,blindSpot,referenceDate:refDate,reportRows:rows.length,matchedRows:seenRows.size,unmatchedProducts:unmatched.size,duplicateRows:Math.max(0,rows.length-seenRows.size),productsChecked:candidates.length};
  }
  async function scheduleAffiliateRecommendation(noteId) {
    const note=getNotes().find(n=>String(n.id)===String(noteId));
    if(!note){say('Produk tidak ditemukan di Catatan.','text-rose-400');return;}
    if(!window.__affiliateCalendarUserSelected||!window.__affiliateCalendarSelected){
      say('Pilih hari terlebih dahulu di Jadwal Upload, lalu tekan Jadwalkan lagi.','text-amber-400');
      return;
    }
    configureAffiliateSchedule();
    const dateKey=String(window.__affiliateCalendarSelected);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)){
      say('Hari pilihan tidak valid. Pilih ulang tanggal di Jadwal Upload.','text-rose-400');return;
    }
    const parts=dateKey.split('-').map(Number);
    const date=new Date(parts[0],parts[1]-1,parts[2],12,0,0,0);
    const dayIndex=Math.max(0,Math.floor((date.getTime()-affiliateGridStartDate().getTime())/86400000));
    const times=affiliateGridTimesForDate(dateKey);
    const sequence=affiliateGridSequenceForDate(dateKey,dayIndex);
    const mapping=affiliateGridProductNoteMap(),done=affiliateGridDoneData(),savedProducts=affiliateGridSlotProducts();
    const noteIdText=String(noteId);
    const dayAssignments=Object.keys(mapping).filter(key=>key.startsWith(dateKey+'_')&&mapping[key]);
    const duplicate=dayAssignments.find(key=>String(mapping[key])===noteIdText);
    if(duplicate){
      say('Produk '+note.name+' sudah terjadwal pada hari ini. Tidak dibuat duplikat.','text-amber-400');return;
    }
    const occupiedCodes=new Set(dayAssignments.map(key=>key.slice(dateKey.length+1)));
    // Completed slots are immutable too, including historical/manual slots whose
    // Catatan mapping may not exist in the current assignment map.
    sequence.forEach((code,slot)=>{
      const time=times[slot];if(!time)return;
      const itemKey=dateKey+'_'+time;
      if(done[itemKey]===true)occupiedCodes.add(savedProducts[itemKey]||code);
    });
    // Walk the actual upload sequence from earliest to latest. The sequence
    // naturally wraps E -> A; only an entirely free product group can be assigned.
    let chosen=null;
    for(let slot=0;slot<Math.min(times.length,sequence.length);slot++){
      const code=sequence[slot];
      if(!['A','B','C','D','E'].includes(code)||occupiedCodes.has(code))continue;
      const hasOpenSlot=sequence.some((planned,index)=>{
        if(planned!==code||!times[index])return false;
        const itemKey=dateKey+'_'+times[index];
        return done[itemKey]!==true;
      });
      if(hasOpenSlot){chosen={code,slot,time:times[slot]};break;}
    }
    if(!chosen){
      say('Jadwal '+date.toLocaleDateString('id-ID')+' sudah penuh. Tidak ada slot kosong; jadwal yang ada tidak diubah.','text-amber-400');return;
    }
    const assignmentKey=dateKey+'_'+chosen.code;
    if(mapping[assignmentKey]){
      say('Slot produk '+chosen.code+' sudah terisi. Jadwal tidak ditimpa.','text-amber-400');return;
    }
    const previousNotes=getNotes().slice();
    const previousSnapshots={...affiliateGridNoteOrderSnapshots()};
    const previousNoteOrder=Array.isArray(progressData.__notesOrder)?progressData.__notesOrder.slice():previousNotes.map(item=>String(item.id));
    mapping[assignmentKey]=noteIdText;
    // Penempatan melalui tombol Jadwalkan harus menaikkan Catatan yang sama,
    // sama seperti pemilihan produk manual pada panel detail jadwal.
    affiliateGridMoveAssignedNoteToTop(noteIdText);
    const saved=typeof saveData==='function'?await saveData():false;
    if(saved!==true){
      if(String(mapping[assignmentKey])===noteIdText)delete mapping[assignmentKey];
      progressData.__notes=previousNotes;
      progressData.__notesOrder=previousNoteOrder;
      progressData.__affiliateGridNoteOriginalIndexes=previousSnapshots;
      say('Gagal menyimpan jadwal. Pilihan sebelumnya tetap dipertahankan. Coba lagi.','text-rose-400');
      renderNotes();
      return;
    }
    reorderRenderedNotes();
    window.__affiliateGridSelected={dateKey,productCode:chosen.code,itemKey:dateKey+'_'+chosen.time};
    renderAffiliateSchedule();
    showAffiliateProductTimes(dateKey,chosen.code);
    showAffiliateProductAssignment(dateKey,chosen.code);
    say('Produk '+note.name+' masuk ke '+chosen.code+' · '+date.toLocaleDateString('id-ID')+' · mulai '+chosen.time+'.','text-emerald-400');
  }
  function renderAffiliateRecommendations(section, precomputedResult, refreshSummary) {
    let panel=$('affiliate-ai-recommendations');
    if(!panel){panel=document.createElement('section');panel.id='affiliate-ai-recommendations';panel.className='mt-3 rounded-xl border border-slate-700 bg-slate-900/80 p-2';}
    const detail=$('affiliate-product-detail');
    const anchor=$('affiliate-grid-scroll')||detail||$('affiliate-grid-range');
    const host=section||anchor?.parentElement||document.getElementById('affiliate-grid-body')?.parentElement;
    if(!host)return;
    if(detail&&detail.parentElement===host)detail.after(panel);
    else if(anchor&&anchor.parentElement===host)anchor.after(panel);
    else host.appendChild(panel);
    const result=precomputedResult||affiliateRecommendationData(),items=result.items||[];
    panel.dataset.recommendationSignature=JSON.stringify(items.map(item=>({id:item.id,score:item.finalScore,orders:item.totalOrders,units:item.units,uploads:item.uploadCount,role:item.role,videoIds:item.videoIds})));
    panel.innerHTML='';
    const header=document.createElement('div');header.className='mb-1 flex flex-wrap items-center justify-between gap-2';
    const heading=document.createElement('strong');heading.className='text-xs text-white';heading.textContent='Rekomendasi Produksi';
    const controls=document.createElement('div');controls.className='flex max-w-full flex-wrap items-center justify-end gap-2';
    const tag=document.createElement('span');tag.className='text-[9px] text-slate-400';tag.textContent='Data '+result.referenceDate;
    const refresh=document.createElement('button');refresh.type='button';refresh.className='max-w-full whitespace-nowrap rounded-md border border-sky-500/40 bg-sky-950/60 px-2 py-1 text-[9px] font-semibold text-sky-200';refresh.textContent='↻ Refresh Analisa';
    refresh.title='Hitung ulang rekomendasi dari data Laporan dan Catatan terbaru';
    refresh.style.pointerEvents='auto';
    refresh.style.position='relative';
    refresh.style.zIndex='2';
    refresh.addEventListener('click',async(event)=>{
      event.preventDefault();
      event.stopPropagation();
      if(refresh.disabled)return;
      refresh.disabled=true;
      refresh.textContent='Menganalisa…';
      const progress=document.createElement('div');
      progress.className='mt-2 rounded-lg border border-sky-900/60 bg-slate-950/70 p-2';
      const progressLabel=document.createElement('div');
      progressLabel.className='text-[10px] font-semibold text-sky-200';
      const progressTrack=document.createElement('div');
      progressTrack.className='mt-1 h-1.5 overflow-hidden rounded-full bg-slate-800';
      const progressFill=document.createElement('div');
      progressFill.className='h-full rounded-full bg-sky-400 transition-all duration-150';
      progressTrack.appendChild(progressFill);
      const progressDetail=document.createElement('div');
      progressDetail.className='mt-1 text-[9px] text-slate-400';
      progress.append(progressLabel,progressTrack,progressDetail);
      panel.insertBefore(progress,panel.children[1]||null);
      const started=Date.now();
      const paint=(percent,label,detail)=>{
        progressLabel.textContent=label;
        progressFill.style.width=percent+'%';
        progressDetail.textContent=detail||'';
      };
      const nextPaint=()=>new Promise(resolve=>requestAnimationFrame(()=>resolve()));
      const previousSignature=panel.dataset.recommendationSignature||'';
      try{
        paint(8,'1/4 · Memeriksa sinkronisasi cloud','Mengambil laporan terbaru dan menjaga perubahan lokal yang belum tersinkron.');
        await nextPaint();
        if(typeof window.refreshDailyTaskCloudData!=='function') throw new Error('Fitur refresh cloud belum tersedia.');
        const cloudRefresh=await window.refreshDailyTaskCloudData();
        if(!cloudRefresh) throw new Error('Server tidak mengembalikan status refresh.');
        paint(35,'2/4 · Memeriksa data laporan','Laporan: '+Number(cloudRefresh.reportRows||0).toLocaleString('id-ID')+' baris · '+(cloudRefresh.updated?'Ada perubahan cloud':'Tidak ada perubahan cloud')+'.');
        await nextPaint();
        const result=affiliateRecommendationData(false);
        paint(58,'3/4 · Gemini menilai seluruh kandidat','Mengirim '+Number(result.candidates?.length||0)+' produk beserta performa dan riwayat rotasi ke Gemini.');
        await nextPaint();
        if(typeof supabaseClient==='undefined'||!supabaseClient?.functions)throw new Error('Koneksi Gemini belum tersedia.');
        const rotation=progressData?.__affiliateRecommendationRotation||{};
        const aiResponse=await supabaseClient.functions.invoke('analyze-tiktok-report',{body:{
          mode:'production_rotation',
          period:'Rekomendasi produksi harian',
          products:(result.candidates||[]).map(item=>({
            name:item.note?.name||'',noteId:item.id,uploadCount:item.uploadCount,lastUpload:item.lastUpload,
            recent7:item.recent7,prior7:item.prior7,totalOrders:item.totalOrders,paidOrders:item.orders,
            units:item.units,score:item.finalScore,gmv:item.gmv,commission:item.commission,
            cancelled:item.cancelled,returned:item.returned,pending:item.pending,videoCount:item.videoIds?.length||0,
            lifetimePaidOrders:item.orders,lifetimePaidUnits:item.units
          })),
          rotation:{lastByRole:rotation.lastByRole||{},recentByRole:rotation.recentByRole||{},daily:rotation.daily||{}}
        }});
        const aiData=aiResponse?.data;
        if(aiResponse?.error||!aiData?.ok||!Array.isArray(aiData.recommendations))throw new Error(aiData?.detail||aiData?.error||aiResponse?.error?.message||'Gemini gagal memilih rekomendasi produksi.');
        const byName=new Map((result.candidates||[]).map(item=>[String(item.note?.name||''),item]));
        const selected=aiData.recommendations.map(rec=>{
          const item=byName.get(String(rec.productName||''));if(!item)return null;
          item.role=rec.role;item.reason=rec.evidence;item.aiNextStep=rec.nextStep;item.aiConfidence=rec.confidence;
          item.overrideUsed=false;item.overrideReason='';
          return item;
        }).filter(Boolean);
        if(!selected.length)throw new Error('Hasil Gemini tidak cocok dengan nama produk di Catatan.');
        result.items=selected;
        const lastByRole={...(rotation.lastByRole||{})},recentByRole={...(rotation.recentByRole||{})},dailyIds={};
        selected.forEach(item=>{
          const role=item.role,id=String(item.id);lastByRole[role]=id;dailyIds[role]=id;
          const history=Array.isArray(recentByRole[role])?recentByRole[role].map(String):[];
          recentByRole[role]=[id,...history.filter(old=>old!==id)].slice(0,7);
        });
        progressData.__affiliateRecommendationRotation={lastByRole,recentByRole,daily:{date:todayKey(),ids:dailyIds},lastAiAt:new Date().toISOString()};
        if(typeof saveData==='function'){
          const rotationSaved=await saveData();
          if(rotationSaved!==true)throw new Error('Hasil rotasi AI belum tersimpan di cache lokal.');
        }
        const signature=JSON.stringify((result.items||[]).map(item=>({
          id:item.id,score:item.finalScore,orders:item.totalOrders,units:item.units,
          uploads:item.uploadCount,role:item.role,videoIds:item.videoIds
        })));
        const changed=!!previousSignature&&previousSignature!==signature;
        paint(90,'4/4 · Memvalidasi pilihan Gemini','Diperiksa '+Number(result.productsChecked||0)+' produk · '+Number(result.matchedRows||0).toLocaleString('id-ID')+' baris cocok · '+Number(result.unmatchedProducts||0)+' nama belum cocok.');
        await nextPaint();
        const freshHost=$('affiliate-grid-range')?.closest('section')||$('affiliate-grid-body')?.parentElement||section||host;
        renderAffiliateRecommendations(freshHost,result,{
          rows:Number(cloudRefresh.reportRows)||result.reportRows||0,
          importedAt:cloudRefresh.importedAt||'belum ada',
          cloudChanged:!!cloudRefresh.updated,
          count:result.items.length,
          productsChecked:result.productsChecked,
          matchedRows:result.matchedRows,
          unmatchedProducts:result.unmatchedProducts,
          duplicateRows:result.duplicateRows,
          resultChanged:changed,
          hadPreviousResult:!!previousSignature,
          elapsedMs:Date.now()-started,
          aiModel:aiData.model||'Gemini',
          aiRecommendations:true
        });
      }catch(error){
        refresh.disabled=false;
        refresh.textContent='↻ Coba Lagi';
        refresh.title='Refresh gagal: '+String(error?.message||error);
        progressLabel.textContent='Analisa gagal';
        progressLabel.className='text-[10px] font-semibold text-amber-300';
        progressFill.style.backgroundColor='#f59e0b';
        progressFill.style.width='100%';
        progressDetail.textContent=String(error?.message||error);
      }
    },true);
    controls.append(tag,refresh);header.append(heading,controls);panel.appendChild(header);
    if(refreshSummary){
      const summary=document.createElement('div');summary.className='mt-2 rounded-lg border border-emerald-900/60 bg-slate-950/60 p-2';
      const line=document.createElement('div');line.className='text-[10px] font-semibold text-emerald-300';
      line.textContent=refreshSummary.count+' rekomendasi siap · '+refreshSummary.productsChecked+' produk dinilai';
      const state=document.createElement('div');state.className='mt-1 text-[9px] font-semibold '+(refreshSummary.resultChanged?'text-emerald-300':'text-amber-300');
      state.textContent=(refreshSummary.cloudChanged?'Data cloud diperbarui. ':'Data cloud tidak berubah. ')+(!refreshSummary.hadPreviousResult?'Hasil hitung terbaru ditampilkan. ':refreshSummary.resultChanged?'Urutan/skor rekomendasi berubah. ':'Hasil hitung ulang sama karena data dan skor belum berubah. ');

      const meta=document.createElement('div');meta.className='mt-1 text-[9px] leading-relaxed text-slate-400';
      meta.textContent=refreshSummary.rows.toLocaleString('id-ID')+' baris laporan · '+refreshSummary.matchedRows.toLocaleString('id-ID')+' cocok · '+refreshSummary.unmatchedProducts+' nama belum cocok · '+refreshSummary.duplicateRows+' duplikat diabaikan';
      const imported=document.createElement('div');imported.className='text-[9px] text-slate-500';imported.textContent='Impor terakhir: '+refreshSummary.importedAt;
      const elapsed=document.createElement('div');elapsed.className='text-[9px] text-slate-500';elapsed.textContent='Waktu proses: '+(Number(refreshSummary.elapsedMs||0)/1000).toFixed(2)+' detik';
      const aiLabel=document.createElement('div');aiLabel.className='text-[9px] font-semibold text-violet-300';aiLabel.textContent=refreshSummary.aiRecommendations?'Dipilih oleh Gemini ('+String(refreshSummary.aiModel||'AI')+') berdasarkan data + rotasi 7 pilihan terakhir per kategori.':'';
      summary.append(line,state,meta,imported,elapsed);if(refreshSummary.aiRecommendations)summary.appendChild(aiLabel);panel.appendChild(summary);
    }
    if(!items.length){
      const empty=document.createElement('p');empty.className='text-[10px] text-slate-400';empty.textContent='Tambahkan produk di Catatan dan impor Laporan.';panel.appendChild(empty);return;
    }
    const roleLabels={Winner:'Pemenang',Rising:'Naik',Revival:'Bangkitkan','Fresh Test':'Tes baru','Early Signal Retest':'Tes ulang sinyal',Cadangan:'Cadangan'};
    items.forEach((item,index)=>{
      const row=document.createElement('div');row.className='flex items-center gap-2 border-t border-slate-800 py-1.5';
      const number=document.createElement('span');number.className='w-3 shrink-0 text-[10px] font-bold text-slate-500';number.textContent=String(index+1);
      const info=document.createElement('div');info.className='min-w-0 flex-1';
      const top=document.createElement('div');top.className='flex min-w-0 items-center gap-1.5';
      const name=document.createElement('span');name.className='truncate text-[11px] font-bold text-white';name.textContent=item.note.name;
      const role=document.createElement('span');role.className='shrink-0 rounded bg-emerald-900/50 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-300';role.textContent=roleLabels[item.role]||item.role;
      top.append(name,role);info.appendChild(top);
      const stats=document.createElement('div');stats.className='mt-0.5 text-[9px] text-slate-400';
      const parts=[item.totalOrders+' pesanan',item.units+' unit',item.uploadCount+' upload',item.orders+' selesai',item.pending+' diproses',item.cancelled+' batal',item.returned+' retur'];
      stats.textContent=parts.join(' · ');info.appendChild(stats);
      if(item.reason||item.aiNextStep){
        const aiDetail=document.createElement('div');aiDetail.className='mt-1 text-[9px] leading-relaxed text-slate-300';
        aiDetail.textContent=(item.reason||'')+(item.aiNextStep?' · Langkah: '+item.aiNextStep:'')+(Number.isFinite(Number(item.aiConfidence))?' · Keyakinan AI '+Number(item.aiConfidence)+'%':'');
        info.appendChild(aiDetail);
      }
      if(item.videoIds.length){
        const video=document.createElement('div');video.className='mt-0.5 flex flex-wrap gap-1';
        item.videoIds.forEach((v,vi)=>{const link=document.createElement('button');link.type='button';link.className='rounded border border-sky-800/60 bg-sky-500/10 px-1.5 py-0.5 text-[9px] text-sky-300';link.textContent='Video '+(vi+1)+' · '+v.orders+' pesanan';link.title='Lihat pesanan video ini di Laporan';link.title='Buka video ini langsung di TikTok';link.addEventListener('click',()=>{if(typeof window.openTikTokContentById==='function')window.openTikTokContentById(v.id);});video.appendChild(link);});
        info.appendChild(video);
      }
      const button=document.createElement('button');button.type='button';button.dataset.affiliateScheduleButton='true';button.className='shrink-0 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-[9px] font-bold text-white disabled:cursor-not-allowed disabled:opacity-40';button.textContent='Jadwalkan';
      button.disabled=!(window.__affiliateCalendarUserSelected&&window.__affiliateCalendarSelected);
      button.title=button.disabled?'Pilih hari di Jadwal Upload terlebih dahulu':'Jadwalkan ke hari yang dipilih';
      button.addEventListener('click',()=>scheduleAffiliateRecommendation(item.id));
      row.append(number,info,button);panel.appendChild(row);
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
    const range=$('affiliate-grid-range');
    const section=range?.closest('section')||range?.parentElement||$('affiliate-grid-scroll')?.parentElement;
    // Recommendation scoring scans imported report rows; defer it until after
    // the schedule grid is painted so entering Jadwal feels immediate.
    const recommendationTicket = (window.__affiliateRecommendationRenderTicket || 0) + 1;
    window.__affiliateRecommendationRenderTicket = recommendationTicket;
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
    const uploadCountByDate=new Map();
    Object.keys(done).forEach(key=>{
      if(done[key]!==true||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}_[0-9]{2}:[0-9]{2}$/.test(key))return;
      const dateKey=key.slice(0,10);
      uploadCountByDate.set(dateKey,(uploadCountByDate.get(dateKey)||0)+1);
    });
    const countForDate=key=>uploadCountByDate.get(key)||0;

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
      dateCell.dataset.affiliateDateKey=dateKey;
      dateCell.className='sticky left-0 z-10 border border-slate-800 px-1 py-1 text-left text-[9px] font-semibold leading-tight text-slate-200'; dateCell.style.width=dateColWidth+'px'; dateCell.style.minWidth=dateColWidth+'px'; dateCell.style.maxWidth=dateColWidth+'px';
      const isChosenDay=window.__affiliateCalendarUserSelected&&window.__affiliateCalendarSelected===dateKey;
      dateCell.style.background=isChosenDay?'#0f766e':(isToday?'#14532d':'#1f2937');
      if(isChosenDay){dateCell.style.outline='2px solid #6ee7b7';dateCell.style.outlineOffset='-2px';dateCell.setAttribute('aria-selected','true');}
      dateCell.innerHTML='<span class="block font-bold">'+date.toLocaleDateString('id-ID',{weekday:'short'})+(isToday?' · HARI INI':'')+'</span><span class="mt-0.5 block">'+affiliateGridDateLabel(date)+'</span>';
      dateCell.style.cursor='pointer';
      dateCell.title='Ketuk untuk melihat semua jam upload tanggal ini';
      dateCell.addEventListener('click',()=>{window.__affiliateCalendarSelected=dateKey;window.__affiliateCalendarUserSelected=true;body.querySelectorAll('th').forEach(cell=>{const chosen=cell===dateCell;const isToday=cell.parentElement&&cell.parentElement.dataset.affiliateToday==='true';cell.style.background=chosen?'#0f766e':(isToday?'#14532d':'#1f2937');cell.style.outline=chosen?'2px solid #6ee7b7':'';cell.style.outlineOffset=chosen?'-2px':'';if(chosen)cell.setAttribute('aria-selected','true');else cell.removeAttribute('aria-selected');});document.querySelectorAll('[data-affiliate-schedule-button]').forEach(button=>{button.disabled=false;button.title='Jadwalkan ke hari yang dipilih';});showAffiliateDayTimes(dateKey);});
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
        cell.dataset.affiliateItemKey=itemKey;
        cell.style.background=isDone?'#1d4ed8':(isSelected?'#0f766e':'#10251d');
        if(isSelected){cell.style.outline='2px solid #6ee7b7';cell.style.outlineOffset='-2px';}
        cell.style.color=isDone?'#fff':'#b7d7c5';
        cell.setAttribute('aria-pressed',isDone?'true':'false');
        cell.title=dateKey+' · '+time+' · Produk '+code+(isDone?' · sudah upload':' · tandai sudah upload');
        cell.addEventListener('click',()=>{
          // Clear selection styling from every visible slot before selecting this one.
          // This avoids stale highlights if a previous cell reference is no longer found.
          const doneNow=affiliateGridDoneData();
          body.querySelectorAll('[data-affiliate-item-key]').forEach(slotCell=>{
            const key=slotCell.dataset.affiliateItemKey;
            const slotDone=doneNow[key]===true;
            slotCell.style.background=slotDone?'#1d4ed8':'#10251d';
            slotCell.style.outline='';
            slotCell.style.outlineOffset='';
          });
          window.__affiliateGridSelected={dateKey,productCode:code,itemKey};
          cell.style.background=isDone?'#1d4ed8':'#0f766e';
          cell.style.outline='2px solid #6ee7b7';cell.style.outlineOffset='-2px';
          showAffiliateProductTimes(dateKey,code);
          showAffiliateProductAssignment(dateKey,code);
        });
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
      const calendarCountsByDate=new Map();
      calendarUploadedKeys.forEach(key=>{const dateKey=key.slice(0,10);calendarCountsByDate.set(dateKey,(calendarCountsByDate.get(dateKey)||0)+1);});
      const calendarCountForDate=key=>calendarCountsByDate.get(key)||0;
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
        b.addEventListener('click',()=>{window.__affiliateCalendarSelected=key;window.__affiliateCalendarUserSelected=true;renderCalendar();body.querySelectorAll('[data-affiliate-date-key]').forEach(cell=>{const chosen=cell.dataset.affiliateDateKey===key;const isToday=cell.parentElement&&cell.parentElement.dataset.affiliateToday==='true';cell.style.background=chosen?'#0f766e':(isToday?'#14532d':'#1f2937');cell.style.outline=chosen?'2px solid #6ee7b7':'';cell.style.outlineOffset=chosen?'-2px':'';if(chosen)cell.setAttribute('aria-selected','true');else cell.removeAttribute('aria-selected');});document.querySelectorAll('[data-affiliate-schedule-button]').forEach(button=>{button.disabled=false;button.title='Jadwalkan ke hari yang dipilih';});});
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
    const renderRecommendationsWhenIdle = () => {
      if (recommendationTicket !== window.__affiliateRecommendationRenderTicket) return;
      const scheduleTab = $('tab-stats');
      if (scheduleTab && scheduleTab.classList.contains('hidden')) return;
      renderAffiliateRecommendations(section);
    };
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(renderRecommendationsWhenIdle, { timeout: 700 });
    else setTimeout(renderRecommendationsWhenIdle, 80);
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
      progressData.__notesOrder = progressData.__notes.map(note => String(note && note.id));
      if (typeof saveData === 'function') await saveData();
    }
    renderNotes();
  }
  let notesDomStamp = null;
  function notesRenderStamp(notes, uploadCountByNote) {
    return JSON.stringify([notes,Array.from(uploadCountByNote.entries())]);
  }
  function reorderRenderedNotes() {
    const host=$('notes-list');
    if(!host) return;
    const notes=getNotes();
    const cards=new Map(Array.from(host.querySelectorAll('[data-note-id]')).map(card=>[String(card.dataset.noteId),card]));
    if(notes.length && notes.every(note=>cards.has(String(note.id)))) {
      const fragment=document.createDocumentFragment();
      notes.forEach(note=>fragment.appendChild(cards.get(String(note.id))));
      host.appendChild(fragment);
      const counts=buildAffiliateUploadCountByNote();
      notesDomStamp=notesRenderStamp(notes,counts);
    }
  }
  function renderNotes() {
    const host = $('notes-list');
    if (!host) return;
    const notes = getNotes();
    // Satu kali scan untuk seluruh produk; jangan memindai ulang riwayat per kartu.
    const uploadCountByNote = buildAffiliateUploadCountByNote();
    const nextStamp=notesRenderStamp(notes,uploadCountByNote);
    if(notesDomStamp===nextStamp && host.childElementCount) {
      refreshAffiliateProductAssignmentOptions();
      return;
    }
    host.innerHTML = '';
    if (!notes.length) {
      const empty = document.createElement('div');
      empty.className = 'rounded-2xl border border-dashed border-slate-700 bg-slate-900/50 p-6 text-center';
      empty.innerHTML = '<div class="text-2xl mb-2">📝</div><p class="text-sm font-semibold text-slate-200">Belum ada catatan</p><p class="mt-1 text-xs text-slate-500">Simpan teks dan kumpulan link favoritmu di sini.</p>';
      host.appendChild(empty);
      return;
    }
    const fragment=document.createDocumentFragment();
    notes.forEach((note, index) => {
      const card = document.createElement('section');
      card.className = 'rounded-xl border border-slate-800 bg-slate-900/80 px-2 py-1 flex items-center gap-1.5 shadow-sm';
      card.dataset.noteId = String(note.id);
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
      const uploadCount = uploadCountByNote.get(String(note.id)) || 0;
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
      copyAll.title = 'Salin link dan satu variasi caption + hashtag Shopee secara terpisah';
      copyAll.disabled = !linkText.trim() && !captionText.length;
      copyAll.classList.toggle('opacity-40', copyAll.disabled);
      copyAll.addEventListener('click', () => copyNote(note.id, 'shopee'));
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
      fragment.appendChild(card);
    });
    host.appendChild(fragment);
    notesDomStamp=nextStamp;
    refreshAffiliateProductAssignmentOptions();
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
    const descriptionInput = $('note-editor-description');
    if (descriptionInput) descriptionInput.value = note ? (note.description || '') : '';
    generatedNoteAiResult = null;
    generatedPerformanceCaptions = null;
    const performancePreview = $('note-performance-preview');
    if (performancePreview) performancePreview.classList.add('hidden');
    const performanceStatus = $('note-performance-status');
    if (performanceStatus) performanceStatus.textContent = '';
    const aiPreview = $('note-ai-preview');
    if (aiPreview) aiPreview.classList.add('hidden');
    const aiStatus = $('note-ai-status');
    if (aiStatus) aiStatus.textContent = '';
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
    updateShopeeCaptionCounters();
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
  function updateShopeeCaptionCounters() {
    [1,2,3].forEach(i=>{const input=$('note-editor-content'+(i===1?'':'-'+i));const count=$('note-editor-count-'+i);if(input&&count)count.textContent=String(input.value.length)+'/150';});
  }
  function bindNotePlatformWarnings() {
    ['note-editor-content', 'note-editor-content-2', 'note-editor-content-3', 'note-editor-tiktok-1', 'note-editor-tiktok-2', 'note-editor-tiktok-3'].forEach(id => {
      const input = $(id);
      if (input && !input.dataset.platformWarningBound) {
        input.dataset.platformWarningBound = '1';
        input.addEventListener('input', updateNotePlatformWarnings);
        if (id.startsWith('note-editor-content') && !input.dataset.counterBound) { input.dataset.counterBound='1'; input.addEventListener('input', updateShopeeCaptionCounters); }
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

  let generatedNoteAiResult = null;
  let generatedPerformanceCaptions = null;
  function limitTikTokHashtags(value) {
    const textValue=String(value||'');
    const matches=textValue.match(/#[\p{L}\p{N}_]+/gu)||[];
    const keep=[];
    for(const tag of matches){
      if(!keep.some(existing=>existing.toLowerCase()===tag.toLowerCase())) keep.push(tag);
      if(keep.length===5) break;
    }
    let result=textValue.replace(/#[\p{L}\p{N}_]+/gu,' ').replace(/\s+/g,' ').trim();
    return (result+(keep.length?' '+keep.join(' '):'')).trim();
  }
  function appendNoteAiPreviewLines(containerId, values) {
    const host = $(containerId);
    if (!host) return;
    host.replaceChildren();
    (Array.isArray(values) ? values : []).forEach((value, index) => {
      const item = document.createElement('div');
      item.className = 'rounded-lg border border-slate-700 bg-slate-900/80 p-2 text-xs leading-relaxed text-slate-200';
      item.textContent = (index + 1) + '. ' + String(value || '');
      host.appendChild(item);
    });
  }
  function renderNoteAiPreview(data) {
    const preview = $('note-ai-preview');
    if (!preview) return;
    preview.innerHTML = '<div class="mb-2 text-xs font-bold text-white">Pratinjau hasil Gemini</div><div class="mb-2 text-[11px] font-semibold text-orange-200">Shopee · maksimal 150 karakter</div><div id="note-ai-shopee-preview" class="mb-3 flex flex-col gap-1.5"></div><div class="mb-2 text-[11px] font-semibold text-sky-200">TikTok</div><div id="note-ai-tiktok-preview" class="mb-3 flex flex-col gap-1.5"></div><div class="mb-1 text-[11px] font-semibold text-slate-200">Analisis kata kunci & SEO produk</div><p id="note-ai-research-summary" class="mb-2 text-[11px] leading-relaxed text-slate-400"></p><div class="mb-1 text-[11px] font-semibold text-slate-200">Kata kunci</div><p id="note-ai-keywords" class="mb-2 text-[11px] leading-relaxed text-slate-400"></p><div id="note-ai-sources" class="mb-3 flex flex-col gap-1 text-[10px]"></div><button type="button" onclick="applyGeneratedNoteCaptions()" class="w-full rounded-lg bg-emerald-600 px-3 py-2.5 text-xs font-bold text-white">Gunakan hasil AI</button>';
    appendNoteAiPreviewLines('note-ai-shopee-preview', data.shopee);
    appendNoteAiPreviewLines('note-ai-tiktok-preview', data.tiktok);
    const summary = $('note-ai-research-summary');
    if (summary) summary.textContent = data.researchSummary || 'Ringkasan analisis SEO tidak tersedia.';
    const keywords = $('note-ai-keywords');
    if (keywords) {
      const shopee = data.keywords && Array.isArray(data.keywords.shopee) ? data.keywords.shopee.join(', ') : '';
      const tiktok = data.keywords && Array.isArray(data.keywords.tiktok) ? data.keywords.tiktok.join(', ') : '';
      keywords.textContent = 'Shopee: ' + (shopee || '—') + ' | TikTok: ' + (tiktok || '—');
    }
    const sources = $('note-ai-sources');
    if (sources) {
      sources.replaceChildren();
      (Array.isArray(data.sources) ? data.sources : []).forEach(source => {
        if (!source || !/^https?:\/\//i.test(String(source.url || ''))) return;
        const link = document.createElement('a');
        link.href = source.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.className = 'text-sky-300 underline break-all';
        link.textContent = source.title || source.url;
        sources.appendChild(link);
      });
    }
    preview.classList.remove('hidden');
  }
  async function generateNoteCaptions() {
    const nameInput = $('note-editor-name');
    const descriptionInput = $('note-editor-description');
    const button = $('note-ai-generate');
    const status = $('note-ai-status');
    const productName = String(nameInput && nameInput.value || '').trim();
    const description = String(descriptionInput && descriptionInput.value || '').trim();
    if (!productName) { if (status) status.textContent = 'Isi nama catatan terlebih dahulu. Nama catatan digunakan sebagai judul produk Shopee.'; return; }
    if (description.length < 12) { if (status) status.textContent = 'Isi deskripsi produk minimal 12 karakter agar Gemini bisa menganalisis produk.'; return; }
    if (typeof supabaseClient === 'undefined' || !supabaseClient || !supabaseClient.functions) {
      if (status) status.textContent = 'Koneksi Gemini belum tersedia. Periksa koneksi akun terlebih dahulu.';
      return;
    }
    if (button) { button.disabled = true; button.textContent = 'Sedang membuat caption…'; }
    if (status) status.textContent = 'Gemini sedang menganalisis produk, kebutuhan pembeli, dan kata kunci SEO untuk Shopee serta TikTok.';
    if ($('note-ai-preview')) $('note-ai-preview').classList.add('hidden');
    generatedNoteAiResult = null;
    try {
      const response = await supabaseClient.functions.invoke('generate-product-captions', {
        body: { productName, description }
      });
      const data = response && response.data;
      if ((response && response.error) || !data || !data.ok || !data.data) {
        const detail = data ? [data.error, data.detail].filter(Boolean).join(' — ') : (response && response.error && response.error.message) || 'Gemini tidak mengembalikan hasil.';
        throw new Error(detail);
      }
      const result = data.data;
      if (!Array.isArray(result.shopee) || result.shopee.length !== 3 || !Array.isArray(result.tiktok) || result.tiktok.length !== 3) {
        throw new Error('Hasil Gemini belum lengkap. Silakan coba lagi.');
      }
      generatedNoteAiResult = { ...result, requestName: productName, requestDescription: description };
      renderNoteAiPreview(result);
      if (status) status.textContent = 'Analisis produk dan SEO selesai. Periksa alasan pemilihan keyword serta hasil caption, lalu pilih Gunakan hasil AI jika sudah sesuai.';
    } catch (error) {
      console.error('Generator caption Gemini gagal:', error);
      if (status) status.textContent = 'Gagal membuat caption: ' + String(error && error.message || 'Kesalahan tidak diketahui');
    } finally {
      if (button) { button.disabled = false; button.textContent = 'Analisis & Buat Caption dengan Gemini'; }
    }
  }
  function applyGeneratedNoteCaptions() {
    if (!generatedNoteAiResult) return;
    const currentName = String($('note-editor-name') && $('note-editor-name').value || '').trim();
    const currentDescription = String($('note-editor-description') && $('note-editor-description').value || '').trim();
    if (currentName !== generatedNoteAiResult.requestName || currentDescription !== generatedNoteAiResult.requestDescription) {
      const status = $('note-ai-status');
      if (status) status.textContent = 'Nama atau deskripsi produk sudah berubah. Buat ulang caption agar sesuai dengan produk.';
      return;
    }
    [1, 2, 3].forEach((i) => {
      const shopee = $('note-editor-content' + (i === 1 ? '' : '-' + i));
      const tiktok = $('note-editor-tiktok-' + i);
      if (shopee) shopee.value = String(generatedNoteAiResult.shopee[i - 1] || '').slice(0, 150);
      if (tiktok) tiktok.value = limitTikTokHashtags(generatedNoteAiResult.tiktok[i - 1] || '');
    });
    updateNotePlatformWarnings();
    updateShopeeCaptionCounters();
    const status = $('note-ai-status');
    if (status) status.textContent = 'Hasil AI sudah dimasukkan ke kolom Shopee dan TikTok. Periksa atau edit sebelum menekan Simpan.';
    const preview = $('note-ai-preview');
    if (preview) preview.classList.add('hidden');
  }

  async function runNoteCaptionPerformanceAI() {
    const status=$('note-performance-status'), preview=$('note-performance-preview'), button=$('note-performance-analyze');
    const note=getNotes().find(n=>String(n.id)===String(editingNoteId));
    if(!note){if(status)status.textContent='Simpan catatan ini terlebih dahulu agar log caption bisa dikaitkan.';return;}
    // Gunakan hanya caption yang benar-benar pernah disalin dan tercatat pada riwayat upload.
    // Isi editor Catatan saat ini sengaja TIDAK dibaca sebagai sampel analisis.
    const history=affiliateUploadCaptionLog()
      .filter(x=>String(x.noteId)===String(note.id)&&String(x.caption||'').trim()&&x.captureStatus==='caption_captured')
      .slice(-90);
    const seen=new Set();
    const logs=history.filter(x=>{
      const key=String(x.platform)+'|'+String(x.caption);
      if(seen.has(key))return false;
      seen.add(key);
      return true;
    });
    if(!logs.length){
      if(status)status.textContent='Belum ada riwayat salin caption yang terhubung dengan upload produk ini. Isi Catatan saat ini tidak digunakan untuk analisis.';
      return;
    }
    const performance=typeof window.getTikTokReportPerformanceForNote==='function'?window.getTikTokReportPerformanceForNote(note.id):null;
    // Caption performance must be grounded in real paid/complete product sales.
    // Missing report data is not treated as zero and must never trigger an AI request.
    const paidOrders=Number(performance?.paidTotals?.orders)||0;
    const paidUnits=Number(performance?.paidTotals?.units)||0;
    const paidRows=Number(performance?.paidTotals?.rows)||0;
    const paidVideos=Array.isArray(performance?.paidVideos)?performance.paidVideos:[];
    // A completed order is sufficient evidence of a sale even if the export omits quantity.
    if(!performance || (paidOrders<=0 && paidUnits<=0) || paidRows<=0){
      generatedPerformanceCaptions=null;
      if(preview){preview.replaceChildren();preview.classList.add('hidden');}
      if(status)status.textContent=!performance
        ? 'Data laporan belum terbaca. Periksa impor laporan TikTok.'
        : (Number(performance?.totals?.rows)>0
          ? 'Data produk ditemukan ('+Number(performance.totals.rows)+' baris), tetapi belum ada baris berstatus dibayar/selesai. Periksa status pesanan pada Laporan.'
          : 'Belum ditemukan baris laporan yang cocok dengan nama produk Catatan ini. Periksa pencocokan nama produk di tab Laporan.');
      return;
    }
    if(typeof supabaseClient==='undefined'||!supabaseClient?.functions){if(status)status.textContent='Layanan AI belum terhubung.';return;}
    if(button){button.disabled=true;button.textContent='Menganalisis…';} if(status)status.textContent='Gemini mengaudit keyword dan hashtag setiap caption tersimpan, lalu menyusun rekomendasi SEO baru.';
    if(preview)preview.classList.add('hidden'); generatedPerformanceCaptions=null;
    try{
      const response=await supabaseClient.functions.invoke('analyze-tiktok-report',{body:{period:performance?.period||'Audit Catatan',productName:note.name,totals:performance?.totals||{},statuses:performance?.statuses||{},products:performance?.products||[],captionSamples:logs.map(x=>({dateKey:x.dateKey,time:x.time,platform:x.platform,caption:x.caption,variationIndex:x.variationIndex}))}});
      const data=response?.data; if(response?.error||!data?.ok||!data?.analysis)throw new Error(data?.detail||data?.error||response?.error?.message||'Analisa caption gagal.');
      const rec=Array.isArray(data.analysis.captionRecommendations)?data.analysis.captionRecommendations:[];
      const shopee=rec.filter(x=>x.platform==='shopee').slice(0,3);
      // Batasi sebelum hasil ditampilkan maupun disimpan: preview sebelumnya memakai
      // respons mentah Gemini, sehingga masih dapat memperlihatkan >5 hashtag.
      const tiktok=rec.filter(x=>x.platform==='tiktok').slice(0,3)
        .map(item=>({...item,caption:limitTikTokHashtags(item.caption)}));
      if(shopee.length!==3||tiktok.length!==3)throw new Error('AI belum menghasilkan 3 variasi untuk setiap platform. Coba analisa ulang.');
      generatedPerformanceCaptions={shopee,tiktok};
      if(preview){
        preview.replaceChildren();
        const add=(tag,cls,txt,parent=preview)=>{const el=document.createElement(tag);el.className=cls;el.textContent=txt;parent.appendChild(el);return el;};
        const paid=performance?.paidTotals||{orders:0,units:0,rows:0,withoutVideoId:0};
        const videos=Array.isArray(performance?.paidVideos)?performance.paidVideos:[];
        const sales=add('section','mb-3 rounded-lg border border-emerald-800/60 bg-emerald-950/25 p-2');
        add('p','mb-1 text-[11px] font-bold text-emerald-200',Number(paid.orders)>0?'Produk menghasilkan pesanan':'Belum ada pesanan berstatus dibayar/selesai',sales);
        add('p','text-[10px] text-slate-200',String(note.name)+' · '+(Number(paid.orders)||0)+' pesanan · '+(Number(paid.units)||0)+' produk terjual',sales);
        if(videos.length){
          add('p','mt-2 mb-1 text-[10px] font-semibold text-slate-300','Video yang menghasilkan pesanan ('+videos.length+')',sales);
          videos.forEach((video,i)=>{
            const line=document.createElement('div');line.className='flex items-center justify-between gap-2 border-t border-slate-700/60 py-1.5';sales.appendChild(line);
            const label=document.createElement('span');label.className='min-w-0 truncate text-[10px] text-slate-200';label.textContent='Video '+(i+1)+' · '+video.orders+' pesanan · '+video.units+' produk';line.appendChild(label);
            if(video.url){const link=document.createElement('a');link.href=video.url;link.target='_blank';link.rel='noopener noreferrer';link.className='shrink-0 text-[10px] font-semibold text-sky-300 underline';link.textContent='Buka video';line.appendChild(link);}
            else add('span','shrink-0 text-[9px] text-slate-500','ID '+String(video.contentId||''),line);
          });
        }else if(Number(paid.orders)>0){
          add('p','mt-1 text-[9px] text-slate-400','Laporan mencatat pesanan, tetapi tidak menyediakan ID video untuk ditautkan.',sales);
        }else{
          add('p','mt-1 text-[9px] text-slate-400','Video penjualan belum dapat ditampilkan karena belum ada pesanan berstatus dibayar/selesai pada produk ini.',sales);
        }
        [['Shopee',shopee],['TikTok',tiktok]].forEach(([label,list])=>{
          add('p','mt-3 mb-1 text-[11px] font-bold text-slate-100','Rekomendasi caption '+label);
          const grid=add('div','grid grid-cols-1 gap-1.5');
          list.forEach((item,i)=>{
            const card=add('div','rounded-md border border-slate-700 bg-slate-900/80 p-2',String(i+1)+'. '+String(item.caption||''),grid);
          });
        });
        const apply=add('button','mt-3 w-full rounded-lg bg-emerald-700 px-2 py-2.5 text-[11px] font-bold text-white','Masukkan 6 rekomendasi ke kolom');apply.type='button';apply.addEventListener('click',applyPerformanceCaptionRecommendations);
        preview.classList.remove('hidden');
      }
      if(status)status.textContent='Analisa penjualan dan 6 rekomendasi caption selesai.';
    }catch(error){console.warn('Analisa performa caption gagal:',error);if(status)status.textContent='Gagal menganalisis: '+String(error?.message||error).slice(0,180);}
    finally{if(button){button.disabled=false;button.textContent='Analisa caption dari laporan';}}
  }
  function showPerformanceCaptionToast(message){
    let toast=document.getElementById('note-performance-toast');
    if(!toast){toast=document.createElement('div');toast.id='note-performance-toast';toast.setAttribute('role','status');toast.setAttribute('aria-live','polite');document.body.appendChild(toast);}
    toast.className='fixed bottom-20 left-1/2 z-[9999] w-max max-w-[90vw] -translate-x-1/2 rounded-xl border border-emerald-500/50 bg-slate-900 px-4 py-2.5 text-center text-[11px] font-semibold text-emerald-200 shadow-xl';
    toast.textContent=message;
    clearTimeout(window.__notePerformanceToastTimer);
    window.__notePerformanceToastTimer=setTimeout(()=>toast.remove(),2600);
  }
  function applyPerformanceCaptionRecommendations(){
    if(!generatedPerformanceCaptions)return;
    let inserted=0;
    generatedPerformanceCaptions.shopee.forEach((item,i)=>{const input=$('note-editor-content'+(i===0?'':'-'+(i+1)));if(input){input.value=String(item.caption||'').slice(0,150);inserted++;}});
    generatedPerformanceCaptions.tiktok.forEach((item,i)=>{const input=$('note-editor-tiktok-'+(i+1));if(input){input.value=limitTikTokHashtags(item.caption||'');inserted++;}});
    updateNotePlatformWarnings();if(typeof updateShopeeCaptionCounters==='function')updateShopeeCaptionCounters();
    const status=$('note-performance-status');if(status)status.textContent=inserted+' rekomendasi dimasukkan ke kolom. Periksa lalu tekan Simpan.';
    showPerformanceCaptionToast(inserted+' rekomendasi berhasil dimasukkan. Jangan lupa tekan Simpan.');
  }
  window.runNoteCaptionPerformanceAI=runNoteCaptionPerformanceAI;
  window.generateNoteCaptions = generateNoteCaptions;
  window.applyGeneratedNoteCaptions = applyGeneratedNoteCaptions;

  async function saveNoteEditor() {
    const nameInput = $('note-editor-name');
    const contentInput = $('note-editor-content');
    const linkInput = $('note-editor-link');
    const error = $('note-editor-error');
    const name = nameInput ? nameInput.value.trim() : '';
    const content = contentInput ? contentInput.value : '';
    const descriptionInput = $('note-editor-description');
    const description = descriptionInput ? String(descriptionInput.value || '').trim().slice(0, 1800) : '';
    const captionVariations = [content, ...[2, 3].map(i => $('note-editor-content-' + i)?.value || '')].map(v => String(v).trim().slice(0, 150));
    const tiktokCaptionVariations = [1, 2, 3].map(i => { const input=$('note-editor-tiktok-'+i); const limited=limitTikTokHashtags(input?.value||''); if(input) input.value=limited; return limited; });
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
      if (note) { note.name = name; note.description = description; note.captionVariations = captionVariations; note.caption = captionVariations[0]; note.content = captionVariations[0]; note.tiktokCaptionVariations = tiktokCaptionVariations; note.link = link; delete note.hashtags; }
    } else {
      notes.push({ id: Date.now(), name, description, link, captionVariations, tiktokCaptionVariations, caption: captionVariations[0], content: captionVariations[0] });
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
    const legacyText = String(note.caption !== undefined ? (note.caption || '') : (note.content || '')).trim();
    const legacyUrls = legacyText.match(/https?:\/\/[^\s]+/g) || [];
    const link = String(note.link || (legacyUrls.length ? legacyUrls.join('\n') : '')).trim();
    const entries = platform === 'shopee'
      ? [{label:'link',text:link},{label:'caption + hashtag',text:selectedCaption}].filter(item => item.text)
      : [{label:'caption + hashtag',text:selectedCaption}].filter(item => item.text);
    if (!entries.length) {
      showNotesFeedback(platform === 'tiktok'
        ? 'Caption TikTok untuk "' + note.name + '" masih kosong.'
        : 'Link dan caption Shopee untuk "' + note.name + '" masih kosong.');
      return;
    }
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
        if (i < entries.length - 1) await new Promise(resolve => setTimeout(resolve, 450));
      }
      if(selectedCaption) {
        const copiedAt=new Date(), dateKey=copiedAt.getFullYear()+'-'+String(copiedAt.getMonth()+1).padStart(2,'0')+'-'+String(copiedAt.getDate()).padStart(2,'0');
        const sourceValues=availableCaptions;
        const variationIndex=sourceValues.indexOf(selectedCaption);
        const log=affiliateCaptionCopyLog();
        const copiedAtIso=copiedAt.toISOString();
        log.push({noteId:String(note.id),productName:String(note.name||''),platform,caption:selectedCaption,variationIndex,dateKey,copiedAt:copiedAtIso});
        if(log.length>3000) log.splice(0,log.length-3000);
        // Uploads are normally marked in Jadwal before the caption is copied.
        // Attach this exact random variant to the newest pending slot for the same product and day.
        const pendingUpload=affiliateUploadCaptionLog()
          .filter(x=>String(x.noteId)===String(note.id)&&x.dateKey===dateKey&&x.captureStatus!=='caption_captured')
          .sort((a,b)=>String(b.uploadedAt||'').localeCompare(String(a.uploadedAt||'')))[0];
        if(pendingUpload){
          pendingUpload.platform=platform;
          pendingUpload.caption=selectedCaption;
          pendingUpload.variationIndex=variationIndex;
          pendingUpload.copiedAt=copiedAtIso;
          pendingUpload.captureStatus='caption_captured';
        }
      }
      // Reorder immediately after both clipboard writes succeed; never wait for cloud sync or a full list rerender.
      let orderChanged = false;
      if (platform === 'shopee') {
        const notesNow = getNotes();
        const currentIndex = notesNow.findIndex(n => String(n.id) === String(id));
        if (currentIndex >= 0 && currentIndex < notesNow.length - 1) {
          const [copiedNote] = notesNow.splice(currentIndex, 1);
          notesNow.push(copiedNote);
          if (typeof progressData !== 'undefined' && progressData) progressData.__notesOrder = notesNow.map(item => String(item.id));
          orderChanged = true;
          const host = $('notes-list');
          const card = host && Array.from(host.children).find(el => el.dataset && el.dataset.noteId === String(id));
          if (host && card) host.appendChild(card);
          else renderNotes();
        }
      }
      // Persist locally before confirming the copy. Cloud sync remains queued
      // in the background by saveData(); never hold the clipboard flow for it.
      let persistenceNotice = '';
      if ((selectedCaption || orderChanged) && typeof saveData === 'function') {
        const locallySaved = await saveData();
        if (!locallySaved) persistenceNotice = ' Urutan belum berhasil disimpan.';
      }
      showNotesFeedback((platform === 'shopee' ? 'Link + caption Shopee ' + note.name : note.name) + persistenceNotice, true);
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
    if (typeof progressData !== 'undefined' && progressData) progressData.__notesOrder = notes.map(item => String(item.id));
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

  function runInitStep(label, callback) {
    try {
      return callback();
    } catch (error) {
      console.error('[DailyTaskInit] ' + label + ' gagal; inisialisasi lain tetap dilanjutkan.', error);
      return null;
    }
  }

  function init() {
    if (initialized) return;
    initialized = true;
    // Initialize each independent view defensively: one optional tab must not stop
    // the rest of the app from becoming usable.
    runInitStep('form tugas', () => {
      addTaskFields('new');
      addTaskFields('edit');
      enhanceSaveFunctions();
    });
    runInitStep('tab analisa', renderAnalysisTab);
    // Jadwal is rendered lazily on first visit, not during app startup.

    const scheduleDate = $('affiliate-schedule-date');
    if (scheduleDate) {
      scheduleDate.addEventListener('change', () => {
        runInitStep('refresh jadwal', renderAffiliateSchedule);
      });
    }

    runInitStep('dashboard', renderDashboard);
    runInitStep('daftar tugas', decorateTaskList);

    // Refresh task decorations after task DOM changes without allowing a single
    // malformed task row to throw repeatedly from the observer callback.
    const list = $('todo-list');
    if (list && 'MutationObserver' in window) {
      new MutationObserver(() => runInitStep('dekorasi daftar tugas', decorateTaskList))
        .observe(list, { childList: true, subtree: true });
    }

    // Older reminder/AI bootstrap hooks were removed from this bundle. Do not
    // call missing globals during startup; optional features must be feature-detected.
    if (typeof window.checkReminders === 'function') {
      runInitStep('pengingat', window.checkReminders);
      setInterval(() => runInitStep('pengingat berkala', window.checkReminders), 15000);
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) runInitStep('pengingat saat aplikasi aktif', window.checkReminders);
      });
      window.addEventListener('focus', () => runInitStep('pengingat saat fokus', window.checkReminders));
    }

    // Keep dashboard XP derived from progress, so cloud restores don't duplicate reward points.
    setInterval(() => runInitStep('refresh dashboard', renderDashboard), 30000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  window.addEventListener('load', () => { init(); renderDashboard(); decorateTaskList(); });

  // Recompute recommendations once each day at 00:15 Asia/Jakarta.
  // If the app is closed/offline at that time, retry on the next open/online minute.
  function checkDailyAffiliateRecommendationRefresh() {
    if (!currentUser || !supabaseClient || !navigator.onLine) return;
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).formatToParts(new Date()).reduce((o, p) => (o[p.type] = p.value, o), {});
    const day = parts.year + '-' + parts.month + '-' + parts.day;
    if (Number(parts.hour) * 60 + Number(parts.minute) < 15) return;
    const key = 'dailyTaskAffiliateRecommendationRefresh:' + String(currentUser.id) + ':' + day;
    try { if (localStorage.getItem(key) === '1') return; } catch (_) {}
    if (window.__dailyAffiliateRefreshRunning) return;
    window.__dailyAffiliateRefreshRunning = true;
    Promise.resolve(window.refreshDailyTaskCloudData && window.refreshDailyTaskCloudData())
      .then(() => {
        try { localStorage.setItem(key, '1'); } catch (_) {}
        const tab = document.getElementById('tab-stats');
        if (tab && !tab.classList.contains('hidden')) {
          const panel = document.getElementById('affiliate-ai-recommendations');
          const host = panel?.parentElement;
          if (host) renderAffiliateRecommendations(host);
        }
      })
      .catch(err => console.warn('Refresh rekomendasi harian tertunda:', err))
      .finally(() => { window.__dailyAffiliateRefreshRunning = false; });
  }
  setInterval(checkDailyAffiliateRecommendationRefresh, 60000);
  window.addEventListener('online', checkDailyAffiliateRecommendationRefresh);
  checkDailyAffiliateRecommendationRefresh();

})();
