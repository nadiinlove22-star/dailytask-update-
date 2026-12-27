const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('js/advanced.js', 'utf8');
const start = source.indexOf('function limitTikTokHashtags(value) {');
const end = source.indexOf('\n  function appendNoteAiPreviewLines', start);
assert.ok(start >= 0 && end > start, 'TikTok hashtag limiter must exist');
const limiterSource = source.slice(start, end);
const limitTikTokHashtags = vm.runInNewContext(limiterSource + '\nlimitTikTokHashtags', {});
const input = 'Produk sepeda #Satu #Dua #Tiga #Empat #Lima #Enam #Tujuh #Dua';
const output = limitTikTokHashtags(input);
const tags = output.match(/#[\\p{L}\\p{N}_]+/gu) || [];
assert.equal(tags.length, 5, 'caption TikTok must contain at most five unique hashtags');
assert.deepEqual(tags.map(x => x.toLowerCase()), ['#satu','#dua','#tiga','#empat','#lima']);

const scheduleStart = source.indexOf('async function scheduleAffiliateRecommendation(noteId)');
const scheduleEnd = source.indexOf('\n  function renderAffiliateRecommendations', scheduleStart);
const schedule = source.slice(scheduleStart, scheduleEnd);
assert.ok(schedule.includes('affiliateGridMoveAssignedNoteToTop(noteIdText)'), 'automatic scheduling must promote the assigned Catatan');
assert.ok(schedule.indexOf('affiliateGridMoveAssignedNoteToTop(noteIdText)') < schedule.indexOf('await saveData()'), 'promotion must be persisted with the schedule');
assert.ok(schedule.includes('progressData.__notes=previousNotes'), 'failed save must restore previous Catatan order');

const reportStart = source.indexOf('async function runNoteCaptionPerformanceAI()');
const reportEnd = source.indexOf('\n  function showPerformanceCaptionToast', reportStart);
const report = source.slice(reportStart, reportEnd);
assert.ok(report.includes("const tiktok=rec.filter(x=>x.platform==='tiktok').slice(0,3)"), 'report recommendations must be normalized before preview');
assert.ok(report.includes("caption:limitTikTokHashtags(item.caption)"), 'report TikTok captions must be limited before preview');
assert.ok(report.includes("['Shopee',shopee],['TikTok',tiktok]"), 'preview must render the normalized TikTok list');
console.log('Jadwal note promotion and report TikTok hashtag tests passed.');
