const assert = require('node:assert/strict');
const fs = require('node:fs');

(async () => {
  const seo = await import('../supabase/functions/generate-product-captions/seo-context.mjs');
  const bike = seo.inferProductSeoContext('Freehub Sepeda Hassns 7 Pro', 'Komponen freehub untuk sepeda');
  assert.equal(bike.category, 'komponen sepeda');
  assert.ok(bike.hashtags.includes('#FreehubSepeda'));
  assert.ok(bike.hashtags.includes('#KomponenSepeda'));
  assert.ok(bike.hashtags.includes('#Bersepeda'));
  assert.ok(!bike.hashtags.some(tag => /alloy|32hole|presisi/i.test(tag)));
  assert.match(seo.makeContextCaption('Freehub Sepeda Hassns 7 Pro', 'Freehub Sepeda Hassns 7 Pro', '', 0), /freehub sepeda|komponen roda belakang/i);

  const tools = seo.inferProductSeoContext('Tekiro Precision Tool', 'Perkakas presisi untuk pekerjaan perbaikan');
  assert.equal(tools.category, 'perkakas dan peralatan kerja');
  assert.ok(tools.hashtags.includes('#ToolsBengkel'));
  assert.ok(tools.hashtags.includes('#PeralatanBengkel'));
  assert.ok(tools.hashtags.includes('#Bengkel'));
  assert.ok(!tools.hashtags.includes('#Presisi'));

  const fishing = seo.inferProductSeoContext('Reel Pancing', 'Peralatan untuk memancing');
  assert.ok(fishing.hashtags.includes('#AlatPancing'));
  assert.ok(fishing.hashtags.includes('#HobiMancing'));

  const edge = fs.readFileSync('supabase/functions/generate-product-captions/index.ts', 'utf8');
  assert.ok(edge.includes('makeContextHashtags(productName, description)'), 'caption normalizer must prioritize product-category hashtags');
  assert.ok(edge.includes('makeContextCaption(body, productName, description, variationIndex)'), 'caption normalizer must add the relevant product use context');
  assert.ok(edge.includes('safeTikTok(value, productName, parsed.keywords && parsed.keywords.tiktok, description, index)'), 'TikTok normalizer must use product context and variation');
  assert.ok(edge.includes('ANALISIS KATEGORI DINAMIS'), 'AI must classify unfamiliar product categories dynamically');
  assert.ok(edge.includes('PETA KEYWORD WAJIB'), 'AI must map multiple buyer search-intent groups');
  assert.ok(edge.includes('productAnalysis: {'), 'response must expose structured product analysis');
  assert.ok(edge.includes('referenceTagOffset(productName)'), 'all ten Shopee reference tags must rotate across products and variants');
  assert.ok(edge.includes('hasForeignPlatformTerm(v, "shopee")'), 'TikTok output must reject Shopee terms');
  assert.ok(edge.includes('function meaningfullyDistinct(items: string[], productName: string)'), 'three caption variants must be checked for meaningful keyword differences');
  assert.ok(edge.includes('minimal dua keyword isi yang berbeda'), 'AI prompt must require different content keywords for each variant');
  assert.ok(edge.includes('meaningfullyDistinct(items, productName)'), 'near-duplicate caption bodies must be rejected');
  console.log('Product SEO category and hashtag context tests passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
