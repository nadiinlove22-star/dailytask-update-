const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('js/tiktok-reports.js', 'utf8');
const start = source.indexOf('  function parseReportDate(value) {');
const end = source.indexOf('  function setReportPeriod(period)', start);
assert.notEqual(start, -1, 'parseReportDate must exist');
assert.notEqual(end, -1, 'date parser section must have a stable end marker');

const parserSource = source.slice(start, end);
const context = {};
vm.runInNewContext(parserSource + '\nthis.parseReportDate = parseReportDate; this.reportDateISO = reportDateISO; this.dateKey = dateKey;', context);

const key = value => context.dateKey(context.parseReportDate(value));
assert.equal(key('2026-01-15'), '2026-01-15');
assert.equal(key('15/02/2026'), '2026-02-15');
assert.equal(key('12/21/2026'), '2026-12-21');
assert.equal(key('21 Desember 2026'), '2026-12-21');
assert.equal(key('December 21, 2026'), '2026-12-21');
assert.equal(key('2026-02-30'), '');
assert.equal(context.reportDateISO('not-a-date'), 'not-a-date');

const excelSerial = Math.floor((Date.UTC(2026, 11, 21) - Date.UTC(1899, 11, 30)) / 86400000);
assert.equal(key(excelSerial), '2026-12-21');

console.log('TikTok report date parsing tests passed.');
