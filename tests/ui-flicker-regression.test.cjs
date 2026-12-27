const assert = require('node:assert/strict');
const fs = require('node:fs');

const advanced = fs.readFileSync('js/advanced.js', 'utf8');
const offline = fs.readFileSync('js/offline.js', 'utf8');

assert.ok(advanced.includes('const unchanged=select.options.length===expected.length'));
assert.ok(advanced.includes('if(unchanged) return;'));
assert.ok(advanced.includes('function reorderRenderedNotes()'));
assert.ok(advanced.includes('notesDomStamp===nextStamp && host.childElementCount'));

// Dropdown selection must not rebuild either whole tab after saving.
const assignmentStart = advanced.indexOf("select.addEventListener('change',async()=>{");
const assignmentEnd = advanced.indexOf('\n    });', assignmentStart);
assert.notEqual(assignmentStart, -1);
const assignmentHandler = advanced.slice(assignmentStart, assignmentEnd);
assert.ok(assignmentHandler.includes('reorderRenderedNotes()'));
assert.ok(!assignmentHandler.includes('renderNotes()'));
assert.ok(!assignmentHandler.includes('renderAnalysisTab()'));

// Clearing a product assignment must restore its prior Catatan position.
assert.ok(advanced.includes('function affiliateGridHasUpcomingAssignment(noteId, mapping)'));
assert.ok(advanced.includes('match[1]>=todayKey && String(source[key])===id'));
const restoreStart = advanced.indexOf('function affiliateGridRestoreUnassignedNote');
const restoreEnd = advanced.indexOf('function getSortedAffiliateProductNotes', restoreStart);
const restoreFn = advanced.slice(restoreStart, restoreEnd);
assert.ok(restoreFn.includes('affiliateGridHasUpcomingAssignment(id,mapping)'));
assert.ok(!restoreFn.includes('Object.values(mapping).some'));

// Background cloud reconciliation must not force every tab dirty or repaint the active tab.
assert.ok(offline.includes('DailyTaskPerformance.refreshDirty()'));
assert.ok(!offline.includes('DailyTaskPerformance.markAllDirty()'));
assert.ok(offline.includes('if (!sameValue(tasks, nextTasks)) tasks = nextTasks;'));
assert.ok(offline.includes('const progressChanged = !sameValue(cleanProgressData(progressData), nextProgress);'));
assert.ok(offline.includes('Preserve object/array identities when the cloud payload is equivalent'));

console.log('PASS: cloud sync and product selection avoid unnecessary full-list/tab redraws.');
