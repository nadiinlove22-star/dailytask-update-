const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const calls = { notes: 0, analysis: 0, gallery: 0, reports: 0, stats: 0, saves: 0 };
global.window = global;
global.saveData = async () => { calls.saves++; return true; };
global.renderNotes = () => { calls.notes++; };
global.renderAnalysisTab = () => { calls.analysis++; };
global.renderGallery = () => { calls.gallery++; };
global.renderTikTokReport = () => { calls.reports++; };
global.renderAffiliateSchedule = () => { calls.stats++; };

vm.runInThisContext(fs.readFileSync('js/performance.js', 'utf8'));
const p = global.DailyTaskPerformance;
assert.deepEqual(p.getDirtyTabs().sort(), ['analysis','gallery','notes','reports','stats']);
for (const [tab, key, fn] of [
  ['notes','notes',renderNotes], ['analysis','analysis',renderAnalysisTab],
  ['gallery','gallery',renderGallery], ['reports','reports',renderTikTokReport],
  ['stats','stats',renderAffiliateSchedule]
]) {
  assert.equal(p.shouldRender(tab), true);
  fn();
  assert.equal(p.shouldRender(tab), false);
}
p.markAllDirty();
assert.equal(p.shouldRender('notes'), true);
(async () => {
  await saveData();
  assert.equal(calls.saves, 1);
  assert.equal(p.shouldRender('gallery'), true);
  renderGallery();
  assert.equal(p.shouldRender('gallery'), false);
  assert.equal(calls.gallery, 2);
  console.log('Tab render-cache tests passed.');
})().catch(err => { console.error(err); process.exitCode = 1; });
