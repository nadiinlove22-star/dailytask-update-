/* Daily Task offline-first layer.
 * Keeps the existing user_data schema and app UI intact.
 * Local IndexedDB is the fast source; Supabase remains the cloud backup.
 */
(() => {
  'use strict';

  const DB_NAME = 'daily-task-offline';
  const DB_VERSION = 1;
  const STORE_NAME = 'user_snapshots';
  let dbPromise = null;
  let syncPromise = null;
  let activeBaseCloudUpdatedAt = null;
  const originalSaveData = window.saveData ? window.saveData.bind(window) : null;
  const originalLoadDataFromSupabase = window.loadDataFromSupabase
    ? window.loadDataFromSupabase.bind(window) : null;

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
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'user_id' });
        }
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
      const request = tx.objectStore(STORE_NAME).get(String(userId));
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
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

  function safeClone(value, fallback) {
    try { return JSON.parse(JSON.stringify(value)); }
    catch (_) { return fallback; }
  }

  function setStatus(message) {
    const badge = document.getElementById('sync-status');
    if (badge) badge.innerText = message;
  }

  function applySnapshot(snapshot) {
    // IndexedDB already returns a structured clone. Avoid a second JSON clone:
    // imported TikTok reports can be large and duplicate cloning spikes WebView RAM.
    tasks = Array.isArray(snapshot.tasks) ? snapshot.tasks : [];
    progressData = snapshot.progress_data && typeof snapshot.progress_data === 'object'
      ? snapshot.progress_data : {};
    userName = snapshot.user_name || (currentUser && currentUser.email
      ? currentUser.email.split('@')[0] : 'Pengguna');
    activeBaseCloudUpdatedAt = snapshot.base_cloud_updated_at || null;
    if (window.DailyTaskPerformance) window.DailyTaskPerformance.markAllDirty();
  }

  function repaint(callback) {
    if (typeof callback === 'function') {
      try { callback(); } catch (err) { console.error('Gagal menyelesaikan inisialisasi:', err); }
      return;
    }

    let activeTab = 'tasks';
    try {
      const candidate = localStorage.getItem('dailyTaskActiveTab');
      if (['tasks', 'notes', 'analysis', 'reports', 'stats', 'settings'].includes(candidate)) {
        activeTab = candidate;
      }
    } catch (_) {}

    const renderers = {
      tasks: () => window.renderTodoList && window.renderTodoList(),
      notes: () => window.renderNotes && window.renderNotes(),
      analysis: () => window.renderAnalysisTab && window.renderAnalysisTab(),
      reports: () => window.renderTikTokReport && window.renderTikTokReport(),
      stats: () => window.renderAffiliateSchedule && window.renderAffiliateSchedule()
    };
    if (activeTab === 'settings') return;
    try {
      if (window.DailyTaskPerformance && !window.DailyTaskPerformance.shouldRender(activeTab)) return;
      const render = renderers[activeTab];
      if (render) render();
    } catch (err) {
      console.error('Gagal memperbarui tab aktif:', err);
    }
  }

  async function syncLocalSnapshot() {
    if (syncPromise) return syncPromise;
    if (!currentUser || !supabaseClient || !navigator.onLine) return false;

    syncPromise = (async () => {
      const userId = String(currentUser.id);
      let local = await readSnapshot(userId);
      if (!local || !local.dirty) return true;

      const { data: remote, error: readError } = await supabaseClient
        .from('user_data')
        .select('updated_at')
        .eq('user_id', currentUser.id)
        .maybeSingle();

      if (readError) {
        setStatus('● Tersimpan di HP · Sync tertunda');
        return false;
      }

      const remoteStamp = remote && remote.updated_at ? remote.updated_at : null;
      const baseStamp = local.base_cloud_updated_at || null;
      if (remoteStamp && baseStamp && remoteStamp !== baseStamp) {
        setStatus('● Ada perubahan cloud · Perlu pemeriksaan');
        console.warn('Daily Task: cloud berubah sejak snapshot lokal terakhir. Data lokal dipertahankan agar tidak tertimpa.');
        return false;
      }
      if (remoteStamp && !baseStamp) {
        setStatus('● Ada data cloud · Perlu pemeriksaan');
        return false;
      }

      const cloudStamp = new Date().toISOString();
      const { error: writeError } = await supabaseClient
        .from('user_data')
        .upsert({
          user_id: currentUser.id,
          user_name: local.user_name || (currentUser.email ? currentUser.email.split('@')[0] : 'Pengguna'),
          tasks: local.tasks,
          progress_data: local.progress_data,
          updated_at: cloudStamp
        }, { onConflict: 'user_id' });

      if (writeError) {
        setStatus('● Tersimpan di HP · Sync tertunda');
        console.error('Daily Task gagal sync:', writeError.message);
        return false;
      }

      const latest = await readSnapshot(userId);
      if (latest) {
        latest.base_cloud_updated_at = cloudStamp;
        latest.dirty = latest.local_updated_at !== local.local_updated_at;
        await writeSnapshot(latest);
      }
      activeBaseCloudUpdatedAt = cloudStamp;
      setStatus(latest && latest.dirty ? '● Menunggu Sync' : '● Cloud Synced');
      if (latest && latest.dirty) {
        setTimeout(() => { syncLocalSnapshot().catch(console.error); }, 0);
      }
      return true;
    })().catch(err => {
      console.error('Daily Task sync error:', err);
      setStatus('● Tersimpan di HP · Sync tertunda');
      return false;
    }).finally(() => { syncPromise = null; });

    return syncPromise;
  }

  window.saveData = async function saveDataCloudFirst() {
    if (!currentUser || !supabaseClient) return false;

    const snapshot = {
      user_id: String(currentUser.id),
      user_name: userName || (currentUser.email ? currentUser.email.split('@')[0] : 'Pengguna'),
      // IndexedDB performs its own structured clone on put(). Do not JSON-clone
      // the full report a second time before that write.
      tasks,
      progress_data: progressData,
      local_updated_at: new Date().toISOString(),
      base_cloud_updated_at: activeBaseCloudUpdatedAt,
      // Local edits are never queued for blind upload. Supabase remains authoritative.
      dirty: false
    };

    if (navigator.onLine && originalSaveData) {
      const saved = await originalSaveData();
      if (!saved) {
        setStatus('● Cloud gagal menyimpan · Perubahan hanya sementara di HP');
        try { await writeSnapshot(snapshot); } catch (err) {
          console.error('Cache sementara gagal disimpan:', err);
        }
        return false;
      }

      try {
        const { data, error } = await supabaseClient
          .from('user_data')
          .select('updated_at')
          .eq('user_id', currentUser.id)
          .maybeSingle();
        if (!error && data) {
          snapshot.base_cloud_updated_at = data.updated_at || null;
          activeBaseCloudUpdatedAt = snapshot.base_cloud_updated_at;
        }
        await writeSnapshot(snapshot);
      } catch (err) {
        console.warn('Data sudah tersimpan di cloud; cache lokal tidak berhasil diperbarui.', err);
      }
      setStatus('● Cloud Synced');
      return true;
    }

    // Offline edits are display-only and will not overwrite cloud on reconnection.
    try {
      await writeSnapshot(snapshot);
      setStatus('● Offline · Perubahan lokal sementara');
      return true;
    } catch (err) {
      console.error('Gagal menyimpan cache sementara:', err);
      setStatus('● Offline · Gagal menyimpan perubahan');
      return false;
    }
  };

  window.loadDataFromSupabase = async function loadDataCloudFirst(callback) {
    if (!currentUser || !supabaseClient) {
      tasks = [];
      progressData = {};
      setStatus('● Belum Login');
      repaint(callback);
      return;
    }

    // Offline: show the last local snapshot, but never treat it as newer than cloud.
    if (!navigator.onLine) {
      try {
        const local = await readSnapshot(currentUser.id);
        if (local) {
          applySnapshot(local);
          setStatus('● Offline · Menampilkan cache terakhir');
        } else {
          setStatus('● Offline · Belum ada data tersimpan di HP');
        }
        repaint(callback);
      } catch (err) {
        console.error('Gagal membaca cache lokal Daily Task:', err);
        setStatus('● Offline · Cache tidak tersedia');
        repaint(callback);
      }
      return;
    }

    // Online: fetch Supabase first. A dirty/stale IndexedDB snapshot must not
    // block or replace the cloud record.
    try {
      const { data, error } = await supabaseClient
        .from('user_data')
        .select('*')
        .eq('user_id', currentUser.id)
        .maybeSingle();

      if (error) throw error;

      if (data) {
        const snapshot = {
          user_id: String(currentUser.id),
          user_name: data.user_name || (currentUser.email ? currentUser.email.split('@')[0] : 'Pengguna'),
          tasks: Array.isArray(data.tasks) ? data.tasks : [],
          progress_data: data.progress_data && typeof data.progress_data === 'object' ? data.progress_data : {},
          local_updated_at: new Date().toISOString(),
          base_cloud_updated_at: data.updated_at || null,
          dirty: false
        };
        // Cache is disposable: if writing it fails, still load the verified cloud data.
        try { await writeSnapshot(snapshot); }
        catch (cacheError) { console.warn('Cache lokal gagal diperbarui; data cloud tetap digunakan.', cacheError); }
        applySnapshot(snapshot);
        setStatus('● Cloud Synced · Data cloud digunakan');
        repaint(callback);
        return;
      }

      // No cloud row exists. Do not silently upload an old local snapshot.
      const local = await readSnapshot(currentUser.id).catch(() => null);
      if (local) {
        applySnapshot(local);
        setStatus('● Belum ada data cloud · Cache lokal ditampilkan');
      } else {
        const emptySnapshot = {
          user_id: String(currentUser.id),
          user_name: currentUser.email ? currentUser.email.split('@')[0] : 'Pengguna',
          tasks: [],
          progress_data: {},
          local_updated_at: new Date().toISOString(),
          base_cloud_updated_at: null,
          dirty: false
        };
        try { await writeSnapshot(emptySnapshot); } catch (_) {}
        applySnapshot(emptySnapshot);
        setStatus('● Belum ada data cloud');
      }
      repaint(callback);
    } catch (err) {
      console.error('Daily Task gagal mengambil data cloud:', err);
      // Network/API failure is not permission to overwrite cloud. Cache is display-only fallback.
      let local = null;
      try { local = await readSnapshot(currentUser.id); } catch (_) {}
      if (local) {
        applySnapshot(local);
        setStatus('● Cloud gagal dimuat · Cache sementara ditampilkan');
      } else {
        setStatus('● Gagal memuat cloud · Coba lagi saat koneksi stabil');
      }
      repaint(callback);
    }
  };

  window.addEventListener('online', () => {
    if (currentUser) window.loadDataFromSupabase().catch(console.error);
  });
  window.addEventListener('focus', () => {
    if (currentUser && navigator.onLine) window.loadDataFromSupabase().catch(console.error);
  });

  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().catch(() => {});
  }
})();
