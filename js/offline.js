/* Daily Task local-first persistence.
 * Keep the existing Supabase schema and all existing app features intact.
 * Every mutation is committed to IndexedDB before background cloud sync begins.
 */
(() => {
  'use strict';

  const DB_NAME = 'daily-task-offline';
  const DB_VERSION = 1;
  const STORE_NAME = 'user_snapshots';
  let dbPromise = null;
  let syncPromise = null;
  let syncTimer = null;
  let syncRequested = false;
  let loadGeneration = 0;
  let activeBaseCloudUpdatedAt = null;
  let activeBaseCloudReportUpdatedAt = null;
  let activeBaseCloudData = null;
  let activeReportDirty = false;
  let activeUserId = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) {
        reject(new Error('Penyimpanan lokal tidak didukung browser ini.'));
        return;
      }
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: 'user_id' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Gagal membuka penyimpanan lokal.'));
    });
    return dbPromise;
  }

  async function readSnapshot(userId) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(String(userId));
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function writeSnapshot(snapshot) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(snapshot);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error || new Error('Gagal menyimpan data lokal.'));
      tx.onabort = () => reject(tx.error || new Error('Penyimpanan lokal dibatalkan.'));
    });
  }

  function setStatus(message) {
    const el = document.getElementById('sync-status');
    if (!el) return;
    const label = String(message || '').replace(/^●\\s*/, '').trim() || 'Status belum diketahui';
    const lower = label.toLowerCase();
    let state = 'local';
    if (/gagal|error|failed/.test(lower)) state = 'error';
    else if (/menyinkronkan|memeriksa cloud|menyiapkan data|memulihkan cloud|proses sync/.test(lower)) state = 'syncing';
    else if (/cloud synced|tersinkron|berhasil.*sync/.test(lower)) state = 'synced';
    else if (/belum login/.test(lower)) state = 'idle';
    el.dataset.state = state;
    el.title = label;
    el.setAttribute('aria-label', 'Status sinkronisasi: ' + label);
  }

  const TIKTOK_REPORT_KEY = '__tiktokAffiliateReportV1';
  function reportFromSnapshot(snapshot) {
    return snapshot?.tiktok_report || snapshot?.progress_data?.[TIKTOK_REPORT_KEY] || null;
  }
  function cleanProgressData(value) {
    const clean = value && typeof value === 'object' ? { ...value } : {};
    delete clean[TIKTOK_REPORT_KEY];
    return clean;
  }
  // Lightweight version check for ordinary saves: do not download the
  // potentially large TikTok report unless a real cloud conflict is detected.
  async function fetchCloudMetaRow() {
    const { data, error } = await supabaseClient.from('user_data')
      .select('user_id,user_name,updated_at')
      .eq('user_id', currentUser.id).maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const { data: reportMeta, error: reportError } = await supabaseClient
      .from('tiktok_affiliate_reports').select('updated_at')
      .eq('user_id', currentUser.id).maybeSingle();
    if (reportError) throw reportError;
    data.tiktok_report_updated_at = reportMeta?.updated_at || null;
    return data;
  }

  async function fetchCloudRow() {
    const { data, error } = await supabaseClient.from('user_data').select('*')
      .eq('user_id', currentUser.id).maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const legacyReport = data.progress_data && data.progress_data[TIKTOK_REPORT_KEY] || null;
    const { data: reportRow, error: reportError } = await supabaseClient.from('tiktok_affiliate_reports')
      .select('report,updated_at').eq('user_id', currentUser.id).maybeSingle();
    if (reportError) throw reportError;
    let report = reportRow?.report || legacyReport;
    // One-time, backward-compatible migration from the old progress_data JSON.
    if (!reportRow && legacyReport) {
      const { error: migrateError } = await supabaseClient.from('tiktok_affiliate_reports')
        .upsert({ user_id: currentUser.id, report: legacyReport, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
      if (migrateError) throw migrateError;
    }
    data.progress_data = cleanProgressData(data.progress_data);
    data.tiktok_report = report;
    data.tiktok_report_updated_at = reportRow?.updated_at || null;
    return data;
  }
  async function syncCloudReport(snapshot) {
    const report = reportFromSnapshot(snapshot);
    if (report) {
      const reportStamp = new Date().toISOString();
      const { error } = await supabaseClient.from('tiktok_affiliate_reports').upsert({
        user_id: currentUser.id, report, updated_at: reportStamp
      }, { onConflict: 'user_id' });
      if (error) throw error;
      return reportStamp;
    } else {
      const { error } = await supabaseClient.from('tiktok_affiliate_reports').delete().eq('user_id', currentUser.id);
      if (error) throw error;
      return null;
    }
  }

  function applySnapshot(snapshot) {
    const nextTasks = Array.isArray(snapshot.tasks) ? snapshot.tasks : [];
    const nextProgress = cleanProgressData(snapshot.progress_data);
    const nextReport = reportFromSnapshot(snapshot);
    // Preserve object/array identities when the cloud payload is equivalent.
    // This keeps mounted views and report caches stable across no-op sync checks.
    if (!sameValue(tasks, nextTasks)) tasks = nextTasks;
    const progressChanged = !sameValue(cleanProgressData(progressData), nextProgress);
    const currentReport = progressData && progressData[TIKTOK_REPORT_KEY] || null;
    const reportChanged = !sameValue(currentReport, nextReport);
    if (progressChanged) {
      progressData = { ...nextProgress };
      if (nextReport) progressData[TIKTOK_REPORT_KEY] = reportChanged ? nextReport : currentReport;
    } else if (reportChanged) {
      if (nextReport) progressData[TIKTOK_REPORT_KEY] = nextReport;
      else delete progressData[TIKTOK_REPORT_KEY];
    }
    userName = snapshot.user_name || (currentUser && currentUser.email ? currentUser.email.split('@')[0] : 'Pengguna');
    activeBaseCloudUpdatedAt = snapshot.base_cloud_updated_at || null;
    activeBaseCloudReportUpdatedAt = snapshot.base_cloud_report_updated_at || null;
    activeBaseCloudData = snapshot.base_cloud_data && typeof snapshot.base_cloud_data === 'object' ? snapshot.base_cloud_data : null;
    activeReportDirty = !!snapshot.report_dirty;
    activeUserId = String(snapshot.user_id);
    // Compare data fingerprints and invalidate only tabs whose inputs really changed.
    // A cloud sync with an identical snapshot must not force visible lists to rebuild.
    if (window.DailyTaskPerformance) window.DailyTaskPerformance.refreshDirty();
  }

  function renderCurrentTab(callback) {
    if (typeof callback === 'function') {
      try { callback(); } catch (err) { console.error('Gagal menyelesaikan inisialisasi:', err); }
      return;
    }
    let tab = 'tasks';
    try {
      const saved = localStorage.getItem('dailyTaskActiveTab');
      if (['tasks', 'notes', 'analysis', 'reports', 'stats', 'settings'].includes(saved)) tab = saved;
    } catch (_) {}
    if (tab === 'settings') return;
    const renderers = {
      tasks: () => window.renderTodoList && window.renderTodoList(),
      notes: () => window.renderNotes && window.renderNotes(),
      analysis: () => window.renderAnalysisTab && window.renderAnalysisTab(),
      reports: () => window.renderTikTokReport && window.renderTikTokReport(),
      stats: () => window.renderAffiliateSchedule && window.renderAffiliateSchedule()
    };
    try {
      if (window.DailyTaskPerformance && !window.DailyTaskPerformance.shouldRender(tab)) return;
      if (renderers[tab]) renderers[tab]();
    } catch (err) { console.error('Gagal memperbarui tab aktif:', err); }
  }

  window.markTikTokReportDirty = function markTikTokReportDirty() { activeReportDirty = true; };

  function makeSnapshot(dirty) {
    return {
      user_id: String(currentUser.id),
      user_name: userName || (currentUser.email ? currentUser.email.split('@')[0] : 'Pengguna'),
      tasks,
      progress_data: cleanProgressData(progressData),
      tiktok_report: progressData && progressData[TIKTOK_REPORT_KEY] ? progressData[TIKTOK_REPORT_KEY] : null,
      local_updated_at: new Date().toISOString(),
      base_cloud_updated_at: activeBaseCloudUpdatedAt,
      base_cloud_report_updated_at: activeBaseCloudReportUpdatedAt,
      base_cloud_data: activeBaseCloudData,
      report_dirty: !!activeReportDirty,
      dirty: !!dirty
    };
  }

  function scheduleSync(delay = 600) {
    if (!navigator.onLine || !currentUser || !supabaseClient) return;
    syncRequested = true;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      syncRequested = false;
      syncLocalSnapshot().catch(err => console.error('Daily Task sync tertunda:', err));
    }, delay);
  }

    function cloudPayloadFromRow(data) {
    return {
      user_name: data.user_name || '',
      tasks: Array.isArray(data.tasks) ? data.tasks : [],
      progress_data: cleanProgressData(data.progress_data),
      tiktok_report: data.tiktok_report || data.progress_data?.[TIKTOK_REPORT_KEY] || null
    };
  }

  function sameValue(a, b) {
    return JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
  }

  // Three-way merge: compare each top-level data domain against the last
  // confirmed cloud base. Only a field changed on one side is copied from that
  // side; simultaneous edits use the newer mutation timestamp as tie-breaker.
  function mergeLocalWithCloud(local, remote) {
    const base = local && local.base_cloud_data;
    const cloud = cloudPayloadFromRow(remote);
    if (!base || typeof base !== 'object') {
      const localTime = Date.parse(local?.local_updated_at || '') || 0;
      const cloudTime = Date.parse(remote?.updated_at || '') || 0;
      if (localTime > cloudTime) {
        return { ...local, base_cloud_updated_at: remote.updated_at || null,
          base_cloud_report_updated_at: remote.tiktok_report_updated_at || null,
          base_cloud_data: cloud, dirty: true, report_dirty: !!local.report_dirty };
      }
      return { user_id: String(currentUser.id), ...cloud,
        local_updated_at: new Date().toISOString(), base_cloud_updated_at: remote.updated_at || null,
        base_cloud_report_updated_at: remote.tiktok_report_updated_at || null,
        base_cloud_data: cloud, report_dirty: false, dirty: false };
    }

    const localTime = Date.parse(local.local_updated_at || '') || 0;
    const cloudTime = Date.parse(remote.updated_at || '') || 0;
    const preferLocalOnBoth = localTime >= cloudTime;
    const merged = { ...cloud };
    const localTasksChanged = !sameValue(local.tasks, base.tasks);
    const cloudTasksChanged = !sameValue(cloud.tasks, base.tasks);
    if (localTasksChanged && (!cloudTasksChanged || preferLocalOnBoth)) merged.tasks = local.tasks;

    const localProgress = cleanProgressData(local.progress_data);
    const baseProgress = cleanProgressData(base.progress_data);
    const cloudProgress = cleanProgressData(cloud.progress_data);
    const mergedProgress = { ...cloudProgress };
    const keys = new Set([...Object.keys(baseProgress), ...Object.keys(localProgress), ...Object.keys(cloudProgress)]);
    for (const key of keys) {
      const localHas = Object.prototype.hasOwnProperty.call(localProgress, key);
      const baseHas = Object.prototype.hasOwnProperty.call(baseProgress, key);
      const cloudHas = Object.prototype.hasOwnProperty.call(cloudProgress, key);
      const localChanged = localHas !== baseHas || !sameValue(localProgress[key], baseProgress[key]);
      const cloudChanged = cloudHas !== baseHas || !sameValue(cloudProgress[key], baseProgress[key]);
      if (localChanged && (!cloudChanged || preferLocalOnBoth)) {
        if (localHas) mergedProgress[key] = localProgress[key];
        else delete mergedProgress[key];
      }
    }
    merged.progress_data = mergedProgress;

    const localReport = reportFromSnapshot(local);
    const baseReport = base.tiktok_report || null;
    const cloudReport = cloud.tiktok_report;
    const localReportChanged = !sameValue(localReport, baseReport);
    const cloudReportChanged = !sameValue(cloudReport, baseReport);
    if (localReportChanged && (!cloudReportChanged || preferLocalOnBoth)) merged.tiktok_report = localReport;

    const dirty = !sameValue(merged.tasks, cloud.tasks) ||
      !sameValue(merged.progress_data, cloud.progress_data) ||
      !sameValue(merged.tiktok_report, cloud.tiktok_report);
    return {
      user_id: String(currentUser.id), ...merged,
      local_updated_at: new Date().toISOString(),
      base_cloud_updated_at: remote.updated_at || null,
      base_cloud_report_updated_at: remote.tiktok_report_updated_at || null,
      base_cloud_data: cloud,
      report_dirty: !sameValue(merged.tiktok_report, cloud.tiktok_report),
      dirty
    };
  }

  async function preserveConflictSnapshot(local, userId) {
    if (!local) return;
    const recovery = {
      ...local,
      user_id: String(userId) + ':conflict',
      source_user_id: String(userId),
      conflict_saved_at: new Date().toISOString(),
      dirty: false
    };
    try { await writeSnapshot(recovery); }
    catch (err) { console.warn('Cadangan konflik lokal gagal dibuat:', err); }
  }

  async function acceptCloudRow(data, preserveLocalNotesOrder = false) {
    const cloud = cloudPayloadFromRow(data);
    let snapshot;
    if (preserveLocalNotesOrder) {
      const local = await readSnapshot(String(currentUser.id));
      snapshot = local ? mergeLocalWithCloud(local, data) : null;
    }
    if (!snapshot) {
      snapshot = {
        user_id: String(currentUser.id), ...cloud,
        local_updated_at: new Date().toISOString(),
        base_cloud_updated_at: data.updated_at || null,
        base_cloud_report_updated_at: data.tiktok_report_updated_at || null,
        base_cloud_data: cloud,
        report_dirty: false,
        dirty: false
      };
    }
    await writeSnapshot(snapshot);
    applySnapshot(snapshot);
    if (snapshot.dirty) scheduleSync(0);
    // A cloud replacement invalidates every data-driven tab, not only the tab
    // that initiated the refresh. Each tab redraws lazily on its next visit.
    if (window.DailyTaskPerformance) window.DailyTaskPerformance.refreshDirty();
    setStatus(snapshot.dirty ? '● Perubahan digabung · Menunggu Sync' : '● Cloud Synced');
    return snapshot;
  }

  async function syncLocalSnapshot() {
    if (syncPromise) {
      // A save arrived while another upload was running. Queue one more pass
      // after the active request finishes instead of losing the new dirty state.
      syncRequested = true;
      return syncPromise;
    }
    if (!currentUser || !supabaseClient || !navigator.onLine) return false;

    syncPromise = (async () => {
      const userId = String(currentUser.id);
      const local = await readSnapshot(userId);
      if (!local || !local.dirty) return true;
      setStatus('● Menyinkronkan ke cloud');

      const remoteMeta = await fetchCloudMetaRow();
      const remoteStamp = remoteMeta && remoteMeta.updated_at ? remoteMeta.updated_at : null;
      const baseStamp = local.base_cloud_updated_at || null;
      const remoteReportStamp = remoteMeta?.tiktok_report_updated_at || null;
      const baseReportStamp = local.base_cloud_report_updated_at || null;

      // Reconcile concurrent edits per data domain. The cloud is a replica,
      // not an unconditional authority over newer offline mutations.
      const reportVersionConflict = remoteReportStamp !== baseReportStamp;
      if (remoteMeta && (!baseStamp || remoteStamp !== baseStamp || reportVersionConflict)) {
        await preserveConflictSnapshot(local, userId);
        await acceptCloudRow(await fetchCloudRow(), true);
        setStatus('● Perubahan digabung · Menunggu Sync');
        return false;
      }

      // Re-read immediately before upload so a newer local edit is never skipped.
      const latest = await readSnapshot(userId);
      if (!latest || !latest.dirty) return true;
      // Normalize older local snapshots, then upload the large report separately.
      latest.tiktok_report = reportFromSnapshot(latest);
      latest.progress_data = cleanProgressData(latest.progress_data);
      if (!remoteMeta && latest.tiktok_report) latest.report_dirty = true;
      await writeSnapshot(latest);
      const cloudStamp = new Date().toISOString();
      const { error } = await supabaseClient.from('user_data').upsert({
        user_id: currentUser.id,
        user_name: latest.user_name,
        tasks: latest.tasks,
        progress_data: latest.progress_data,
        updated_at: cloudStamp
      }, { onConflict: 'user_id' });
      if (error) throw error;
      // Persist the successful main-row baseline before uploading the separate report.
      // If the report request fails, the next retry will not misclassify our own main-row write as a cloud conflict.
      const mainRowSnapshot = await readSnapshot(userId);
      if (mainRowSnapshot) {
        // The uploaded payload becomes the new three-way merge base, even if
        // a newer local edit arrived while the request was in flight.
        mainRowSnapshot.base_cloud_updated_at = cloudStamp;
        mainRowSnapshot.base_cloud_data = {
          user_name: latest.user_name, tasks: latest.tasks,
          progress_data: cleanProgressData(latest.progress_data),
          tiktok_report: reportFromSnapshot(latest)
        };
        await writeSnapshot(mainRowSnapshot);
      }
      activeBaseCloudUpdatedAt = cloudStamp;
      const reportStamp = latest.report_dirty
        ? await syncCloudReport(latest)
        : (latest.base_cloud_report_updated_at || null);

      const after = await readSnapshot(userId);
      if (after) {
        after.base_cloud_updated_at = cloudStamp;
        after.base_cloud_report_updated_at = reportStamp;
        after.base_cloud_data = {
          user_name: latest.user_name, tasks: latest.tasks,
          progress_data: cleanProgressData(latest.progress_data),
          tiktok_report: reportFromSnapshot(latest)
        };
        const unchangedSinceUpload = after.local_updated_at === latest.local_updated_at;
        if (unchangedSinceUpload) after.report_dirty = false;
        after.dirty = !unchangedSinceUpload;
        await writeSnapshot(after);
      }
      activeBaseCloudUpdatedAt = cloudStamp;
      activeBaseCloudReportUpdatedAt = reportStamp;
      activeBaseCloudData = {
        user_name: latest.user_name, tasks: latest.tasks,
        progress_data: cleanProgressData(latest.progress_data),
        tiktok_report: reportFromSnapshot(latest)
      };
      if (!after || after.local_updated_at === latest.local_updated_at) activeReportDirty = false;
      setStatus(after && after.dirty ? '● Menunggu Sync' : '● Cloud Synced');
      if (after && after.dirty) scheduleSync(250);
      return true;
    })().catch(err => {
      console.error('Daily Task gagal sinkron:', err);
      setStatus('● Tersimpan di HP · Sync tertunda');
      return false;
    }).finally(() => {
      syncPromise = null;
      // A mutation can land after the upload's final dirty check. Drain the
      // queued request once the in-flight promise has been released.
      if (syncRequested && navigator.onLine && currentUser && supabaseClient) scheduleSync(250);
    });

    return syncPromise;
  }

  // Explicit, safe cloud refresh for recommendation analysis.
  window.refreshDailyTaskCloudData = async function refreshDailyTaskCloudData() {
    if (!currentUser || !supabaseClient) throw new Error('Akun belum terhubung.');
    if (!navigator.onLine) throw new Error('Sedang offline. Data cache tetap digunakan.');
    const userId = String(currentUser.id);
    const local = await readSnapshot(userId);
    if (local && local.dirty) {
      const synced = await syncLocalSnapshot();
      const latest = await readSnapshot(userId);
      if (!synced && latest && latest.dirty) throw new Error('Perubahan lokal belum berhasil disinkronkan.');
    }
    if (!currentUser || String(currentUser.id) !== userId) throw new Error('Akun berubah saat refresh.');
    const remote = await fetchCloudRow();
    if (!remote) throw new Error('Data cloud akun tidak ditemukan. Cache tidak dihapus.');
    const latestLocal = await readSnapshot(userId);
    if (latestLocal?.dirty) throw new Error('Ada perubahan lokal yang belum tersinkron.');
    const remoteStamp = remote.updated_at || null;
    const baseStamp = latestLocal?.base_cloud_updated_at || activeBaseCloudUpdatedAt || null;
    // Compare the actual payload as well as updated_at. Some older rows or
    // server-side updates may not advance the timestamp reliably.
    const remotePayload = JSON.stringify({
      tasks: Array.isArray(remote.tasks) ? remote.tasks : [],
      progress_data: cleanProgressData(remote.progress_data),
      tiktok_report: remote.tiktok_report || null
    });
    const localPayload = JSON.stringify({
      tasks: Array.isArray(latestLocal?.tasks) ? latestLocal.tasks : [],
      progress_data: cleanProgressData(latestLocal?.progress_data),
      tiktok_report: reportFromSnapshot(latestLocal)
    });
    const payloadChanged = !latestLocal || remotePayload !== localPayload;
    const remoteReportStamp = remote.tiktok_report_updated_at || null;
    const baseReportStamp = latestLocal?.base_cloud_report_updated_at || null;
    const updated = !latestLocal || remoteStamp !== baseStamp || remoteReportStamp !== baseReportStamp || payloadChanged;
    // Manual refresh follows the same merge rules; it never blindly replaces
    // a newer local snapshot with a fetched cloud snapshot.
    await acceptCloudRow(remote, !!latestLocal);
    return { updated, updatedAt: remoteStamp, payloadChanged, reportRows: Array.isArray(remote.tiktok_report?.rows) ? remote.tiktok_report.rows.length : 0, importedAt: remote.tiktok_report?.importedAt || null };
  };

  // Force a cloud sync for critical user selections that must survive app restart.
  // Local-first data remains safe if offline; callers can show a pending-sync status.
  window.flushDailyTaskSync = async function flushDailyTaskSync() {
    if (!currentUser || !supabaseClient || !navigator.onLine) return false;
    const userId = String(currentUser.id);
    clearTimeout(syncTimer);
    syncRequested = false;

    // An already-running sync may have taken its upload snapshot just before
    // a critical Jadwal assignment was saved. Wait for it, then drain any
    // newer dirty snapshot instead of treating the older sync as confirmation.
    for (let attempt = 0; attempt < 3; attempt++) {
      if (!currentUser || String(currentUser.id) !== userId || !navigator.onLine) return false;
      const before = await readSnapshot(userId);
      if (!before || !before.dirty) return true;

      const synced = await syncLocalSnapshot();
      const after = await readSnapshot(userId);
      if (!synced && after && after.dirty) return false;
      if (!after || !after.dirty) return true;

      // The active upload finished but a newer local mutation remains queued.
      clearTimeout(syncTimer);
      syncRequested = false;
    }
    return false;
  };

  // Local-first save: IndexedDB commit is the success boundary. Cloud upload is
  // deliberately detached so the UI never waits for a large report to upload.
  window.saveData = async function saveDataLocalFirst() {
    if (!currentUser || !supabaseClient) return false;
    try {
      const snapshot = makeSnapshot(true);
      await writeSnapshot(snapshot);
      setStatus(navigator.onLine ? '● Tersimpan di HP · Menunggu Sync' : '● Offline · Tersimpan di HP');
      scheduleSync();
      return true;
    } catch (err) {
      console.error('Gagal menyimpan data lokal Daily Task:', err);
      setStatus('● Gagal menyimpan ke HP');
      return false;
    }
  };

  // Read local data and render immediately. Cloud reconciliation runs in the
  // background; switching tabs and returning from another app never refetches.
  window.loadDataFromSupabase = async function loadDataLocalFirst(callback) {
    if (!currentUser || !supabaseClient) {
      tasks = [];
      progressData = {};
      setStatus('● Belum Login');
      renderCurrentTab(callback);
      return;
    }

    const generation = ++loadGeneration;
    const userId = String(currentUser.id);
    activeUserId = userId;
    let local = null;
    try { local = await readSnapshot(userId); }
    catch (err) { console.warn('Cache lokal belum tersedia:', err); }

    if (generation !== loadGeneration || !currentUser || String(currentUser.id) !== userId) return;
    if (local) {
      applySnapshot(local);
      setStatus(navigator.onLine ? (local.dirty ? '● Tersimpan di HP · Menunggu Sync' : '● Cache siap · Memeriksa cloud') : '● Offline · Cache terakhir');
    } else {
      tasks = [];
      progressData = {};
      userName = currentUser.email ? currentUser.email.split('@')[0] : 'Pengguna';
      activeBaseCloudUpdatedAt = null;
      activeBaseCloudReportUpdatedAt = null;
      activeBaseCloudData = null;
      activeReportDirty = false;
      activeUserId = userId;
      setStatus(navigator.onLine ? '● Menyiapkan data…' : '● Offline · Belum ada cache');
    }
    renderCurrentTab(callback);

    if (!navigator.onLine) return;
    // Do not block first paint or tab initialization on a potentially large
    // progress_data payload. Reconcile only after the local UI is interactive.
    Promise.resolve().then(async () => {
      try {
        const remote = await fetchCloudRow();
        if (generation !== loadGeneration || !currentUser || String(currentUser.id) !== userId) return;
        const latestLocal = await readSnapshot(userId);
        if (remote) {
          const remoteStamp = remote.updated_at || null;
          if (latestLocal && latestLocal.dirty) {
            const reportPayloadMatches = JSON.stringify(remote.tiktok_report || null) === JSON.stringify(reportFromSnapshot(latestLocal) || null);
            if (latestLocal.base_cloud_updated_at && latestLocal.base_cloud_updated_at === remoteStamp && ((latestLocal.base_cloud_report_updated_at || null) === (remote.tiktok_report_updated_at || null) || reportPayloadMatches)) {
              scheduleSync(0);
              return;
            }
            // Merge each changed data domain against its last confirmed base.
            // Newer local edits remain queued; newer remote edits are applied.
            await preserveConflictSnapshot(latestLocal, userId);
            await acceptCloudRow(remote, true);
            setStatus('● Perubahan lokal dan cloud digabung');
            // Background sync must not repaint or change the user's current tab.
            return;
          }
          const cloudPayload = JSON.stringify({ tasks: remote.tasks || [], progress_data: cleanProgressData(remote.progress_data), tiktok_report: remote.tiktok_report || null });
          const localPayload = JSON.stringify({ tasks: latestLocal?.tasks || [], progress_data: cleanProgressData(latestLocal?.progress_data), tiktok_report: reportFromSnapshot(latestLocal) });
          const reportPayloadMatches = JSON.stringify(remote.tiktok_report || null) === JSON.stringify(reportFromSnapshot(latestLocal) || null);
          const reportVersionChanged = (latestLocal?.base_cloud_report_updated_at || null) !== (remote.tiktok_report_updated_at || null) && !reportPayloadMatches;
          if (!latestLocal || (latestLocal.base_cloud_updated_at || null) !== remoteStamp || reportVersionChanged || cloudPayload !== localPayload) {
            await acceptCloudRow(remote);
            // Keep the current screen stable; refresh lazily on the next tab visit.
          } else {
            setStatus('● Cloud Synced');
          }
        } else if (latestLocal) {
          // Missing cloud row is not proof that local data is obsolete.
          // Keep the last valid local copy and recreate the cloud replica.
          const emptyBase = { user_name: '', tasks: [], progress_data: {}, tiktok_report: null };
          latestLocal.base_cloud_updated_at = null;
          latestLocal.base_cloud_report_updated_at = null;
          latestLocal.base_cloud_data = emptyBase;
          latestLocal.report_dirty = !!reportFromSnapshot(latestLocal);
          latestLocal.dirty = true;
          await writeSnapshot(latestLocal);
          scheduleSync(0);
          setStatus('● Data HP dipertahankan · Memulihkan Cloud');
        } else {
          const empty = { user_id: userId, user_name: userName, tasks: [], progress_data: {}, local_updated_at: new Date().toISOString(), base_cloud_updated_at: null, base_cloud_report_updated_at: null, base_cloud_data: { user_name: '', tasks: [], progress_data: {}, tiktok_report: null }, report_dirty: false, dirty: false };
          await writeSnapshot(empty);
        }
      } catch (err) {
        console.warn('Pemeriksaan cloud ditunda; cache lokal tetap digunakan:', err);
        setStatus('● Cache lokal aktif · Cloud belum diperiksa');
      }
    });
  };

  // Reconnect syncs queued local edits; it does not download/re-render the whole app.
  window.addEventListener('online', () => {
    if (currentUser) scheduleSync(300);
  });

  // Intentionally no focus/visibility reload listener: returning to the app
  // must reuse its current in-memory state and rendered tabs.
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
})();