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

// Exercise the actual row normalizer without booting the full browser app.
const reportSource = fs.readFileSync('js/tiktok-reports.js', 'utf8');
const normalizerStart = reportSource.indexOf('  const aliases = {');
const normalizerEnd = reportSource.indexOf('  const backfilledReportRows =', normalizerStart);
assert.notEqual(normalizerStart, -1);
assert.notEqual(normalizerEnd, -1);
const normalizerContext = {
  window: {},
  document: { addEventListener() {} },
  URL,
  norm: value => String(value ?? '').toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim(),
  reportDateISO: value => String(value ?? '').trim()
};
vm.runInNewContext(
  reportSource.slice(normalizerStart, normalizerEnd) +
  '\nthis.normalizeRow = normalizeRow;',
  normalizerContext
);
const linkedRow = normalizerContext.normalizeRow({
  'Order ID': 'order-1',
  'Product Name': 'Produk Uji',
  'Product URL': 'Lihat Produk',
  'Product URL URL': 'https://shop.tiktok.com/view/product/123456789012',
  'Quantity': '2'
});
assert.equal(linkedRow.productUrl, 'https://shop.tiktok.com/view/product/123456789012');
assert.equal(linkedRow.quantity, 2);
const unknownQuantityRow = normalizerContext.normalizeRow({
  'Order ID': 'order-2',
  'Product Name': 'Produk Tanpa Qty',
  'Quantity': ''
});
assert.equal(unknownQuantityRow.quantity, 0, 'missing quantity must not be invented as one unit');

// The report index signature must change when normalized rows mutate in-place.
const signatureStart = reportSource.indexOf('  function reportIndexSignature(report, allRows) {');
const signatureEnd = reportSource.indexOf('  function getReportIndex(report, allRows)', signatureStart);
assert.notEqual(signatureStart, -1);
assert.notEqual(signatureEnd, -1);
const signatureContext = {};
vm.runInNewContext(
  reportSource.slice(signatureStart, signatureEnd) +
  '\nthis.reportIndexSignature = reportIndexSignature;',
  signatureContext
);
const sameArray = [{ orderId: 'o1', product: 'Produk', status: 'paid', quantity: 1, gmv: 100, orderDate: '2026-01-01', raw: { Qty: '1' } }];
const firstSignature = signatureContext.reportIndexSignature({ headers: ['Order ID'] }, sameArray);
sameArray[0].quantity = 3;
const secondSignature = signatureContext.reportIndexSignature({ headers: ['Order ID'] }, sameArray);
assert.notEqual(firstSignature, secondSignature, 'in-place row changes must invalidate report index cache');

console.log('TikTok report normalization and cache regression tests passed.');

