const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const calls = { notes: 0, analysis: 0, reports: 0, stats: 0, tasks: 0, saves: 0 };
global.window = global;
global.tasks = [{ id: 'task-1', title: 'Tugas awal' }];
global.progressData = {
  '2026-12-27': { taskDone: 0 },
  __notes: [{ id: 'n1', name: 'Produk A' }],
  __contentStock: {},
  __affiliateGridDone: {},
  __affiliateGridSlotProducts: {},
  __affiliateGridSlotNoteIds: {},
  __affiliateGridProductNoteMap: {},
  __affiliateUploadCaptionLog: [],
  __tiktokAffiliateReportV1: { importedAtISO: '2026-12-27T00:00:00.000Z', rows: [] }
};
global.getSelectedDateString = () => '2026-12-27';
global.saveData = async () => { calls.saves++; return true; };
global.renderTodoList = () => { calls.tasks++; };
global.renderNotes = () => { calls.notes++; };
global.renderAnalysisTab = () => { calls.analysis++; };
global.renderTikTokReport = () => { calls.reports++; };
global.renderAffiliateSchedule = () => { calls.stats++; };

vm.runInThisContext(fs.readFileSync('js/performance.js', 'utf8'));
(async () => {
const p = global.DailyTaskPerformance;
assert.deepEqual(p.getDirtyTabs().sort(), ['analysis','notes','reports','stats','tasks']);
for (const [tab, fn] of [
  ['tasks', renderTodoList], ['notes', renderNotes], ['analysis', renderAnalysisTab],
  ['reports', renderTikTokReport], ['stats', renderAffiliateSchedule]
]) {
  assert.equal(p.shouldRender(tab), true);
  fn();
  assert.equal(p.shouldRender(tab), false, tab + ' should be clean after render');
}

// A task-only edit must not force unrelated tabs to rebuild.
progressData['2026-12-27'].taskDone = 1;
await saveData();
assert.equal(p.shouldRender('tasks'), true);
assert.equal(p.shouldRender('notes'), false);
assert.equal(p.shouldRender('analysis'), false);
assert.equal(p.shouldRender('reports'), false);
assert.equal(p.shouldRender('stats'), false);

// A note edit affects notes, stock analysis, schedule matching and report matching.
progressData.__notes[0].name = 'Produk A Baru';
await saveData();
assert.equal(p.shouldRender('notes'), true);
assert.equal(p.shouldRender('analysis'), true);
assert.equal(p.shouldRender('stats'), true);
assert.equal(p.shouldRender('reports'), true);

// A stock edit affects only analysis.
p.markClean('notes'); p.markClean('stats'); p.markClean('reports');
progressData.__contentStock.n1 = { active: { expected: 10 } };
await saveData();
assert.equal(p.shouldRender('analysis'), true);
assert.equal(p.shouldRender('notes'), false);
assert.equal(p.shouldRender('reports'), false);

// A schedule completion affects schedule, notes counters and stock analysis.
p.markClean('analysis'); p.markClean('notes'); p.markClean('stats');
progressData.__affiliateGridDone['2026-12-27_06:00'] = true;
await saveData();
assert.equal(p.shouldRender('stats'), true);
assert.equal(p.shouldRender('notes'), true);
assert.equal(p.shouldRender('analysis'), true);

assert.equal(calls.saves, 4);
console.log('PASS: per-tab cache invalidation follows changed data domains.');
})().catch(error => { console.error(error); process.exitCode = 1; });
