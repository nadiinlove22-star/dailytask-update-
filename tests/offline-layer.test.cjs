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

let remoteStamp = null;
const upserts = [];
global.supabaseClient = {
  from: () => ({
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: remoteStamp ? { updated_at: remoteStamp } : null, error: null }) }) }),
    upsert: async (payload) => { upserts.push(payload); return { error: null }; }
  })
};
const listeners = {};
global.addEventListener = (name, fn) => { (listeners[name] ||= []).push(fn); };
global.dispatchEvent = (event) => { for (const fn of listeners[event.type] || []) fn(event); };

vm.runInThisContext(fs.readFileSync('js/offline.js', 'utf8'), { filename: 'js/offline.js' });

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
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
  assert.equal(hiddenTabRenderCalls.notes + hiddenTabRenderCalls.analysis + hiddenTabRenderCalls.schedule, 0,
    'loading data should not render hidden tabs');
  assert.ok(hiddenTabRenderCalls.tasks > 0, 'only the active task tab should be refreshed');

  tasks = [{ id: 'task-2', title: 'Disimpan tanpa internet' }];
  progressData = { offline: true };
  assert.equal(await window.saveData(), true);
  const first = await readStored();
  assert.equal(first.dirty, true);
  assert.equal(first.tasks[0].title, 'Disimpan tanpa internet');

  tasks = [];
  progressData = {};
  await window.loadDataFromSupabase();
  assert.equal(tasks[0].title, 'Disimpan tanpa internet', 'local snapshot should restore after reload');
  assert.equal(hiddenTabRenderCalls.notes + hiddenTabRenderCalls.analysis + hiddenTabRenderCalls.schedule, 0,
    'restoring a local snapshot should not render hidden tabs');

  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  dispatchEvent({ type: 'online' });
  await sleep(100);
  assert.equal(upserts.length, 1, 'offline changes should sync when connection returns');
  assert.equal(upserts[0].tasks[0].title, 'Disimpan tanpa internet');
  assert.equal((await readStored()).dirty, false, 'successful sync should clear dirty flag');

  tasks = [{ id: 'task-3', title: 'Edit lokal terbaru' }];
  await window.saveData();
  remoteStamp = '2099-01-01T00:00:00.000Z';
  dispatchEvent({ type: 'online' });
  await sleep(100);
  assert.equal(upserts.length, 1, 'newer cloud data must not be overwritten');
  assert.equal((await readStored()).dirty, true, 'conflicted local data must be retained');
  process.stdout.write('PASS: local persistence, reload restore, online sync, and cloud-conflict protection\\n');
})().catch(error => { console.error(error); process.exitCode = 1; });
