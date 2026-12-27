/* TikTok Affiliate Report Import — no manual re-entry. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const STORE_KEY = '__tiktokAffiliateReportV1';
  const money = n => new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(Number(n)||0);
  const number = n => new Intl.NumberFormat('id-ID',{maximumFractionDigits:0}).format(Number(n)||0);
  const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
  const aliases = {
    orderId:['order id','orderid','id pesanan','nomor pesanan','order number'],
    product:['product name','product','nama produk','nama barang','item name'],
    productId:['product id','productid','id produk','product identifier'],
    productUrl:['product url','product link','product detail url','product detail link','product name url','link produk','url produk','tautan produk','product url link'],
    sku:['sku id','sku','seller sku','model id','variation id'],
    contentId:['content id','video id','content identifier','id konten','id video'],
    orderType:['order type','type','jenis pesanan','tipe pesanan','traffic source'],
    status:['order status','payment status','status pesanan','status pembayaran','status'],
    gmv:['gmv','gross merchandise value','nilai transaksi','nilai pesanan'],
    quantity:['quantity','qty','units sold','jumlah','jumlah produk','kuantitas'],
    commissionRate:['commission rate','rate','commission rate (%)','persentase komisi','komisi rate'],
    estimatedCommission:['estimated commission','est commission','komisi estimasi','estimated creator commission'],
    actualCommission:['actual commission','commission','komisi aktual','komisi'],
    tax:['tax','withholding tax','pajak','pajak komisi'],
    finalEarnings:['final earnings','net earnings','earnings','pendapatan akhir','penghasilan akhir','total earnings'],
    orderDate:['order date','order time','created time','created at','order created at','order creation date','order create time','tanggal pesanan','waktu pesanan','waktu order','tanggal order','order timestamp'],
    payoutDate:['payout date','settlement date','tanggal pencairan','waktu pencairan','paid time','settlement time'],
    store:['shop name','seller name','store name','nama toko','toko']
  };
  const findKey = (row, names, field='') => {
    let keys = Object.keys(row || {});
    // Avoid mixing estimated, actual and final commission columns.
    if(field==='actualCommission') keys=keys.filter(k=>!/estimated|estimate|estimasi/i.test(norm(k)));
    if(field==='estimatedCommission') keys=keys.filter(k=>!/actual|final|net|aktual|akhir/i.test(norm(k)));
    if(field==='finalEarnings') keys=keys.filter(k=>!/estimated|estimate|estimasi/i.test(norm(k)));
    for (const alias of names) {
      const exact = keys.find(k => norm(k) === norm(alias));
      if (exact) return exact;
    }
    const wanted = names.map(norm).filter(a=>a.length>4);
    return keys.map(k=>({k,n:norm(k),score:Math.max(0,...wanted.filter(a=>norm(k).includes(a)||a.includes(norm(k))).map(a=>a.length))}))
      .filter(x=>x.score>0).sort((a,b)=>b.score-a.score)[0]?.k;
  };
  const val = (row, field) => { const k=findKey(row,aliases[field]||[],field); return k ? row[k] : ''; };
  const productTikTokUrl = value => {
    const raw=String(value??'').trim(); if(!raw)return '';
    const direct=safeTikTokUrl(raw); if(direct)return direct;
    const match=raw.match(/(?:view\/product|pdp)\/(?:[^/?#]+\/)?(\d{6,32})(?:[/?#]|$)/i)
      || raw.match(/[?&]product_?id=(\d{6,32})(?:[&#]|$)/i);
    const id=match?match[1]:raw;
    return /^\d{6,32}$/.test(id) ? 'https://shop.tiktok.com/view/product/'+id : '';
  };
  // Content ID hanya dipakai sebagai tautan video, bukan sumber tanggal unggah.
  const contentTikTokUrl = value => {
    const raw=String(value??'').trim(); if(!raw)return '';
    const existing=safeTikTokUrl(raw); if(existing)return existing;
    // TikTok export Content ID is the numeric post ID; use TikTok's share route
    // so a creator username is not required in the exported row.
    return /^\d{10,25}$/.test(raw) ? 'https://www.tiktok.com/share/video/'+raw : '';
  };
  const safeTikTokUrl = value => {
    const raw=String(value??'').trim(); if(!raw)return '';
    try {
      const url=new URL((raw.startsWith('https://')||raw.startsWith('http://'))?raw:'https://'+raw);
      return url.protocol==='https:' && (url.hostname==='tiktok.com'||url.hostname.endsWith('.tiktok.com')) ? url.href : '';
    } catch (_) { return ''; }
  };
  function openTikTokReportLink(url, browser=false) {
    const safe=safeTikTokUrl(url);
    if(!safe)return;
    if(window.DailyTaskNative && typeof window.DailyTaskNative.openTikTokLink==='function'){
      try { window.DailyTaskNative.openTikTokLink(safe,!!browser); return; }
      catch(error){ console.warn('Pembukaan tautan TikTok native gagal:',error); }
    }
    window.open(safe,'_blank','noopener,noreferrer');
  }
  // Open a video directly from its exported Content ID using the same native TikTok route as Laporan.
  window.openTikTokContentById = contentId => openTikTokReportLink(contentTikTokUrl(contentId));
  if(!window.__tiktokReportLinkHandler){
    window.__tiktokReportLinkHandler=true;
    document.addEventListener('click',event=>{
      const appButton=event.target.closest('[data-tiktok-open]');
      const webButton=event.target.closest('[data-tiktok-browser]');
      const button=appButton||webButton;
      if(!button)return;
      event.preventDefault();
      openTikTokReportLink(button.getAttribute(appButton?'data-tiktok-open':'data-tiktok-browser'),!!webButton);
    });
  }
  const numeric = v => {
    if (typeof v === 'number') return v;
    const s=String(v ?? '').replace(/[^0-9,.-]/g,'').replace(/\.(?=\d{3}(?:\D|$))/g,'').replace(',','.');
    const n=Number(s); return Number.isFinite(n)?n:0;
  };
  const recordKey = r => [r.orderId,r.productId||r.product,r.sku,r.contentId].map(x=>String(x||'').trim().toLowerCase()).join('|');
  function normalizeRow(row) {
    const get=f=>val(row,f);
    const productUrlKey=findKey(row,aliases.productUrl,'productUrl');
    // XLSX hyperlink targets are stored beside the displayed cell value as "<header> URL".
    // Prefer the actual target so labels such as "Lihat Produk" do not discard the link.
    const productUrlValue=(productUrlKey && row[productUrlKey+' URL']) || get('productUrl');
    const rawQuantity=get('quantity');
    return {
      orderId:String(get('orderId')||'').trim(),
      product:String(get('product')||'Produk tidak diketahui').trim(),
      productId:String(get('productId')||'').trim(),
      productUrl:safeTikTokUrl(productUrlValue),
      sku:String(get('sku')||'').trim(),
      contentId:String(get('contentId')||'').trim(),
      orderType:String(get('orderType')||'Tidak diketahui').trim(),
      status:String(get('status')||'Tidak diketahui').trim(),
      gmv:numeric(get('gmv')), quantity:rawQuantity===null||rawQuantity===undefined||String(rawQuantity).trim()===''?0:Math.max(0,numeric(rawQuantity)),
      commissionRate:numeric(get('commissionRate')),
      estimatedCommission:numeric(get('estimatedCommission')),
      actualCommission:numeric(get('actualCommission')),
      tax:numeric(get('tax')), finalEarnings:numeric(get('finalEarnings')),
      orderDate:reportDateISO(get('orderDate')), payoutDate:reportDateISO(get('payoutDate')),
      store:String(get('store')||'').trim(),
      raw:row
    };
  }
  const backfilledReportRows = new WeakSet();
  function currentReport() {
    if (typeof progressData === 'undefined' || !progressData || typeof progressData !== 'object') return null;
    const data=progressData[STORE_KEY];
    if(!data || !Array.isArray(data.rows)) return null;
    // Older imports duplicated every raw row inside both data.rows[].raw and data.sheets[].rows.
    // Keep the complete canonical rows and per-sheet metadata, but discard that redundant copy.
    if(Array.isArray(data.sheets) && data.sheets.some(sheet=>Array.isArray(sheet?.rows))){
      data.sheets=data.sheets.map(sheet=>{
        if(!sheet || typeof sheet!=='object' || !Array.isArray(sheet.rows)) return sheet;
        const {rows,...metadata}=sheet;
        return {...metadata,rowCount:rows.length};
      });
    }
    // Backfill product links from preserved source rows for reports imported before this update.
    if(!backfilledReportRows.has(data.rows)){
      data.rows.forEach(row=>{if(!row.productUrl && row.raw) row.productUrl=safeTikTokUrl(val(row.raw,'productUrl'));});
      backfilledReportRows.add(data.rows);
    }
    return data;
  }
  // Ringkasan penjualan per Catatan; tidak mengaitkan pesanan ke variasi caption tertentu.
  window.getTikTokReportPerformanceForNote = function(noteId) {
    const report=currentReport(), notes=Array.isArray(progressData?.__notes)?progressData.__notes:[];
    const note=notes.find(n=>String(n.id)===String(noteId)); if(!report||!note)return null;
    const mapping=progressData.__tiktokReportAiMatches?.mapping||{};
    // Match rows using the same resolver as Laporan: exact name first,
    // explicit AI mapping second, conservative fuzzy match across all notes last.
    const rows=(report.rows||[]).filter(row=>{
      const product=String(row.product||'').trim();
      if(!product)return false;
      const exact=notes.find(n=>norm(n.name)===norm(product));
      if(exact)return String(exact.id)===String(noteId);
      const mappedId=String(mapping[product]||'');
      if(mappedId)return mappedId===String(noteId);
      const fuzzy=matchNoteName(product,notes);
      return !!fuzzy && String(fuzzy.id)===String(noteId);
    });
    const orders=new Set(rows.map(r=>String(r.orderId||'').trim()).filter(Boolean));
    const units=rows.reduce((n,r)=>n+(Number(r.quantity)||0),0), gmv=rows.reduce((n,r)=>n+(Number(r.gmv)||0),0);
    const earnings=rows.reduce((n,r)=>n+(Number(r.finalEarnings)||Number(r.actualCommission)||Number(r.estimatedCommission)||0),0);
    const statuses={paid:0,processing:0,waiting:0,excluded:0,other:0}; rows.forEach(r=>statuses[statusGroup(r.status)]++);
    const paidRows=rows.filter(r=>statusGroup(r.status)==='paid');
    const paidOrders=new Set(paidRows.map(r=>String(r.orderId||'').trim()).filter(Boolean));
    const paidUnits=paidRows.reduce((n,r)=>n+(Number(r.quantity)||0),0);
    const paidGmv=paidRows.reduce((n,r)=>n+(Number(r.gmv)||0),0);
    const paidEarnings=paidRows.reduce((n,r)=>n+(Number(r.finalEarnings)||Number(r.actualCommission)||Number(r.estimatedCommission)||0),0);
    const videoMap=new Map();
    for(const row of paidRows){
      const id=String(row.contentId||'').trim(); if(!id)continue;
      const video=videoMap.get(id)||{contentId:id,url:contentTikTokUrl(id),orders:new Set(),units:0};
      if(row.orderId)video.orders.add(String(row.orderId));
      video.units+=Number(row.quantity)||0;
      videoMap.set(id,video);
    }
    const paidVideos=[...videoMap.values()].map(v=>({contentId:v.contentId,url:v.url,orders:v.orders.size,units:v.units})).sort((a,b)=>b.orders-a.orders||b.units-a.units);
    return {period:'seluruh periode laporan yang diimpor',totals:{rows:rows.length,uniqueOrders:orders.size,units,gmv,earnings},statuses,paidTotals:{orders:paidOrders.size,units:paidUnits,rows:paidRows.length,gmv:paidGmv,earnings:paidEarnings,withoutVideoId:paidRows.filter(r=>!r.contentId).length},paidVideos,products:rows.length?[{name:note.name,orders:orders.size,units,gmv,earnings,paidOrders:paidOrders.size,paidUnits,lifetimeOrders:orders.size,lifetimePaidOrders:paidOrders.size,lifetimeUnits:units,lifetimePaidUnits:paidUnits,lifetimeGmv:paidGmv,lifetimeEarnings:paidEarnings,lifetimeRows:rows.length,lifetimeVideoCount:paidVideos.length}]:[]};
  };
  function statusGroup(status) {
    const s=norm(status);
    if (/paid|settled|complete|completed|dibayar|selesai|berhasil/.test(s)) return 'paid';
    if (/not eligible|ineligible|tidak memenuhi|tidak eligible|cancel|canceled|cancelled|refund|returned/.test(s)) return 'excluded';
    if (/processing|pending|diproses|proses/.test(s)) return 'processing';
    if (/awaiting|unpaid|belum bayar|menunggu pembayaran/.test(s)) return 'waiting';
    return 'other';
  }
  // Pencocokan nama produk ke Catatan: toleran terhadap embel-embel pada judul ekspor,
  // tetapi menolak kecocokan yang hanya mengandalkan kata kategori terlalu umum.
  const MATCH_STOPWORDS = new Set(['dan','atau','untuk','dengan','yang','dari','di','ke','the','and','for','new','original','ori','produk','barang','murah','promo','diskon','viral','terlaris','official','resmi']);
  function matchTokens(value) {
    return [...new Set(norm(value).split(' ').filter(token => token && !MATCH_STOPWORDS.has(token)))];
  }
  function matchNoteName(productName, notes) {
    const sourceTokens=matchTokens(productName);
    if(!sourceTokens.length || !notes.length) return null;
    const candidates=notes.map(note=>{
      const targetTokens=matchTokens(note.name);
      if(!targetTokens.length) return {note,score:0,coverage:0};
      if(norm(productName)===norm(note.name)) return {note,score:1,coverage:1};
      const sourceSet=new Set(sourceTokens), targetSet=new Set(targetTokens);
      const common=targetTokens.filter(token=>sourceSet.has(token));
      const coverage=common.length/targetTokens.length;
      const precision=common.length/sourceTokens.length;
      const distinctive=common.filter(token=>token.length>=4).length;
      // Catatan harus tercakup hampir seluruhnya dalam nama ekspor. Kata tambahan seperti
      // "kuku palsu" tidak menggagalkan "Mefa nail glue", tetapi "lem kuku" sendiri
      // tidak otomatis cocok ke banyak catatan berbeda.
      const score=(coverage*0.78)+(precision*0.12)+(Math.min(distinctive,2)/2*0.10);
      const enoughEvidence=targetTokens.length>=2 ? coverage>=0.8 && distinctive>=1 : (common.length===1 && common[0].length>=6 && sourceTokens.length===1);
      return {note,score,coverage,enoughEvidence};
    }).sort((a,b)=>b.score-a.score);
    if(!candidates.length || !candidates[0].enoughEvidence || candidates[0].score<0.78) return null;
    if(candidates[1] && (candidates[0].score-candidates[1].score<0.12 ||
       (candidates[1].coverage===1 && candidates[0].coverage===1))) return null;
    return candidates[0].note;
  }
  let aiMatchInFlight = false;
  let aiMatchAttemptFingerprint = '';
  function reportMatchFingerprint(products, notes) {
    return JSON.stringify([products.slice().sort(), notes.map(n=>[String(n.id),String(n.name||'')]).sort((a,b)=>a[0].localeCompare(b[0]))]);
  }
  async function matchReportProductsWithAI(force=false) {
    const report=currentReport();
    const notes=Array.isArray(progressData?.__notes)?progressData.__notes:[];
    if(!report || !report.rows.length || !notes.length || typeof supabaseClient==='undefined' || !supabaseClient?.functions) return;
    const products=[...new Set(report.rows.map(r=>String(r.product||'').trim()).filter(Boolean))].slice(0,120);
    const fingerprint=reportMatchFingerprint(products,notes);
    const cached=progressData.__tiktokReportAiMatches;
    if(!force && cached?.fingerprint===fingerprint) return;
    if(aiMatchInFlight || (!force && aiMatchAttemptFingerprint===fingerprint)) return;
    aiMatchInFlight=true; aiMatchAttemptFingerprint=fingerprint;
    const status=$('tiktok-report-ai-match-status');
    if(status) status.textContent='Gemini sedang mencocokkan nama produk dengan Catatan…';
    try {
      const response=await supabaseClient.functions.invoke('match-report-products',{body:{products,notes:notes.map(n=>({id:String(n.id),name:String(n.name||'')}))}});
      const data=response?.data;
      if(response?.error || !data?.ok || !Array.isArray(data.matches)) {
        const detail=data?.detail||data?.error||response?.error?.message||'Layanan AI belum tersedia.';
        throw new Error(detail);
      }
      const mapping={};
      data.matches.forEach(item=>{
        if(item?.product && item?.noteId && Number(item.confidence)>=0.86 &&
           notes.some(n=>String(n.id)===String(item.noteId))) mapping[item.product]=String(item.noteId);
      });
      progressData.__tiktokReportAiMatches={fingerprint,mapping,matchedAt:new Date().toISOString(),model:data.model||'Gemini'};
      if(typeof saveData==='function') await saveData();
      if(status) status.textContent='Pencocokan Gemini selesai · '+Object.keys(mapping).length+' nama produk terhubung ke Catatan.';
      render();
    } catch(error) {
      console.warn('Pencocokan nama produk dengan Gemini gagal:',error);
      if(status) status.textContent='AI belum bisa mencocokkan saat ini. Nama produk tetap ditampilkan dengan pencocokan otomatis lokal.';
    } finally { aiMatchInFlight=false; }
  }
  window.matchTikTokReportProducts=()=>matchReportProductsWithAI(true);
  let reportPeriod='day';
  let reportSpecificDate='';
  let reportYear=null;
  let reportShowPerformance = false;
  let reportContentFilter = '';
  let reportStatusFilter = '';
  let reportAiBusy = false;
  // Cache tanggal divalidasi dari isi kolom tanggal, bukan hanya identitas array.
  // Ini mencegah laporan tahunan memakai tanggal lama bila baris diperbarui in-place.
  let datedRowsCache = { rows: null, value: null };
  let reportIndexCache = { rows: null, signature: null, value: null };
  function reportIndexSignature(report, allRows) {
    // Include every normalized field used by aggregates/dates plus raw header names.
    // This catches edits made in-place to an existing rows array.
    return JSON.stringify([
      report.headers||[],
      allRows.map(r=>[
        r.orderId,r.product,r.status,r.quantity,r.gmv,r.finalEarnings,
        r.actualCommission,r.estimatedCommission,r.orderDate,
        Object.keys(r.raw||{}).sort()
      ])
    ]);
  }
  function getReportIndex(report, allRows) {
    const signature=reportIndexSignature(report,allRows);
    if(reportIndexCache.rows===allRows && reportIndexCache.signature===signature) return reportIndexCache.value;
    const datedRows=allRows.map(r=>({...r,_reportDate:parseReportDate(r.orderDate)}));
    const validDates=datedRows.filter(r=>r._reportDate);
    let latestDate=null; const yearsSet=new Set(); const byDate=new Map();
    const importedDates=[]; const sourceKeySet=new Set(report.headers||[]);
    const totals={uniqueOrders:new Set(),units:0,gmv:0,earnings:0,statuses:{paid:0,excluded:0,processing:0,waiting:0,other:0}};
    for(const r of datedRows){
      for(const k of Object.keys(r.raw||{})) sourceKeySet.add(k);
      totals.units+=Number(r.quantity)||0; totals.gmv+=Number(r.gmv)||0;
      if(r.orderId)totals.uniqueOrders.add(r.orderId);
      const state=statusGroup(r.status); totals.statuses[state]++;
      if(state==='paid') totals.earnings+=r.finalEarnings||r.actualCommission||r.estimatedCommission;
      const d=r._reportDate; if(!d)continue;
      importedDates.push(d); if(!latestDate||d>latestDate)latestDate=d; yearsSet.add(d.getFullYear());
      const k=dateKey(d); const item=byDate.get(k)||{orders:new Set(),rows:0,earnings:0};
      item.rows++; if(r.orderId)item.orders.add(r.orderId);
      if(state==='paid')item.earnings+=r.finalEarnings||r.actualCommission||r.estimatedCommission;
      byDate.set(k,item);
    }
    importedDates.sort((a,b)=>a-b);
    const sourceKeys=[...sourceKeySet].filter(k=>!/^__source/i.test(k));
    const value={datedRows,validDates,latestDate,years:[...yearsSet].sort((a,b)=>b-a),byDate,importedDates,sourceKeys,totals,
      latestLabel:latestDate?latestDate.toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric'}):'Tanggal pesanan tidak tersedia di file'};
    reportIndexCache={rows:allRows,signature,value}; datedRowsCache={rows:allRows,value:datedRows};
    return value;
  }
  let lastRenderedReportState = null;
  window.toggleTikTokReportPerformance = () => { reportShowPerformance = !reportShowPerformance; render(); };
  function parseReportDate(value) {
    const makeDate=(y,mo,day)=>{
      const d=new Date(y,mo-1,day);
      return d.getFullYear()===y&&d.getMonth()===mo-1&&d.getDate()===day?d:null;
    };
    if(value instanceof Date&&!isNaN(value))return new Date(value.getFullYear(),value.getMonth(),value.getDate());
    if(typeof value==='number'&&Number.isFinite(value)&&value>20000&&value<80000){
      const d=new Date(Date.UTC(1899,11,30)+Math.floor(value)*86400000);
      return new Date(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate());
    }
    const raw=String(value??'').trim();if(!raw)return null;
    if(/^\d{5}(?:\.\d+)?$/.test(raw)){const serial=Number(raw);if(serial>20000&&serial<80000)return parseReportDate(serial);}
    let m=raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ]|$)/);
    if(m)return makeDate(+m[1],+m[2],+m[3]);
    m=raw.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:\D|$)/);
    if(m){
      let a=+m[1],b=+m[2],y=+m[3];if(y<100)y+=2000;
      // Indonesia exports are day-first. If only the second component can be a day,
      // recognize US month-first exports instead of silently dropping the row.
      let day=a,month=b;
      if(a<=12&&b>12){month=a;day=b;}
      return makeDate(y,month,day);
    }
    // Localized month names commonly found in CSV exports.
    const monthNames={jan:1,january:1,januari:1,feb:2,february:2,februari:2,mar:3,march:3,maret:3,apr:4,april:4,may:5,mei:5,jun:6,june:6,juni:6,jul:7,july:7,juli:7,aug:8,august:8,agu:8,agustus:8,sep:9,september:9,oct:10,okt:10,october:10,oktober:10,nov:11,november:11,dec:12,des:12,december:12,desember:12};
    m=raw.toLowerCase().match(/^(\d{1,2})[\s-]+([a-z]+)[\s,-]+(\d{4})/i);
    if(m&&monthNames[m[2]])return makeDate(+m[3],monthNames[m[2]],+m[1]);
    m=raw.toLowerCase().match(/^([a-z]+)[\s-]+(\d{1,2})[\s,]+(\d{4})/i);
    if(m&&monthNames[m[1]])return makeDate(+m[3],monthNames[m[1]],+m[2]);
    const d=new Date(raw);return isNaN(d)?null:new Date(d.getFullYear(),d.getMonth(),d.getDate());
  }
  function reportDateISO(value){
    const d=parseReportDate(value);
    return d?dateKey(d):String(value??'').trim();
  }
  function dateKey(d){return d?d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'):'';}
  function latestImportLabel(report){
    // Label "Impor terbaru" menunjukkan tanggal pesanan paling akhir di dalam
    // file sumber, bukan tanggal/jam file diimpor ke aplikasi.
    let latest=null;
    for(const row of (Array.isArray(report?.rows)?report.rows:[])){
      const d=parseReportDate(row?.orderDate);
      if(d&&(!latest||d>latest))latest=d;
    }
    if(!latest)return 'Tanggal pesanan tidak tersedia di file';
    return latest.toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric'});
  }
  function setReportPeriod(period){reportPeriod=period;if(!reportSpecificDate){const d=parseReportDate(currentReport()?.rows?.slice().sort((a,b)=>String(b.orderDate).localeCompare(String(a.orderDate)))[0]?.orderDate)||new Date();reportSpecificDate=dateKey(d);}render();}
  function setReportSpecificDate(value){if(value){reportSpecificDate=value;reportPeriod='specific';}render();}
  function setReportDay(value){if(value){reportSpecificDate=value;reportPeriod='day';}render();}
  function setReportWeekAnchor(value){if(value){reportSpecificDate=value;reportPeriod='week';}render();}
  function setReportMonthValue(value){if(/^\d{4}-\d{2}$/.test(value)){reportSpecificDate=value+'-01';reportYear=Number(value.slice(0,4));reportPeriod='month';}render();}
  function setReportYear(value){const year=Number(value);if(Number.isInteger(year)&&year>=2000&&year<=2100){reportYear=year;reportPeriod='year';}render();}
  function setReportMonth(year,month){const y=Number(year),m=Number(month);if(Number.isInteger(y)&&y>=2000&&y<=2100&&Number.isInteger(m)&&m>=0&&m<=11){reportYear=y;reportSpecificDate=dateKey(new Date(y,m,1));reportPeriod='month';render();}}
  window.setTikTokReportPeriod=setReportPeriod;
  window.openAffiliateVideoReport = contentId => {
    reportContentFilter=String(contentId||'').trim();
    if(!reportContentFilter)return;
    if(typeof window.switchTab==='function')window.switchTab('reports');
    else if(typeof switchTab==='function')switchTab('reports');
  };
  window.clearAffiliateVideoReportFilter = () => { reportContentFilter=''; render(); };
  window.openTikTokReportStatus = key => { reportStatusFilter=String(key||''); render(); };
  window.closeTikTokReportStatus = () => { reportStatusFilter=''; render(); };
  window.setTikTokReportDate=setReportSpecificDate;
  window.setTikTokReportDay=setReportDay;
  window.setTikTokReportWeekAnchor=setReportWeekAnchor;
  window.setTikTokReportMonthValue=setReportMonthValue;
  window.setTikTokReportYear=setReportYear;
  window.setTikTokReportMonth=setReportMonth;
  window.filterTikTokReportProducts = value => { const query=norm(value); document.querySelectorAll('[data-report-product]').forEach(el=>{el.hidden=!!query&&!String(el.getAttribute('data-report-product')||'').includes(query);}); };
  function render() {
    const host=$('tiktok-report-content'); if(!host) return;
    const report=currentReport();
    if(!report || !report.rows.length) {
      lastRenderedReportState = null;
      host.innerHTML=`<div class="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
        <p class="text-sm font-semibold text-white">Belum ada laporan</p>
        <p class="mt-1 text-[11px] text-slate-400">Impor file CSV atau Excel TikTok untuk melihat hasil penjualan.</p>
      </div>`;
      return;
    }
    const allRows=report.rows;
    const notes=Array.isArray(progressData?.__notes)?progressData.__notes:[];
    const uniqueProductNames=[...new Set(allRows.map(r=>String(r.product||'').trim()).filter(Boolean))].slice(0,120);
    const matchFingerprint=reportMatchFingerprint(uniqueProductNames,notes);
    const aiMatchCache=progressData?.__tiktokReportAiMatches;
    const uploadLogs=Array.isArray(progressData?.__affiliateUploadCaptionLog)?progressData.__affiliateUploadCaptionLog:[];
    const renderState={rows:allRows,rowSignature:reportIndexSignature(report,allRows),matchFingerprint,period:reportPeriod,date:reportSpecificDate,year:reportYear,performance:reportShowPerformance,contentFilter:reportContentFilter,statusFilter:reportStatusFilter,aiCache:aiMatchCache,uploadLogs,length:uploadLogs.length,lastUpload:uploadLogs[uploadLogs.length-1],hostChildren:host.childElementCount};
    if(lastRenderedReportState && lastRenderedReportState.rows===renderState.rows &&
      lastRenderedReportState.rowSignature===renderState.rowSignature &&
      lastRenderedReportState.matchFingerprint===renderState.matchFingerprint &&
      lastRenderedReportState.period===renderState.period && lastRenderedReportState.date===renderState.date &&
      lastRenderedReportState.year===renderState.year && lastRenderedReportState.performance===renderState.performance &&
      lastRenderedReportState.statusFilter===renderState.statusFilter && lastRenderedReportState.contentFilter===renderState.contentFilter && lastRenderedReportState.aiCache===renderState.aiCache && lastRenderedReportState.uploadLogs===renderState.uploadLogs &&
      lastRenderedReportState.length===renderState.length && lastRenderedReportState.lastUpload===renderState.lastUpload &&
      lastRenderedReportState.hostChildren===renderState.hostChildren) return;
    if(notes.length && aiMatchCache?.fingerprint!==matchFingerprint) Promise.resolve().then(()=>matchReportProductsWithAI(false));
    const aiMapping=aiMatchCache?.fingerprint===matchFingerprint?(aiMatchCache.mapping||{}):{};
    const notesById=new Map(notes.map(note=>[String(note.id),note]));
    const matchedProductCache=new Map();
    const resolveProductNote=rawName=>{
      const name=String(rawName||'');
      if(matchedProductCache.has(name))return matchedProductCache.get(name);
      const mappedId=aiMapping[name];
      const matched=(mappedId&&notesById.get(String(mappedId)))||matchNoteName(name,notes)||null;
      matchedProductCache.set(name,matched);
      return matched;
    };
    const reportIndex=getReportIndex(report,allRows);
    const {datedRows,validDates,latestDate,years,byDate,importedDates,sourceKeys}=reportIndex;
    if(!reportSpecificDate && latestDate) reportSpecificDate=dateKey(latestDate);
    if(reportYear===null)reportYear=(latestDate||new Date()).getFullYear();
    if(!years.includes(reportYear)&&years.length)reportYear=years[0];
    // Ringkasan sebaran tanggal per bulan membantu membedakan bulan yang memang
    // tidak ada di data sumber dari tanggal yang salah terbaca/bergeser.
    const monthlyBuckets=Array.from({length:12},()=>({orders:new Set(),rows:0}));
    for(const r of validDates){const d=r._reportDate;if(d.getFullYear()!==reportYear)continue;const bucket=monthlyBuckets[d.getMonth()];bucket.rows++;if(r.orderId)bucket.orders.add(String(r.orderId).trim());}
    const monthlyCoverage=monthlyBuckets.map((b,month)=>({label:new Date(reportYear,month,1).toLocaleDateString('id-ID',{month:'short'}),orders:b.orders.size,rows:b.rows}));
    let from=null,to=null;
    const anchor=(parseReportDate(reportSpecificDate))||latestDate||new Date();
    if(reportPeriod==='day'){from=new Date(anchor);to=new Date(anchor);}
    else if(reportPeriod==='week'){to=new Date(anchor);from=new Date(anchor);from.setDate(from.getDate()-6);}
    else if(reportPeriod==='month'){from=new Date(anchor.getFullYear(),anchor.getMonth(),1);to=new Date(anchor.getFullYear(),anchor.getMonth()+1,0);}
    else if(reportPeriod==='year'){from=new Date(reportYear,0,1);to=new Date(reportYear,11,31);}
    else {const d=parseReportDate(reportSpecificDate)||anchor;from=d;to=d;}
    const fromKey=dateKey(from),toKey=dateKey(to);
    let rows=datedRows.filter(r=>r._reportDate && dateKey(r._reportDate)>=fromKey && dateKey(r._reportDate)<=toKey);
    if(!validDates.length) rows=allRows;
    if(reportContentFilter) rows=allRows.filter(r=>String(r.contentId||'').trim()===reportContentFilter);
    const dateFmt={day:'numeric',month:'long',year:'numeric'};
    const rangeLabel=reportContentFilter?'Semua tanggal · Content ID '+reportContentFilter:reportPeriod==='day'?anchor.toLocaleDateString('id-ID',{weekday:'long',...dateFmt}):reportPeriod==='week'?'7 hari · '+from.toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric'})+' – '+to.toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric'}):reportPeriod==='month'?anchor.toLocaleDateString('id-ID',{month:'long',year:'numeric'}):reportPeriod==='year'?'Tahun '+reportYear:anchor.toLocaleDateString('id-ID',{weekday:'long',...dateFmt});
    const monthStart = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const monthDays = new Date(anchor.getFullYear(), anchor.getMonth()+1, 0).getDate();
    const monthOffset = (monthStart.getDay()+6)%7;
    const monthLabel = monthStart.toLocaleDateString('id-ID',{month:'long',year:'numeric'});
        let calendarHtml='<section class="rounded-xl border border-slate-800 bg-slate-900/70 p-1.5"><div class="mb-1 flex items-center justify-between"><div><p class="text-[11px] font-bold text-white">Kalender performa</p><p class="text-[9px] text-slate-400">'+esc(monthLabel)+' · ketuk tanggal untuk melihat rinciannya</p></div><span class="rounded-lg bg-slate-800 px-2 py-1 text-[9px] text-slate-300">'+number(monthDays)+' hari</span></div><div class="grid grid-cols-7 gap-1 text-center">';
    ['Sen','Sel','Rab','Kam','Jum','Sab','Min'].forEach(d=>calendarHtml+='<span class="pb-1 text-[9px] font-semibold text-slate-500">'+d+'</span>');
    for(let i=0;i<monthOffset;i++)calendarHtml+='<span class="min-h-[28px]"></span>';
    for(let day=1;day<=monthDays;day++){const d=new Date(anchor.getFullYear(),anchor.getMonth(),day);const key=dateKey(d);const stat=byDate.get(key);const selected=reportPeriod==='specific'&&reportSpecificDate===key;const active=!!stat;const count=stat?stat.orders.size:0;const value=stat?stat.earnings:0;calendarHtml+='<button type="button" onclick="setTikTokReportDate(\''+key+'\')" class="min-w-0 min-h-[38px] rounded-md border px-1 py-0.5 text-left '+(selected?'border-orange-400 bg-orange-500/15':active?'border-slate-700 bg-slate-800/90':'border-slate-800/70 bg-slate-950/30')+'"><span class="block text-[10px] font-semibold '+(selected?'text-orange-200':'text-slate-300')+'">'+day+'</span><span class="mt-0.5 block text-[8px] '+(count?'text-emerald-300':'text-slate-600')+'">'+(count?number(count)+' order':'—')+'</span><span class="block truncate text-[7px] text-slate-500">'+(value?money(value).replace('Rp','Rp '):'')+'</span></button>';}
    calendarHtml+='</div><div class="mt-1 flex items-center gap-3 text-[8px] text-slate-500"><span>Ketuk kotak untuk pilih tanggal</span><span class="text-emerald-300">Ada pesanan</span></div></section>';
    const paid=rows.filter(r=>statusGroup(r.status)==='paid');
    const uniqueOrders=new Set(rows.map(r=>r.orderId).filter(Boolean));
    const earnings=paid.reduce((s,r)=>s+(r.finalEarnings||r.actualCommission||r.estimatedCommission),0);
        const sourceKeyObject=Object.fromEntries(sourceKeys.map(k=>[k,'']));
    const hasSourceField=field=>!!findKey(sourceKeyObject,aliases[field]||[],field);
    const sumField=field=>rows.reduce((sum,r)=>sum+(Number(r[field])||0),0);
    const financialFields=[
      ['estimatedCommission','Komisi estimasi'],
      ['actualCommission','Komisi aktual'],
      ['tax','Pajak komisi'],
      ['finalEarnings','Pendapatan final']
    ].filter(([field])=>hasSourceField(field));
    const units=rows.reduce((s,r)=>s+r.quantity,0);
    const gmv=rows.reduce((s,r)=>s+r.gmv,0);
    const contents=new Set(rows.map(r=>r.contentId).filter(Boolean));
    const statusOrderSets={paid:new Set(),excluded:new Set(),processing:new Set(),waiting:new Set(),other:new Set()};
    rows.forEach((r,i)=>statusOrderSets[statusGroup(r.status)].add(String(r.orderId||('row:'+i))));
    const counts=Object.fromEntries(Object.entries(statusOrderSets).map(([key,set])=>[key,set.size]));
    const products=new Map();
    for(const r of rows){
      const matched=resolveProductNote(r.product),displayName=matched?.name||r.product;
      const key=matched?('note:'+matched.id):(r.productId||r.product);
      const p=products.get(key)||{name:displayName,matched:!!matched,noteId:matched?String(matched.id):'',orders:new Set(),videos:new Map(),units:0,gmv:0,earnings:0,paidEarnings:0,estimatedCommission:0,actualCommission:0,tax:0,finalEarnings:0,productUrl:'',productId:''};
      if(!p.productUrl&&(r.productUrl||r.productId))p.productUrl=r.productUrl||productTikTokUrl(r.productId);
      if(!p.productId&&r.productId)p.productId=r.productId;
      if(r.orderId)p.orders.add(r.orderId);
      if(r.contentId){const videoUrl=contentTikTokUrl(r.contentId);if(videoUrl)p.videos.set(String(r.contentId),videoUrl);}
      p.units+=r.quantity;
      p.gmv+=r.gmv;
      // Show commission available in the export; estimated commission is used
      // when actual/final earnings have not been populated yet.
      p.estimatedCommission+=r.estimatedCommission;
      p.actualCommission+=r.actualCommission;
      p.tax+=r.tax;
      p.finalEarnings+=r.finalEarnings;
      p.earnings+=r.finalEarnings||r.actualCommission||r.estimatedCommission;
      if(statusGroup(r.status)==='paid')p.paidEarnings+=r.finalEarnings||r.actualCommission||r.estimatedCommission;
      products.set(key,p);
    }
    const productRows=[...products.values()].sort((a,b)=>b.earnings-a.earnings);
    // Ranking video dihitung langsung dari Content ID pada setiap baris pesanan.
    // Pesanan unik dihitung dengan Set agar beberapa SKU/baris order tidak menggandakan jumlah order.
    const videoStats=new Map();
    for(const r of rows){
      if(!r.contentId)continue;
      const id=String(r.contentId).trim();if(!id)continue;
      const item=videoStats.get(id)||{id,url:contentTikTokUrl(id),orders:new Set(),products:new Set(),units:0,gmv:0,earnings:0,paidEarnings:0,rows:0};
      if(r.orderId)item.orders.add(r.orderId);
      if(r.product)item.products.add(r.product);
      item.units+=r.quantity;item.gmv+=r.gmv;item.rows++;
      const commission=r.finalEarnings||r.actualCommission||r.estimatedCommission;
      item.earnings+=commission;
      if(statusGroup(r.status)==='paid')item.paidEarnings+=commission;
      videoStats.set(id,item);
    }
    const videoRows=[...videoStats.values()].sort((a,b)=>b.orders.size-a.orders.size||b.paidEarnings-a.paidEarnings||b.units-a.units);
    const scheduleLogs=Array.isArray(progressData?.__affiliateUploadCaptionLog)?progressData.__affiliateUploadCaptionLog:[];
    videoRows.forEach(video=>{
      const linked=productRows.filter(product=>product.noteId&&product.videos.has(video.id));
      const noteIds=[...new Set(linked.map(product=>String(product.noteId)))];
      const logs=scheduleLogs.filter(log=>noteIds.includes(String(log.noteId)));
      const relatedVideoIds=new Set(productRows.filter(product=>noteIds.includes(String(product.noteId))).flatMap(product=>[...product.videos.keys()]));
      if(noteIds.length===1&&relatedVideoIds.size===1&&logs.length===1){
        const log=logs[0]; video.scheduleLabel=String(log.dateKey||'')+' '+String(log.time||'')+' WIB';
      }else if(logs.length){
        video.scheduleLabel=logs.length+' slot Jadwal produk ini · belum bisa dipastikan per video';
      }else video.scheduleLabel='Belum terhubung ke Jadwal';
    });
    const rowsWithContent=rows.filter(r=>String(r.contentId||'').trim()).length;
    const rowsWithoutContent=rows.length-rowsWithContent;
    const previousFrom=new Date(from);previousFrom.setDate(previousFrom.getDate()-(Math.round((to-from)/86400000)+1));
    const previousTo=new Date(from);previousTo.setDate(previousTo.getDate()-1);
    const previousFromKey=dateKey(previousFrom),previousToKey=dateKey(previousTo);
    const previousRows=datedRows.filter(r=>r._reportDate&&dateKey(r._reportDate)>=previousFromKey&&dateKey(r._reportDate)<=previousToKey);
    const trendMap=new Map();
    const scheduleForAI=Array.isArray(progressData?.__affiliateUploadCaptionLog)?progressData.__affiliateUploadCaptionLog:[];
    const scheduleCountByNote=new Map();
    scheduleForAI.forEach(log=>{const id=String(log.noteId||'');if(id)scheduleCountByNote.set(id,(scheduleCountByNote.get(id)||0)+1);});
    datedRows.forEach(row=>{
      const rawName=String(row.product||'').trim();if(!rawName)return;
      const matched=resolveProductNote(rawName);
      const key=matched?'note:'+matched.id:(row.productId?'id:'+row.productId:'name:'+norm(rawName));
      const item=trendMap.get(key)||{name:matched?.name||rawName,noteId:matched?String(matched.id):'',currentOrders:new Set(),previousOrders:new Set(),currentUnits:0,previousUnits:0,currentGmv:0,previousGmv:0,currentEarnings:0,previousEarnings:0,firstSeen:null,lastSeen:null,videoIds:new Set(),currentRows:0,previousRows:0};
      const d=row._reportDate;if(d){if(!item.firstSeen||d<item.firstSeen)item.firstSeen=d;if(!item.lastSeen||d>item.lastSeen)item.lastSeen=d;}
      if(row.contentId)item.videoIds.add(String(row.contentId));
      const isCurrent=d&&dateKey(d)>=fromKey&&dateKey(d)<=toKey;const isPrevious=d&&dateKey(d)>=previousFromKey&&dateKey(d)<=previousToKey;
      if(isCurrent){if(row.orderId)item.currentOrders.add(String(row.orderId));item.currentUnits+=row.quantity;item.currentGmv+=row.gmv;item.currentEarnings+=row.finalEarnings||row.actualCommission||row.estimatedCommission;item.currentRows++;}
      else if(isPrevious){if(row.orderId)item.previousOrders.add(String(row.orderId));item.previousUnits+=row.quantity;item.previousGmv+=row.gmv;item.previousEarnings+=row.finalEarnings||row.actualCommission||row.estimatedCommission;item.previousRows++;}
      trendMap.set(key,item);
    });
    const trendProducts=[...trendMap.values()].map(p=>({name:p.name,noteId:p.noteId,firstSeen:p.firstSeen?dateKey(p.firstSeen):'',lastSeen:p.lastSeen?dateKey(p.lastSeen):'',currentOrders:p.currentOrders.size,previousOrders:p.previousOrders.size,currentUnits:p.currentUnits,previousUnits:p.previousUnits,currentGmv:p.currentGmv,previousGmv:p.previousGmv,currentEarnings:p.currentEarnings,previousEarnings:p.previousEarnings,videoCount:p.videoIds.size,currentRows:p.currentRows,previousRows:p.previousRows,scheduleUploadSlots:p.noteId?(scheduleCountByNote.get(p.noteId)||0):0})).sort((a,b)=>(b.currentEarnings+b.previousEarnings)-(a.currentEarnings+a.previousEarnings)||(b.currentOrders+b.previousOrders)-(a.currentOrders+a.previousOrders)).slice(0,80);
    // Keputusan laku/tidak laku selalu memakai seluruh riwayat impor, terlepas dari filter tanggal layar.
    const lifetimeMap=new Map();
    datedRows.forEach(row=>{
      const rawName=String(row.product||'').trim();if(!rawName)return;
      const matched=resolveProductNote(rawName);
      const key=matched?'note:'+matched.id:(row.productId?'id:'+row.productId:'name:'+norm(rawName));
      const item=lifetimeMap.get(key)||{name:matched?.name||rawName,noteId:matched?String(matched.id):'',orders:new Set(),paidOrders:new Set(),units:0,paidUnits:0,gmv:0,earnings:0,videoIds:new Set(),rows:0,firstSeen:null,lastSeen:null};
      if(row.orderId)item.orders.add(String(row.orderId));
      if(statusGroup(row.status)==='paid'){if(row.orderId)item.paidOrders.add(String(row.orderId));item.paidUnits+=row.quantity;}
      item.units+=row.quantity;item.gmv+=row.gmv;item.earnings+=row.finalEarnings||row.actualCommission||row.estimatedCommission;item.rows++;
      if(row.contentId)item.videoIds.add(String(row.contentId));
      const d=row._reportDate;if(d){if(!item.firstSeen||d<item.firstSeen)item.firstSeen=d;if(!item.lastSeen||d>item.lastSeen)item.lastSeen=d;}
      lifetimeMap.set(key,item);
    });
    const lifetimeProducts=[...lifetimeMap.values()].map(p=>({
      name:p.name,noteId:p.noteId,firstSeen:p.firstSeen?dateKey(p.firstSeen):'',lastSeen:p.lastSeen?dateKey(p.lastSeen):'',
      lifetimeOrders:p.orders.size,lifetimePaidOrders:p.paidOrders.size,lifetimeUnits:p.units,lifetimePaidUnits:p.paidUnits,
      lifetimeGmv:p.gmv,lifetimeEarnings:p.earnings,lifetimeVideoCount:p.videoIds.size,lifetimeRows:p.rows,
      currentOrders:0,previousOrders:0,currentUnits:0,previousUnits:0,currentGmv:0,previousGmv:0,currentEarnings:0,previousEarnings:0,
      videoCount:p.videoIds.size,scheduleUploadSlots:p.noteId?(scheduleCountByNote.get(p.noteId)||0):0
    })).sort((a,b)=>b.lifetimePaidOrders-a.lifetimePaidOrders||b.lifetimeEarnings-a.lifetimeEarnings||b.lifetimeOrders-a.lifetimeOrders).slice(0,80);
    const lifetimeNoteIds=new Set(lifetimeProducts.map(p=>p.noteId).filter(Boolean));
    const captionSamples=scheduleForAI.filter(log=>lifetimeNoteIds.has(String(log.noteId))&&log.caption&&['tiktok','shopee'].includes(String(log.platform||'').toLowerCase()))
      .sort((a,b)=>String(b.uploadedAt||b.copiedAt||'').localeCompare(String(a.uploadedAt||a.copiedAt||'')))
      .slice(0,90).map(log=>({dateKey:String(log.dateKey||''),time:String(log.time||''),platform:String(log.platform||'').toLowerCase(),caption:String(log.caption||'').slice(0,2400),variationIndex:Number.isInteger(log.variationIndex)?log.variationIndex:null}));
        const aiInput={period:'sepanjang masa berdasarkan seluruh laporan yang diimpor; tren periode terpilih: '+rangeLabel+' ('+fromKey+' s.d. '+toKey+')',previousPeriod:previousFromKey+' s.d. '+previousToKey,previousPeriodAvailable:!!(importedDates.length&&importedDates[0]<=previousTo&&importedDates[importedDates.length-1]>=previousFrom),importedCoverage:importedDates.length?{from:dateKey(importedDates[0]),to:dateKey(importedDates[importedDates.length-1])}:null,totals:{rows:allRows.length,uniqueOrders:new Set(allRows.map(r=>r.orderId).filter(Boolean)).size,units:allRows.reduce((s,r)=>s+r.quantity,0),gmv:allRows.reduce((s,r)=>s+r.gmv,0),earnings:datedRows.filter(r=>statusGroup(r.status)==='paid').reduce((s,r)=>s+(r.finalEarnings||r.actualCommission||r.estimatedCommission),0)},statuses:{paid:allRows.filter(r=>statusGroup(r.status)==='paid').length,processing:allRows.filter(r=>statusGroup(r.status)==='processing').length,waiting:allRows.filter(r=>statusGroup(r.status)==='waiting').length,excluded:allRows.filter(r=>statusGroup(r.status)==='excluded').length,other:allRows.filter(r=>statusGroup(r.status)==='other').length},products:lifetimeProducts,periodProducts:trendProducts,captionSamples};
    const aiFingerprint=JSON.stringify(aiInput);
    const aiCache=progressData?.__tiktokReportAiAnalysis;
    const aiReady=aiCache?.fingerprint===aiFingerprint;
    window.runTikTokReportAI=async()=>{
      if(reportAiBusy)return;
      if(typeof supabaseClient==='undefined'||!supabaseClient?.functions){alert('Layanan AI belum terhubung.');return;}
      reportAiBusy=true;render();
      try{const result=await supabaseClient.functions.invoke('analyze-tiktok-report',{body:aiInput});const data=result?.data;if(result?.error||!data?.ok||!data?.analysis)throw new Error(data?.detail||data?.error||result?.error?.message||'Analisis AI tidak berhasil.');
        delete window.__tiktokReportAiError;
        progressData.__tiktokReportAiAnalysis={fingerprint:aiFingerprint,analysis:data.analysis,model:data.model||'Gemini',generatedAt:data.generatedAt||new Date().toISOString()};
        if(typeof saveData==='function')await saveData();
      }catch(error){console.warn('Analisa laporan Gemini gagal:',error);window.__tiktokReportAiError=String(error?.message||error).slice(0,220);}
      finally{reportAiBusy=false;render();}
    };
    const aiCurrent=aiReady?aiCache.analysis:null;
    const aiTypeClass=t=>t==='positive'?'border-emerald-800/70 bg-emerald-950/20':t==='warning'?'border-amber-800/70 bg-amber-950/20':'border-slate-700 bg-slate-800/50';
    const aiPanelHtml='<section class="rounded-2xl border border-violet-800/50 bg-violet-950/20 p-3"><div class="flex items-center justify-between gap-2"><div><p class="text-xs font-bold text-white">Analisa AI · Gemini</p><p class="mt-0.5 text-[9px] text-slate-400">Membaca data periode terpilih, bukan menebak metrik yang tidak ada.</p></div><button type="button" onclick="runTikTokReportAI()" '+(reportAiBusy?'disabled':'')+' class="shrink-0 rounded-lg bg-violet-600 px-3 py-2 text-[10px] font-semibold text-white disabled:opacity-50">'+(reportAiBusy?'Menganalisis…':aiReady?'Analisa ulang':'Analisa data')+'</button></div>'+(window.__tiktokReportAiError?'<p class="mt-2 rounded-lg bg-rose-950/40 p-2 text-[10px] text-rose-300">'+esc(window.__tiktokReportAiError)+'</p>':'')+(aiCurrent?'<div class="mt-3 border-t border-violet-800/40 pt-3"><p class="text-sm font-bold text-violet-100">'+esc(aiCurrent.headline||'Ringkasan analisis')+'</p><p class="mt-1 text-[11px] leading-relaxed text-slate-300">'+esc(aiCurrent.summary||'')+'</p><div class="mt-3 space-y-2">'+(aiCurrent.findings||[]).map(f=>'<div class="rounded-lg border p-2 '+aiTypeClass(f.type)+'"><p class="text-[10px] font-semibold text-white">'+esc(f.title)+'</p><p class="mt-0.5 text-[10px] leading-relaxed text-slate-300">'+esc(f.detail)+'</p></div>').join('')+'</div>'+(aiCurrent.actions?.length?'<p class="mt-3 text-[10px] font-semibold text-violet-200">Prioritas tindakan</p><ol class="mt-1 list-decimal space-y-1 pl-4 text-[10px] leading-relaxed text-slate-300">'+aiCurrent.actions.map(a=>'<li>'+esc(a)+'</li>').join('')+'</ol>':'')+(aiCurrent.topProducts?.length?'<div class="mt-3 border-t border-violet-800/40 pt-2"><p class="text-[10px] font-semibold text-violet-200">Produk yang perlu diperhatikan</p>' + aiCurrent.topProducts.map(p=>'<div class="mt-2"><p class="text-[10px] font-semibold text-white">'+esc(p.name)+'</p><p class="text-[10px] text-slate-400">'+esc(p.reason)+'</p>'+(p.action?'<p class="text-[10px] text-emerald-300">Aksi: '+esc(p.action)+'</p>':'')+'</div>').join('')+'</div>':'')+(aiCurrent.dataLimitations?.length?'<p class="mt-2 text-[9px] text-amber-300">Batas data: '+aiCurrent.dataLimitations.map(esc).join(' · ')+'</p>':'')+(aiCurrent.opportunities?.length?'<div class="mt-3 border-t border-violet-800/40 pt-2"><p class="mb-2 text-[10px] font-bold text-violet-200">Peta peluang produk</p><div class="grid grid-cols-1 gap-2">'+aiCurrent.opportunities.map(o=>{const labels={potential:'Potensial',new_potential:'Produk baru potensial',gas_lagi:'Bisa digas lagi',test_small:'Uji kecil dulu',hold:'Tahan dulu',stop:'Prioritas rendah'};const colors={potential:'border-emerald-800/70 bg-emerald-950/20',new_potential:'border-sky-800/70 bg-sky-950/20',gas_lagi:'border-amber-800/70 bg-amber-950/20',test_small:'border-slate-700 bg-slate-800/50',hold:'border-slate-700 bg-slate-900/50',stop:'border-rose-900/50 bg-rose-950/10'};return '<div class="rounded-lg border p-2 '+(colors[o.category]||colors.test_small)+'"><div class="flex items-start justify-between gap-2"><div><span class="text-[9px] font-semibold text-violet-200">'+esc(labels[o.category]||'Evaluasi')+'</span><p class="mt-0.5 text-[10px] font-semibold text-white">'+esc(o.name)+'</p></div><span class="shrink-0 text-[9px] text-slate-400">'+(Number.isFinite(Number(o.confidence))?Math.max(0,Math.min(100,Number(o.confidence)))+'%':'')+'</span></div><p class="mt-1 text-[9px] leading-relaxed text-slate-300">'+esc(o.evidence||'')+'</p><p class="mt-1 text-[9px] font-medium text-emerald-300">Langkah: '+esc(o.nextStep||'')+'</p></div>';}).join('')+'</div></div>':'')+'<p class="mt-2 text-[9px] text-slate-500">'+esc(aiCache.model||'Gemini')+' · '+esc(aiCache.generatedAt||'')+'</p></div>':'<p class="mt-3 rounded-lg border border-dashed border-violet-800/50 p-3 text-[10px] leading-relaxed text-slate-400">Belum dianalisis. Tekan “Analisa data” untuk mendapat temuan produk, masalah status pesanan, dan langkah berikutnya. Analisis memakai data yang tersedia pada periode ini.</p>')+'</section>';
    // Batasi jumlah elemen detail yang dibuat sekaligus agar WebView Android tidak kehabisan memori.
    // Seluruh baris tetap tersimpan dan tetap dipakai untuk perhitungan serta ekspor.
    const buildSourceDetailHtml = () => {
    const visibleSourceRows = allRows.slice(0, 20);
    return `<section class="rounded-2xl border border-slate-800 bg-slate-900/60 p-2"><div class="mb-2 flex items-center justify-between gap-2"><div><p class="text-[11px] font-semibold text-white">Data pesanan asli</p><p class="text-[10px] text-slate-400">${number(allRows.length)} pesanan · menampilkan ${number(visibleSourceRows.length)} pertama · ${number(sourceKeys.length)} informasi per pesanan</p></div><span class="rounded-full bg-sky-500/10 px-2 py-1 text-[9px] font-medium text-sky-300">Data lengkap tersimpan</span></div><div class="space-y-1">${visibleSourceRows.map((r,i)=>{const product=String(r.product||r.raw?.[sourceKeys.find(h=>norm(h)===norm('Product Name'))]||'Pesanan tanpa nama');const state=statusGroup(r.status);const stateLabel=state==='paid'?'Selesai':state==='excluded'?'Batal / retur':state==='processing'?'Diproses':state==='waiting'?'Menunggu':r.status||'Lainnya';const stateClass=state==='paid'?'text-emerald-300 bg-emerald-500/10':state==='excluded'?'text-rose-300 bg-rose-500/10':state==='processing'?'text-amber-300 bg-amber-500/10':'text-sky-300 bg-sky-500/10';const summaryKeys=sourceKeys.filter(h=>{const n=norm(h);return /order id|id pesanan|product name|nama produk|order date|tanggal pesanan|order status|status pesanan|quantity|qty|gmv|commission|komisi|earnings|pendapatan|tax|pajak|content id|id konten|video id|id video/.test(n);});const detailKeys=sourceKeys.filter(h=>!summaryKeys.includes(h)&&!(/product id|id produk|product identifier|content id|id konten|video id|id video|content identifier/.test(norm(h))));const cell=(h)=>{const value=r.raw?.[h];return value===undefined||value===null||String(value)===''?'—':String(value);};const cellHtml=(h)=>{const value=cell(h);const n=norm(h);if(/content id|id konten|video id|id video|content identifier/.test(n)){const url=contentTikTokUrl(value);if(url)return '<button type="button" class="font-semibold text-sky-300 underline decoration-sky-500/40" data-tiktok-open="'+esc(url)+'" title="Buka konten di aplikasi TikTok">'+esc(value)+' ↗</button>';}if(/product id|id produk|product identifier/.test(n)){const url=productTikTokUrl(value);if(url)return '<button type="button" class="font-semibold text-sky-300 underline decoration-sky-500/40" data-tiktok-open="'+esc(url)+'" title="Buka produk di aplikasi TikTok">'+esc(value)+' ↗</button>';}return esc(value);};return `<details class="group rounded-lg border border-slate-800 bg-slate-950/60 px-2 py-1.5"><summary class="flex cursor-pointer list-none items-center gap-1.5"><span class="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-slate-800 text-[9px] text-slate-400">${i+1}</span><span class="min-w-0 flex-1"><span class="block truncate text-[10px] font-semibold text-white">${esc(product)}</span><span class="block truncate text-[8px] text-slate-500">${esc(r.orderDate||'Tanggal tidak tersedia')} · ${number(r.quantity)} unit</span></span><span class="shrink-0 rounded px-1.5 py-0.5 text-[8px] ${stateClass}">${esc(stateLabel)}</span><span class="text-[9px] text-slate-500">⌄</span></summary>${(()=>{const contentUrl=contentTikTokUrl(r.contentId);const productUrl=r.productUrl||productTikTokUrl(r.productId);return contentUrl||productUrl?'<div class="mt-1.5 flex flex-wrap gap-1">'+(contentUrl?'<button type="button" class="rounded border border-sky-800/60 bg-sky-500/10 px-2 py-1 text-[9px] font-semibold text-sky-300" data-tiktok-open="'+esc(contentUrl)+'">▶ Konten ↗</button>'+'<button type="button" class="rounded border border-slate-700 px-2 py-1 text-[9px] text-slate-400" data-tiktok-browser="'+esc(contentUrl)+'">Web</button>':'')+(productUrl?'<button type="button" class="rounded border border-emerald-800/60 bg-emerald-500/10 px-2 py-1 text-[9px] font-semibold text-emerald-300" data-tiktok-open="'+esc(productUrl)+'">▣ Produk ↗</button>'+'<button type="button" class="rounded border border-slate-700 px-2 py-1 text-[9px] text-slate-400" data-tiktok-browser="'+esc(productUrl)+'">Web</button>':'')+'</div>':'';})()}<div class="mt-2 grid grid-cols-2 gap-1">${summaryKeys.filter(h=>!(/content id|id konten|video id|id video|content identifier/.test(norm(h)))).map(h=>`<div class="min-w-0 rounded bg-slate-900 px-1.5 py-1"><p class="text-[8px] text-slate-500">${esc(h)}</p><p class="break-words text-[9px] text-slate-200">${cellHtml(h)}</p></div>`).join('')}</div><details class="mt-1.5 rounded border border-slate-800 px-1.5 py-1"><summary class="cursor-pointer text-[9px] text-sky-300">Lihat ${number(detailKeys.length)} kolom lainnya</summary><div class="mt-1 grid grid-cols-2 gap-x-2 gap-y-1">${detailKeys.map(h=>`<div class="min-w-0 border-b border-slate-800/70 py-1"><p class="text-[8px] text-slate-500">${esc(h)}</p><p class="break-words text-[9px] text-slate-200">${cellHtml(h)}</p></div>`).join('')||'<p class="text-[9px] text-slate-500">Tidak ada kolom tambahan.</p>'}</div></details></details>`;}).join('')}</div></section>`;
    };
    window.__buildTikTokReportSourceDetails = buildSourceDetailHtml;
    const metric=(label,value,sub,accent='text-white')=>`<div class="min-w-0 rounded-xl border border-slate-800 bg-slate-900/80 p-3"><p class="text-[10px] text-slate-400">${label}</p><p class="mt-1 break-words text-base font-bold tabular-nums ${accent}">${value}</p><p class="mt-0.5 text-[9px] text-slate-500">${sub}</p></div>`;
    const status=(key,label,n,cls)=>`<button type="button" onclick="openTikTokReportStatus('${key}')" class="rounded-lg bg-slate-800 px-2 py-1 text-[10px] ${cls} underline-offset-2 active:bg-slate-700">${label} <b class="text-white">${number(n)}</b></button>`;
    host.innerHTML=`
      ${reportContentFilter?'<div class="flex items-center justify-between gap-2 rounded-lg border border-sky-800/60 bg-sky-950/30 px-2 py-1.5"><span class="min-w-0 truncate text-[10px] text-sky-200">Filter video · Content ID '+esc(reportContentFilter)+' · seluruh tanggal</span><button type="button" onclick="clearAffiliateVideoReportFilter()" class="shrink-0 rounded bg-slate-800 px-2 py-1 text-[9px] text-white">Hapus filter</button></div>':''}
      <section class="rounded-xl border border-slate-800 bg-slate-900/70 px-2 py-1.5">
        <div class="flex items-center justify-between gap-2"><div class="min-w-0"><p class="text-[11px] font-semibold text-white">Performa · ${rangeLabel}</p><p class="text-[9px] text-slate-500">${number(rows.length)} baris · ${number(uniqueOrders.size)} pesanan</p><p class="mt-0.5 text-[9px] text-sky-300">Impor terbaru: ${esc(latestImportLabel(report))}</p></div><button type="button" onclick="exportTikTokReportCsv()" class="rounded-md bg-slate-800 px-2 py-1 text-[9px] font-semibold text-slate-300">Ekspor</button></div>
        <div class="mt-1.5 flex items-center gap-1">
          <button type="button" onclick="setTikTokReportPeriod('day')" class="rounded-md px-2.5 py-1 text-[9px] font-semibold ${reportPeriod==='day'?'bg-orange-500 text-white':'bg-slate-800 text-slate-300'}">Hari</button>
          <button type="button" onclick="setTikTokReportPeriod('week')" class="rounded-md px-2.5 py-1 text-[9px] font-semibold ${reportPeriod==='week'?'bg-orange-500 text-white':'bg-slate-800 text-slate-300'}">Minggu</button>
          <button type="button" onclick="setTikTokReportPeriod('month')" class="rounded-md px-2.5 py-1 text-[9px] font-semibold ${reportPeriod==='month'?'bg-orange-500 text-white':'bg-slate-800 text-slate-300'}">Bulan</button>
          <button type="button" onclick="setTikTokReportPeriod('year')" class="rounded-md px-2.5 py-1 text-[9px] font-semibold ${reportPeriod==='year'?'bg-orange-500 text-white':'bg-slate-800 text-slate-300'}">Tahun</button>
          <span class="flex-1"></span>
          ${reportPeriod==='year'?'<label for="tiktok-report-year" class="text-[8px] text-slate-500">Tahun</label><select id="tiktok-report-year" onchange="setTikTokReportYear(this.value)" class="max-w-[88px] rounded-md border border-slate-700 bg-slate-800 px-1.5 py-1 text-[9px] text-white">'+years.map(y=>'<option value="'+y+'" '+(y===reportYear?'selected':'')+'>'+y+'</option>').join('')+'</select>':reportPeriod==='month'?'<label for="tiktok-report-month" class="text-[8px] text-slate-500">Bulan</label><input id="tiktok-report-month" type="month" value="'+esc(reportSpecificDate.slice(0,7))+'" onchange="setTikTokReportMonthValue(this.value)" class="w-[132px] min-w-0 rounded-md border border-slate-700 bg-slate-800 px-1.5 py-1 text-[9px] text-white" aria-label="Pilih bulan laporan">':'<label for="tiktok-report-date" class="text-[8px] text-slate-500">'+(reportPeriod==='week'?'Akhir minggu':'Tanggal')+'</label><input id="tiktok-report-date" type="date" value="'+esc(reportSpecificDate)+'" onchange="'+(reportPeriod==='week'?'setTikTokReportWeekAnchor':'setTikTokReportDay')+'(this.value)" class="w-[112px] min-w-0 rounded-md border border-slate-700 bg-slate-800 px-1.5 py-1 text-[9px] text-white" aria-label="Pilih tanggal laporan">'}
        </div>
        <div class="mt-1.5 flex items-center justify-between gap-2"><div class="min-w-0"><span class="text-[9px] text-slate-400">Pendapatan</span> <b class="text-[12px] font-bold tabular-nums text-emerald-300">${money(earnings)}</b><span class="ml-1 text-[8px] text-slate-500">· ${number(units)} unit</span></div><button type="button" onclick="toggleTikTokReportPerformance()" class="shrink-0 text-[9px] font-semibold text-sky-300">${reportShowPerformance?'Tutup detail':'Detail performa'} ${reportShowPerformance?'−':'+'}</button></div>
        ${reportShowPerformance?'<div class="mt-1.5 grid grid-cols-2 gap-1">'+metric('GMV',money(gmv),'Nilai transaksi')+metric('Pesanan selesai',number(counts.paid),number(rows.length?Math.round(counts.paid/rows.length*100):0)+'% dari baris','text-emerald-300')+metric('Produk terjual',number(productRows.length),'Produk unik')+financialFields.map(([field,label])=>metric(label,money(sumField(field)),'Total sesuai kolom ekspor',field==='finalEarnings'?'text-emerald-300':'text-sky-300')).join('')+'</div>':''}
      </section>
      ${reportPeriod==='year'?'<section class="rounded-xl border border-slate-800 bg-slate-900/50 p-2"><p class="mb-1 text-[10px] font-semibold text-slate-300">Riwayat bulanan · '+reportYear+' <span class="font-normal text-slate-500">· ketuk bulan untuk rincian</span></p><div class="grid grid-cols-3 gap-1">'+Array.from({length:12},(_,i)=>{const monthRows=datedRows.filter(r=>r._reportDate&&r._reportDate.getFullYear()===reportYear&&r._reportDate.getMonth()===i);const orders=new Set(monthRows.map(r=>r.orderId).filter(Boolean));const paidRows=monthRows.filter(r=>statusGroup(r.status)==='paid');const gmvMonth=monthRows.reduce((n,r)=>n+(Number(r.gmv)||0),0);const earningsMonth=paidRows.reduce((n,r)=>n+(r.finalEarnings||r.actualCommission||r.estimatedCommission),0);const unitsMonth=monthRows.reduce((n,r)=>n+(Number(r.quantity)||0),0);const hasData=monthRows.length>0;return '<button type="button" onclick="setTikTokReportMonth('+reportYear+','+i+')" class="min-w-0 rounded-lg border '+(hasData?'border-slate-700 bg-slate-950/70':'border-slate-800/70 bg-slate-950/30')+' p-2 text-left"><span class="block text-[9px] text-slate-400">'+new Date(reportYear,i,1).toLocaleDateString('id-ID',{month:'short'})+'</span><b class="block text-[10px] text-white">'+number(orders.size)+' order · '+number(unitsMonth)+' unit</b><span class="mt-0.5 block truncate text-[9px] font-semibold text-sky-300">GMV '+money(gmvMonth)+'</span><span class="block truncate text-[8px] text-emerald-300">Komisi '+money(earningsMonth)+'</span></button>';}).join('')+'</div></section>':'<details class="rounded-xl border border-slate-800 bg-slate-900/50 px-2 py-1.5"><summary class="cursor-pointer text-[10px] font-semibold text-slate-300">Kalender · '+esc(monthLabel)+' ('+number(monthDays)+' hari)</summary><div class="mt-1">'+calendarHtml+'</div></details>'}
      </section>
      <section class="rounded-xl border border-slate-800 bg-slate-900/60 p-2">
        <div class="mb-1.5 flex items-center justify-between gap-2"><div><p class="text-xs font-semibold text-white">Produk & link konten</p><p id="tiktok-report-ai-match-status" class="mt-0.5 text-[9px] text-slate-500">${aiMatchCache?.fingerprint===matchFingerprint?'Pencocokan Gemini tersimpan':'Nama produk akan dicocokkan dengan Catatan'}</p></div><div class="flex items-center gap-2"><span class="text-[10px] text-slate-500">${number(productRows.length)} produk</span><button type="button" onclick="matchTikTokReportProducts()" class="rounded-md bg-slate-800 px-2 py-1 text-[9px] text-sky-300">Cocokkan AI</button></div></div>
        <input type="search" aria-label="Cari produk laporan" placeholder="Cari nama produk…" oninput="filterTikTokReportProducts(this.value)" class="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-[10px] text-white"><div class="divide-y divide-slate-800">${productRows.map((p,i)=>`<div data-report-product="${esc(norm(p.name))}" class="flex items-center gap-1.5 py-1.5"><span class="w-5 shrink-0 text-[10px] text-slate-500">${i+1}.</span><div class="min-w-0 flex-1"><p class="break-words text-[10px] font-semibold ${p.productUrl?'text-sky-300':''}">${p.productUrl?`<button type="button" data-tiktok-open="${esc(p.productUrl)}" title="Buka produk di aplikasi TikTok" class="text-left">${esc(p.name)} ↗</button><button type="button" data-tiktok-browser="${esc(p.productUrl)}" class="ml-1 text-[9px] text-slate-500 underline" title="Buka produk lewat browser">Web</button>`:esc(p.name)}</p><p class="mt-0.5 text-[8px] text-slate-500">${number(p.units)} terjual · ${number(p.orders.size)} pesanan · ${number(p.videos.size)} video${p.matched?' · Catatan':''}${financialFields.map(([field,label])=>' · '+label+': '+money(p[field])).join('')}</p><div class="mt-1 flex flex-wrap gap-1">${[...p.videos.entries()].map(([id,url],vi)=>`<button type="button" data-tiktok-open="${esc(url)}" class="rounded border border-sky-800/60 bg-sky-500/10 px-1.5 py-0.5 text-[9px] font-semibold text-sky-300">Video ${vi+1} ↗</button><button type="button" data-tiktok-browser="${esc(url)}" class="rounded border border-slate-700 px-1.5 py-0.5 text-[8px] text-slate-400">Web</button>`).join('')}</div></div><span class="shrink-0 text-right text-[9px] font-semibold text-emerald-300">${money(p.earnings)}</span></div>`).join('')}</div>
      </section>
      <section class="rounded-xl border border-slate-800 bg-slate-900/60 p-2">
        <div class="mb-1.5 flex items-center justify-between"><p class="text-[11px] font-semibold text-white">Status pesanan</p><span class="text-[10px] text-slate-500">${number(rows.length)} data</span></div>
        <div class="flex flex-wrap gap-1.5">${status('paid','Selesai',counts.paid,'text-emerald-300')}${status('processing','Diproses',counts.processing,'text-amber-300')}${status('waiting','Menunggu',counts.waiting,'text-sky-300')}${status('excluded','Batal / retur',counts.excluded,'text-rose-300')}${status('other','Lainnya',counts.other,'text-slate-300')}</div>
        ${reportStatusFilter?(()=>{
          const selectedRows=rows.filter(r=>statusGroup(r.status)===reportStatusFilter);
          const grouped=new Map();
          selectedRows.forEach((r,i)=>{
            const key=String(r.orderId||('tanpa-id-'+i));
            const item=grouped.get(key)||{orderId:r.orderId||'ID pesanan tidak tersedia',rows:[]};
            item.rows.push(r);grouped.set(key,item);
          });
          const titleMap={paid:'Pesanan selesai',processing:'Pesanan diproses',waiting:'Pesanan menunggu',excluded:'Pesanan batal / retur',other:'Pesanan lainnya'};
          return '<div class="fixed inset-0 z-[90] flex items-end justify-center bg-black/70 p-2" onclick="if(event.target===this)closeTikTokReportStatus()"><section role="dialog" aria-modal="true" aria-label="'+(titleMap[reportStatusFilter]||'Detail status pesanan')+'" class="max-h-[82vh] w-full max-w-md overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"><div class="flex items-center justify-between border-b border-slate-700 p-3"><div><p class="text-sm font-bold text-white">'+(titleMap[reportStatusFilter]||'Detail status pesanan')+'</p><p class="text-[10px] text-slate-400">'+number(grouped.size)+' pesanan · '+number(selectedRows.length)+' baris produk</p></div><button type="button" onclick="closeTikTokReportStatus()" class="rounded-lg bg-slate-800 px-3 py-1.5 text-xs text-white">Tutup ✕</button></div><div class="max-h-[68vh] space-y-2 overflow-y-auto p-2">'+([...grouped.values()].map((order,oi)=>'<article class="rounded-xl border border-slate-700 bg-slate-950/70 p-2"><p class="text-[10px] font-semibold text-white">Pesanan '+(oi+1)+' · '+esc(order.orderId)+'</p>'+order.rows.map(r=>{const videoUrl=contentTikTokUrl(r.contentId);const productUrl=r.productUrl||productTikTokUrl(r.productId);return '<div class="mt-2 border-t border-slate-800 pt-2"><p class="text-[11px] font-semibold text-slate-200">'+esc(r.product||'Produk tidak diketahui')+'</p><p class="mt-0.5 text-[9px] text-slate-400">'+esc(r.status||'Status tidak tersedia')+' · '+esc(r.orderDate||'Tanggal tidak tersedia')+' · '+number(r.quantity)+' unit</p><p class="text-[9px] text-slate-500">GMV '+money(r.gmv)+' · Komisi '+money(r.finalEarnings||r.actualCommission||r.estimatedCommission)+'</p><div class="mt-1 flex flex-wrap gap-1">'+(videoUrl?'<button type="button" data-tiktok-open="'+esc(videoUrl)+'" class="rounded border border-sky-800/60 bg-sky-500/10 px-2 py-1 text-[9px] font-semibold text-sky-300">▶ Buka video · '+esc(r.contentId)+' ↗</button><button type="button" data-tiktok-browser="'+esc(videoUrl)+'" class="rounded border border-slate-700 px-2 py-1 text-[9px] text-slate-400">Web</button>':'<span class="text-[9px] text-amber-300">Content ID tidak tersedia</span>')+(productUrl?'<button type="button" data-tiktok-open="'+esc(productUrl)+'" class="rounded border border-emerald-800/60 bg-emerald-500/10 px-2 py-1 text-[9px] text-emerald-300">Buka produk ↗</button>':'')+'</div></div>';}).join('')+'</article>').join('')||'<p class="p-3 text-center text-[10px] text-slate-400">Tidak ada pesanan pada status ini.</p>')+'</div></section></div>';
        })():''}
      </section>
      <details class="rounded-xl border border-violet-800/40 bg-violet-950/10 px-2 py-1.5"><summary class="cursor-pointer text-[11px] font-semibold text-violet-200">Analisa AI · Gemini <span class="ml-1 text-[9px] font-normal text-slate-500">${aiReady?'Hasil tersedia':'Buka analisa'}</span></summary><div class="mt-2">${aiPanelHtml}</div></details>
      <details id="tiktok-report-source-details" ontoggle="loadTikTokReportSourceDetails(this)" class="rounded-xl border border-slate-800 bg-slate-900/40 px-2 py-1.5"><summary class="cursor-pointer text-[10px] font-medium text-slate-400">Data pesanan asli · ${number(allRows.length)} baris</summary><div id="tiktok-report-source-details-content" class="mt-2"></div></details>
      <details class="rounded-xl border border-slate-800 bg-slate-900/50 px-3 py-2"><summary class="cursor-pointer text-[11px] font-medium text-slate-300">Detail data sumber</summary><div class="mt-2 grid grid-cols-3 gap-2 text-[10px]"><div><span class="text-slate-500">Content ID</span><p class="font-semibold text-white">${number(contents.size)}</p></div><div><span class="text-slate-500">Kolom</span><p class="font-semibold text-white">${number(report.headers?.length||0)}</p></div><div><span class="text-slate-500">Sheet</span><p class="font-semibold text-white">${number(report.sheets?.length||1)}</p></div></div><p class="mt-2 text-[9px] text-slate-500">Tanggal pesanan terbaca: <b class="text-emerald-300">${number(validDates.length)}</b> dari ${number(allRows.length)} baris · tidak terbaca: <b class="text-amber-300">${number(allRows.length-validDates.length)}</b>. Semua kolom sumber tetap disimpan.</p><p class="mt-1 text-[9px] text-slate-500">Sebaran ${reportYear}: ${monthlyCoverage.map(m=>esc(m.label)+' '+number(m.orders)+' pesanan ('+number(m.rows)+' baris)').join(' · ')}</p><p class="mt-1 text-[8px] text-slate-600">File: ${esc(report.sourceName||'TikTok')} · Diimpor: ${esc(report.importedAtISO ? new Date(report.importedAtISO).toLocaleString('id-ID') : (report.importedAt||'belum diketahui'))}</p></details>
      <div class="flex justify-end"><button type="button" onclick="clearTikTokReport()" class="px-2 py-1 text-[10px] text-rose-400">Hapus laporan</button></div>`;
    lastRenderedReportState = renderState;
  }
  async function loadXlsx() {
    if(window.XLSX) return;
    const load = src => new Promise((resolve,reject)=>{
      const s=document.createElement('script');s.src=src;s.onload=resolve;s.onerror=()=>{s.remove();reject(new Error('gagal memuat '+src));};document.head.appendChild(s);
    });
    try { await load('./vendor/xlsx.full.min.js'); }
    catch (_) { await load('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js').catch(()=>{throw new Error('Library pembaca Excel gagal dimuat. Periksa koneksi internet atau gunakan CSV.');}); }
  }
  async function importFile(event) {
    const file=event?.target?.files?.[0]; if(!file) return;
    const status=$('tiktok-report-import-status'), button=$('tiktok-report-import-button');
    let progress=status?.parentElement?.querySelector('#tiktok-report-progress');
    if(status&&!progress){progress=document.createElement('progress');progress.id='tiktok-report-progress';progress.max=100;progress.value=0;progress.className='w-full h-1.5 rounded accent-emerald-500';status.insertAdjacentElement('afterend',progress);}
    const say=(msg,err=false,pct=null)=>{if(status){status.textContent=msg;status.className='text-[11px] '+(err?'text-rose-400':'text-slate-400');}if(progress&&pct!==null){progress.value=pct;progress.classList.toggle('hidden',pct>=100||err);}};
    if(button)button.disabled=true;
    say('Menyiapkan impor…',false,3);
    try{
      let headers=[],rawRows=[],sourceSheets=[];
      const ext=(file.name.split('.').pop()||'').toLowerCase();
      if(ext==='csv'){
        const csvText=(await file.text()).replace(/^\uFEFF/,'');
        const firstLine=(csvText.split(/\r?\n/).find(line=>line.trim())||'');
        const delimiter=[',',';','\t'].map(d=>({d,n:firstLine.split(d).length-1})).sort((x,y)=>y.n-x.n)[0]?.d||',';
        const matrix=[];let row=[],field='',quoted=false;
        for(let i=0;i<csvText.length;i++){
          const ch=csvText[i];
          if(ch==='"'&&quoted&&csvText[i+1]==='"'){field+='"';i++;}
          else if(ch==='"')quoted=!quoted;
          else if(ch===delimiter&&!quoted){row.push(field);field='';}
          else if((ch==='\n'||ch==='\r')&&!quoted){
            if(ch==='\r'&&csvText[i+1]==='\n')i++;
            row.push(field);field='';
            if(row.some(v=>String(v).trim()))matrix.push(row);
            row=[];
          }else field+=ch;
        }
        row.push(field);if(row.some(v=>String(v).trim()))matrix.push(row);
        headers=(matrix.shift()||[]).map(v=>String(v??'').trim());
        rawRows=matrix.map(values=>{const o={};headers.forEach((h,i)=>{if(h)o[h]=values[i]??'';});return o;});
        sourceSheets=[{name:'CSV',headers:[...headers],rowCount:rawRows.length}];
      }else{
        say('Memuat pembaca Excel…',false,10);
        await loadXlsx();
        say('Membaca file Excel…',false,20);
        const buffer=await file.arrayBuffer(),workbook=XLSX.read(buffer,{type:'array',cellDates:true});
        if(!workbook.SheetNames?.length)throw new Error('File Excel tidak memiliki sheet.');
        const headerMatches=(values,field)=>values.some(v=>(aliases[field]||[]).some(a=>norm(v)===norm(a)));
        for(const [sheetIndex,sheetName] of workbook.SheetNames.entries()){
          say('Memeriksa sheet '+(sheetIndex+1)+'/'+workbook.SheetNames.length+'…',false,25+Math.round(15*sheetIndex/Math.max(1,workbook.SheetNames.length)));
          const sheet=workbook.Sheets[sheetName];if(!sheet||!sheet['!ref'])continue;
          // Beberapa ekspor TikTok memiliki !ref rusak (mis. A1) meski sel data
          // sebenarnya membentang sampai ribuan baris. Hitung rentang dari alamat sel nyata.
          const declaredRange=XLSX.utils.decode_range(sheet['!ref']);
          let actualRange={s:{r:declaredRange.s.r,c:declaredRange.s.c},e:{r:declaredRange.e.r,c:declaredRange.e.c}};
          for(const key of Object.keys(sheet)){
            if(!/^[A-Z]{1,3}[1-9]\d*$/.test(key))continue;
            const cellPos=XLSX.utils.decode_cell(key);
            actualRange.s.r=Math.min(actualRange.s.r,cellPos.r);
            actualRange.s.c=Math.min(actualRange.s.c,cellPos.c);
            actualRange.e.r=Math.max(actualRange.e.r,cellPos.r);
            actualRange.e.c=Math.max(actualRange.e.c,cellPos.c);
          }
          const range=actualRange;
          const cellAt=(r,ci)=>sheet[XLSX.utils.encode_cell({r,c:ci})];
          const cellText=cell=>cell?(cell.v instanceof Date?reportDateISO(cell.v):String(cell.w??XLSX.utils.format_cell(cell)??cell.v??'')):'';
          let headerRow=-1;
          for(let ri=range.s.r;ri<=Math.min(range.e.r,range.s.r+30);ri++){
            const vals=[];for(let ci=range.s.c;ci<=range.e.c;ci++)vals.push(cellText(cellAt(ri,ci)).trim());
            if(headerMatches(vals,'orderId')&&headerMatches(vals,'product')){headerRow=ri;break;}
          }
          if(headerRow<0)continue;
          const used=new Map(),sheetHeaders=[];
          for(let ci=range.s.c;ci<=range.e.c;ci++){
            const original=cellText(cellAt(headerRow,ci)).trim();if(!original)continue;
            const count=(used.get(original)||0)+1;used.set(original,count);
            sheetHeaders.push({ci,key:count===1?original:original+' ('+count+')'});
          }
          const sheetRows=[];
          for(let ri=headerRow+1;ri<=range.e.r;ri++){
            if((ri-headerRow)%100===0)say('Membaca '+sheetName+': baris '+number(ri-headerRow)+' dari '+number(range.e.r-headerRow)+'…',false,40+Math.round(25*(ri-headerRow)/Math.max(1,range.e.r-headerRow)));
            const row={};let hasValue=false;
            for(const h of sheetHeaders){
              const cell=cellAt(ri,h.ci),target=cell?.l?.Target||cell?.l?.target;
              const isDateColumn=[...aliases.orderDate,...aliases.payoutDate].some(alias=>norm(alias)===norm(h.key));
              let value=isDateColumn&&cell&&typeof cell.v==='number'&&cell.v>20000&&cell.v<80000
                ? reportDateISO(cell.v) : cellText(cell);
              if(target){row[h.key+' URL']=target;if(!value)value=target;}
              row[h.key]=value;if(String(value).trim())hasValue=true;
            }
            if(!hasValue)continue;
            row.__sourceSheet=sheetName;row.__sourceRow=ri+1;
            sheetRows.push(row);rawRows.push(row);
          }
          const enrichedHeaders=[...sheetHeaders.map(h=>h.key),...new Set(sheetRows.flatMap(row=>Object.keys(row).filter(k=>k.endsWith(' URL'))))];
          sourceSheets.push({name:sheetName,headers:enrichedHeaders,rowCount:sheetRows.length});
          headers=[...new Set([...headers,...enrichedHeaders])];
        }
      }
      say('Memvalidasi '+number(rawRows.length)+' baris dari file…',false,72);
      if(!rawRows.length)throw new Error('File tidak berisi baris data pada sheet mana pun.');
      const headerNorm=headers.map(norm);
      const orderHeader=headerNorm.some(h=>aliases.orderId.some(a=>norm(a)===h));
      const productHeader=headerNorm.some(h=>aliases.product.some(a=>norm(a)===h));
      if(!orderHeader||!productHeader)throw new Error('Kolom Order ID dan Product Name tidak ditemukan. Data dari semua sheet sudah diperiksa; pastikan file merupakan ekspor pesanan TikTok Affiliate.');
      const incoming=rawRows.map(normalizeRow).filter(r=>r.orderId||String(val(r.raw,'product')||'').trim());
      say('Menggabungkan '+number(incoming.length)+' baris pesanan…',false,82);
      if(!incoming.length)throw new Error('Tidak ditemukan baris pesanan yang dapat dibaca. Data sheet sumber tetap perlu diperiksa.');
      const old=currentReport();
      const map=new Map((old?.rows||[]).map(r=>[recordKey(r),r]));
      let added=0,updated=0;
      for(const r of incoming){
        const k=recordKey(r),previous=map.get(k);
        if(previous){
          updated++;
          // Keep an already-valid historical date and non-empty fields when a later export
          // omits or formats a value differently; combine raw source columns for auditability.
          const mergedRaw={...(previous.raw||{}),...(r.raw||{})};
          const merged={...previous,...r,raw:mergedRaw};
          if(!parseReportDate(r.orderDate)&&parseReportDate(previous.orderDate))merged.orderDate=reportDateISO(previous.orderDate);
          if(!parseReportDate(r.payoutDate)&&parseReportDate(previous.payoutDate))merged.payoutDate=reportDateISO(previous.payoutDate);
          for(const field of ['productId','productUrl','sku','contentId','orderType','status','store']){
            if(!String(merged[field]??'').trim()&&String(previous[field]??'').trim())merged[field]=previous[field];
          }
          // An export that omits Quantity must not erase a previously known quantity.
          const quantityKey=findKey(r.raw,aliases.quantity,'quantity');
          if((!quantityKey || String(r.raw[quantityKey]??'').trim()==='') && Number(previous.quantity)>0) merged.quantity=previous.quantity;
          map.set(k,merged);
        }else{added++;map.set(k,r);}
      }
      const rows=[...map.values()];
      progressData[STORE_KEY]={version:2,sourceName:file.name,importedAt:new Date().toLocaleString('id-ID'),importedAtISO:new Date().toISOString(),headers,rows,sheets:sourceSheets};
      if(typeof window.markTikTokReportDirty==='function') window.markTikTokReportDirty();
      say('Menyimpan dan menyinkronkan data…',false,93);
      const saved=typeof saveData==='function'?await saveData():false;
      let cloudConfirmed=false;
      if(saved===true && currentUser && typeof supabaseClient!=='undefined' && supabaseClient){
        say('Data aman di HP. Memastikan laporan terbaru tersimpan di cloud…',false,97);
        if(navigator.onLine && typeof window.flushDailyTaskSync==='function'){
          cloudConfirmed=await window.flushDailyTaskSync();
        }
      }
      if(currentUser && typeof supabaseClient!=='undefined' && supabaseClient && !cloudConfirmed){
        say('Impor tersimpan di HP, tetapi cloud belum terkonfirmasi. Jangan hapus data aplikasi; hubungkan internet lalu tekan Simpan/Sync lagi.',true);
      }else{
        say(`Berhasil membaca ${number(incoming.length)} baris pesanan dari ${number(sourceSheets.length)} sheet. ${number(added)} baru, ${number(updated)} diperbarui; laporan terbaru sudah tersimpan di cloud.`);
      }
      if(progress)progress.value=100;
      render();
    }catch(err){say(err?.message||'File gagal dibaca.',true);}
    finally{if(button)button.disabled=false;if(event?.target)event.target.value='';}
  }
  function exportCsv() {
    const report=currentReport();if(!report)return;
    const headers=report.headers||[];
    const rows=report.rows.map(r=>r.raw||{});
    const quote=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
    const csv=[headers.map(quote).join(','),...rows.map(r=>headers.map(h=>quote(r[h])).join(','))].join('\r\n');
    const blob=new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'});
    const filename='Laporan_TikTok_Affiliate.csv';
    if (window.DailyTaskNative && typeof window.DailyTaskNative.saveCsv === 'function') {
      try {
        const encoded=btoa(unescape(encodeURIComponent(csv)));
        if (window.DailyTaskNative.saveCsv(encoded,filename)) return;
      } catch (error) { console.warn('Ekspor native gagal, memakai unduhan browser.',error); }
    }
    const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),500);
  }
  async function clearReport(){if(!currentReport())return;if(!confirm('Hapus seluruh data laporan TikTok yang tersimpan?'))return;delete progressData[STORE_KEY];if(typeof window.markTikTokReportDirty==='function')window.markTikTokReportDirty();if(typeof saveData==='function')await saveData();render();}
  function openFilePicker() {
    const input=$('tiktok-report-file');
    if(!input) {
      const status=$('tiktok-report-import-status');
      if(status) status.textContent='Pemilih file tidak tersedia. Tutup lalu buka kembali aplikasi.';
      return;
    }
    try {
      if(typeof input.showPicker==='function') input.showPicker();
      else input.click();
    } catch(error) {
      try { input.click(); }
      catch(_) {
        const status=$('tiktok-report-import-status');
        if(status) status.textContent='Pemilih file belum dapat dibuka. Perbarui aplikasi Android ke versi terbaru lalu coba lagi.';
      }
    }
  }
  window.openTikTokReportPicker=openFilePicker;
  window.importTikTokReport=importFile;
  window.exportTikTokReportCsv=exportCsv;
  window.clearTikTokReport=clearReport;
  window.loadTikTokReportSourceDetails = details => {
    if (!details?.open) return;
    const target = details.querySelector('#tiktok-report-source-details-content');
    if (!target || target.dataset.loaded === '1') return;
    const builder = window.__buildTikTokReportSourceDetails;
    if (typeof builder !== 'function') return;
    target.innerHTML = builder();
    target.dataset.loaded = '1';
  };
  window.renderTikTokReport=render;
  // Render hanya saat tab Laporan dibuka; jangan membangun DOM laporan besar saat startup.
})();