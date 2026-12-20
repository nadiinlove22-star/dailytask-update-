const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
require('fake-indexeddb/auto');

global.window = global;
global.document = { getElementById: () => null };
global.navigator = { onLine: false, storage: { persist: async () => true } };
global.currentUser = { id: 'user-test-1', email: 'tester@example.com' };
global.userName = 'Tester';
global.tasks = [{ id: 'task-1', title: 'Tes offline' }];
global.progressData = { '2026-12-20': { done: 2 } };
const hiddenTabRenderCalls = { notes: 0, analysis: 0, schedule: 0, tasks: 0 };
global.localStorage = { getItem: () => 'tasks' };
global.renderTodoList = () => { hiddenTabRenderCalls.tasks++; };
global.renderNotes = () => { hiddenTabRenderCalls.notes++; };
global.renderAnalysisTab = () => { hiddenTabRenderCalls.analysis++; };
global.renderAffiliateSchedule = () => { hiddenTabRenderCalls.schedule++; };

let cloudRow = null;
const upserts = [];
global.supabaseClient = {
  from: () => ({
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: cloudRow, error: null }) }) }),
    upsert: async payload => {
      upserts.push(payload);
      cloudRow = { ...payload, updated_at: payload.updated_at || '2026-12-21T00:00:00.000Z' };
      return { error: null };
    }
  })
};
global.saveData = async () => {
  const { error } = await supabaseClient.from('user_data').upsert({
    user_id: currentUser.id, user_name: userName, tasks, progress_data: progressData,
    updated_at: new Date().toISOString()
  }, { onConflict: 'user_id' });
  return !error;
};
const listeners = {};
global.addEventListener = (name, fn) => { (listeners[name] ||= []).push(fn); };
global.dispatchEvent = event => { for (const fn of listeners[event.type] || []) fn(event); };

vm.runInThisContext(fs.readFileSync('js/offline.js', 'utf8'), { filename: 'js/offline.js' });

async function readStored() {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open('daily-task-offline', 1);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return new Promise((resolve, reject) => {
    const req = db.transaction('user_snapshots', 'readonly').objectStore('user_snapshots').get('user-test-1');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

(async () => {
  await window.loadDataFromSupabase();
  assert.equal(tasks[0].title, 'Tes offline');
  assert.ok(hiddenTabRenderCalls.tasks > 0, 'active tab should be refreshed');
  assert.equal(hiddenTabRenderCalls.notes + hiddenTabRenderCalls.analysis + hiddenTabRenderCalls.schedule, 0,
    'loading data should not render hidden tabs');

  tasks = [{ id: 'task-local', title: 'Perubahan offline sementara' }];
  progressData = { offline: true };
  assert.equal(await window.saveData(), true);
  const local = await readStored();
  assert.equal(local.dirty, false, 'offline snapshot must never be queued for blind cloud upload');

  tasks = [];
  progressData = {};
  await window.loadDataFromSupabase();
  assert.equal(tasks[0].title, 'Perubahan offline sementara', 'offline cache may be shown while offline');

  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  dispatchEvent({ type: 'online' });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(upserts.length, 0, 'reconnection must not upload offline cache automatically');

  cloudRow = {
    user_id: currentUser.id, user_name: 'Tester',
    tasks: [{ id: 'cloud-task', title: 'Data resmi Supabase' }],
    progress_data: { cloud: true }, updated_at: '2026-12-21T01:00:00.000Z'
  };
  await window.loadDataFromSupabase();
  assert.equal(tasks[0].title, 'Data resmi Supabase', 'cloud must replace stale local cache when online');
  assert.equal(progressData.cloud, true);
  assert.equal((await readStored()).dirty, false);

  tasks = [{ id: 'cloud-edit', title: 'Simpan langsung ke cloud' }];
  progressData = { saved: true };
  assert.equal(await window.saveData(), true, 'online save should use the original cloud writer');
  assert.equal(cloudRow.tasks[0].title, 'Simpan langsung ke cloud');
  assert.equal((await readStored()).dirty, false);

  cloudRow = {
    ...cloudRow,
    tasks: [{ id: 'newer-cloud', title: 'Cloud diperbarui dari perangkat lain' }],
    progress_data: { newest: true },
    updated_at: '2026-12-22T01:00:00.000Z'
  };
  await window.loadDataFromSupabase();
  assert.equal(tasks[0].title, 'Cloud diperbarui dari perangkat lain',
    'newer cloud data must always win over a stale local snapshot');
  assert.equal(progressData.newest, true);

  assert.equal(hiddenTabRenderCalls.notes + hiddenTabRenderCalls.analysis + hiddenTabRenderCalls.schedule, 0,
    'cloud refresh should not render hidden tabs');
  process.stdout.write('PASS: cloud-first loading, direct online saves, offline display-only cache, and no blind offline upload\\n');
})().catch(error => { console.error(error); process.exitCode = 1; });
