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
  from: table => ({
    select: () => ({
      eq: () => ({
        maybeSingle: async () => ({
          data: table === 'user_data' ? cloudRow : null,
          error: null
        })
      })
    }),
    upsert: async payload => {
      if (table !== 'user_data') return { error: null };
      upserts.push(payload);
      cloudRow = { ...payload, updated_at: payload.updated_at || new Date().toISOString() };
      return { error: null };
    },
    delete: () => ({ eq: async () => ({ error: null }) })
  })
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
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

(async () => {
  // First local commit creates the durable cache before any cloud row exists.
  assert.equal(await window.saveData(), true);
  assert.equal((await readStored()).dirty, true);
  tasks = [];
  progressData = {};
  await window.loadDataFromSupabase();
  assert.equal(tasks[0].title, 'Tes offline', 'initial local snapshot must restore');
  assert.ok(hiddenTabRenderCalls.tasks > 0, 'active tab should be refreshed');
  assert.equal(hiddenTabRenderCalls.notes + hiddenTabRenderCalls.analysis + hiddenTabRenderCalls.schedule, 0,
    'loading data should not render hidden tabs');

  // Offline edits remain durable and queued for reconciliation, not discarded.
  tasks = [{ id: 'task-local', title: 'Perubahan offline sementara' }];
  progressData = { offline: true };
  assert.equal(await window.saveData(), true);
  const local = await readStored();
  assert.equal(local.dirty, true, 'offline changes must remain queued for later sync');

  tasks = [];
  progressData = {};
  await window.loadDataFromSupabase();
  assert.equal(tasks[0].title, 'Perubahan offline sementara', 'offline cache must restore the newest local edit');

  // Reconnection drains the queued local snapshot to the cloud.
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  dispatchEvent({ type: 'online' });
  await wait(450);
  assert.ok(upserts.length >= 1, 'reconnection should sync queued local changes');
  assert.equal(cloudRow.tasks[0].title, 'Perubahan offline sementara');
  assert.equal((await readStored()).dirty, false, 'successful cloud sync clears the dirty flag');

  // A newer cloud edit is reconciled and rendered without refreshing hidden tabs.
  cloudRow = {
    user_id: currentUser.id, user_name: 'Tester',
    tasks: [{ id: 'cloud-task', title: 'Data cloud terbaru' }],
    progress_data: { cloud: true },
    updated_at: '2026-12-22T01:00:00.000Z'
  };
  await window.loadDataFromSupabase();
  await wait(40);
  assert.equal(tasks[0].title, 'Data cloud terbaru', 'newer cloud data must be applied when local data is clean');
  assert.equal(progressData.cloud, true);
  assert.equal((await readStored()).dirty, false);

  // Online save is committed locally first, then confirmed by an explicit sync.
  tasks = [{ id: 'cloud-edit', title: 'Simpan perubahan terbaru' }];
  progressData = { saved: true };
  assert.equal(await window.saveData(), true, 'online save should commit to local storage');
  assert.equal(await window.flushDailyTaskSync(), true, 'explicit sync should confirm the cloud write');
  assert.equal(cloudRow.tasks[0].title, 'Simpan perubahan terbaru');
  assert.equal((await readStored()).dirty, false);

  cloudRow = {
    ...cloudRow,
    tasks: [{ id: 'newer-cloud', title: 'Cloud diperbarui dari perangkat lain' }],
    progress_data: { newest: true },
    updated_at: '2026-12-23T01:00:00.000Z'
  };
  await window.loadDataFromSupabase();
  await wait(40);
  assert.equal(tasks[0].title, 'Cloud diperbarui dari perangkat lain');
  assert.equal(progressData.newest, true);

  assert.equal(hiddenTabRenderCalls.notes + hiddenTabRenderCalls.analysis + hiddenTabRenderCalls.schedule, 0,
    'cloud refresh should not render hidden tabs');
  process.stdout.write('PASS: durable local-first saves, queued offline sync, cloud reconciliation, and lazy active-tab rendering\\n');
})().catch(error => { console.error(error); process.exitCode = 1; });
