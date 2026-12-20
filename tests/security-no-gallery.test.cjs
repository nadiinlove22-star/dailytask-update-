const assert = require('node:assert/strict');
const fs = require('node:fs');
const read = path => fs.readFileSync(path, 'utf8');

const html = read('index.html');
const ui = read('js/ui.js');
const app = read('js/app.js');
const perf = read('js/performance.js');
const sw = read('sw.js');
const manifest = read('app/src/main/AndroidManifest.xml');
const native = read('app/src/main/java/com/dailytask/app/MainActivity.kt');

assert.doesNotMatch(html, /tab-gallery|nav-gallery|gallery-preview|gallery\.js/i);
assert.doesNotMatch(ui, /gallery/i);
assert.doesNotMatch(app, /'gallery'/i);
assert.doesNotMatch(perf, /gallery/i);
assert.doesNotMatch(sw, /gallery\.js/i);
assert.match(html, /@supabase\/supabase-js@2\.120\.1/);
assert.match(manifest, /android:allowBackup="false"/);
assert.match(native, /getExternalFilesDir\(null\)/);
assert.match(native, /externalBase\?\.let \{ File\(it, "daily-task"\) \}/);
const onCreate = native.slice(native.indexOf("override fun onCreate"), native.indexOf("override fun onResume"));
assert.match(onCreate, /initializeAppStorage\(\)/, 'private Android storage must be initialized during app startup');
assert.match(native, /setAcceptThirdPartyCookies\(webView, false\)/);
assert.match(native, /javaScriptCanOpenWindowsAutomatically = false/);
assert.match(native, /safeBrowsingEnabled = true/);
assert.match(native, /uri\.host == ASSET_HOST && uri\.scheme == "https"/);
assert.match(native, /if \(uri\.scheme == "http"\) return true/);
console.log('Security and no-gallery regression checks passed.');
