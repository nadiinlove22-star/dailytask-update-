const assert = require('node:assert/strict');
const fs = require('node:fs');

const advanced = fs.readFileSync('js/advanced.js', 'utf8');
const offline = fs.readFileSync('js/offline.js', 'utf8');

assert.match(advanced, /const unchanged=select\\.options\\.length===expected\\.length/);
assert.match(advanced, /if\\(unchanged\\) return;/);
assert.match(advanced, /function reorderRenderedNotes\\(\\)/);
assert.match(advanced, /notesDomStamp===nextStamp && host\\.childElementCount/);

// Dropdown selection must not rebuild either whole tab after saving.
const assignmentStart = advanced.indexOf("select.addEventListener('change',async()=>{");
const assignmentEnd = advanced.indexOf("\\n    });", assignmentStart);
assert.notEqual(assignmentStart, -1);
const assignmentHandler = advanced.slice(assignmentStart, assignmentEnd);
assert.match(assignmentHandler, /reorderRenderedNotes\\(\\)/);
assert.doesNotMatch(assignmentHandler, /renderNotes\\(\\)|renderAnalysisTab\\(\\)/);

// Clearing a product assignment must restore its prior Catatan position.
assert.ok(advanced.includes('function affiliateGridHasUpcomingAssignment(noteId, mapping)'));
assert.ok(advanced.includes('match[1]>=todayKey && String(source[key])===id'));
const restoreStart = advanced.indexOf('function affiliateGridRestoreUnassignedNote');
const restoreEnd = advanced.indexOf('function getSortedAffiliateProductNotes', restoreStart);
const restoreFn = advanced.slice(restoreStart, restoreEnd);
assert.ok(restoreFn.includes('affiliateGridHasUpcomingAssignment(id,mapping)'));
assert.ok(!restoreFn.includes('Object.values(mapping).some'));

// Background cloud reconciliation must not force every tab dirty or repaint the active tab.
assert.match(offline, /DailyTaskPerformance\\.refreshDirty\\(\\)/);
assert.doesNotMatch(offline, /DailyTaskPerformance\\.markAllDirty\\(\\)/);
assert.match(offline, /if \\(!sameValue\\(tasks, nextTasks\\)\\) tasks = nextTasks;/);
assert.match(offline, /const progressChanged = !sameValue\\(cleanProgressData\\(progressData\\), nextProgress\\);/);
assert.match(offline, /Preserve object\\/array identities when the cloud payload is equivalent/);

console.log('PASS: cloud sync and product selection avoid unnecessary full-list/tab redraws.');
