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
    orderDate:['order date','order time','created time','tanggal pesanan','waktu pesanan','order created at'],
    payoutDate:['payout date','settlement date','tanggal pencairan','waktu pencairan','paid time'],
    store:['shop name','seller name','store name','nama toko','toko']
  };
  const findKey = (row, names) => {
    const keys = Object.keys(row || {});
    for (const alias of names) {
      const exact = keys.find(k => norm(k) === norm(alias));
      if (exact) return exact;
    }
    const wanted = names.map(norm);
    return keys.find(k => wanted.some(a => a.length > 4 && (norm(k).includes(a) || a.includes(norm(k)))));
  };
  const val = (row, field) => { const k=findKey(row,aliases[field]||[]); return k ? row[k] : ''; };
  const safeTikTokUrl = value => {
    const raw=String(value??'').trim(); if(!raw)return '';
    try {
      const url=new URL((raw.startsWith('https://')||raw.startsWith('http://'))?raw:'https://'+raw);
      return url.protocol==='https:' && (url.hostname==='tiktok.com'||url.hostname.endsWith('.tiktok.com')) ? url.href : '';
    } catch (_) { return ''; }
  };
  const numeric = v => {
    if (typeof v === 'number') return v;
    const s=String(v ?? '').replace(/[^0-9,.-]/g,'').replace(/\.(?=\d{3}(?:\D|$))/g,'').replace(',','.');
    const n=Number(s); return Number.isFinite(n)?n:0;
  };
  const recordKey = r => [r.orderId,r.productId||r.product,r.sku,r.contentId].map(x=>String(x||'').trim().toLowerCase()).join('|');
  function normalizeRow(row) {
    const get=f=>val(row,f);
    return {
      orderId:String(get('orderId')||'').trim(),
      product:String(get('product')||'Produk tidak diketahui').trim(),
      productId:String(get('productId')||'').trim(),
      productUrl:safeTikTokUrl(get('productUrl')),
      sku:String(get('sku')||'').trim(),
      contentId:String(get('contentId')||'').trim(),
      orderType:String(get('orderType')||'Tidak diketahui').trim(),
      status:String(get('status')||'Tidak diketahui').trim(),
      gmv:numeric(get('gmv')), quantity:Math.max(0,numeric(get('quantity'))||1),
      commissionRate:numeric(get('commissionRate')),
      estimatedCommission:numeric(get('estimatedCommission')),
      actualCommission:numeric(get('actualCommission')),
      tax:numeric(get('tax')), finalEarnings:numeric(get('finalEarnings')),
      orderDate:String(get('orderDate')||'').trim(), payoutDate:String(get('payoutDate')||'').trim(),
      store:String(get('store')||'').trim(),
      raw:row
    };
  }
  function currentReport() {
    if (typeof progressData === 'undefined' || !progressData || typeof progressData !== 'object') return null;
    const data=progressData[STORE_KEY];
    if(!data || !Array.isArray(data.rows)) return null;
    // Backfill product links from preserved source rows for reports imported before this update.
    data.rows.forEach(row=>{if(!row.productUrl && row.raw) row.productUrl=safeTikTokUrl(val(row.raw,'productUrl'));});
    return data;
  }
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
  function parseReportDate(value) {
    if(value instanceof Date && !isNaN(value)) return new Date(value.getFullYear(),value.getMonth(),value.getDate());
    const raw=String(value||'').trim(); if(!raw)return null;
    let m=raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if(m){const d=new Date(+m[1],+m[2]-1,+m[3]);return isNaN(d)?null:d;}
    m=raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
    if(m){let y=+m[3];if(y<100)y+=2000;const d=new Date(y,+m[2]-1,+m[1]);return isNaN(d)?null:d;}
    const d=new Date(raw);return isNaN(d)?null:new Date(d.getFullYear(),d.getMonth(),d.getDate());
  }
  function dateKey(d){return d?d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'):'';}
  function setReportPeriod(period){reportPeriod=period;render();}
  function setReportSpecificDate(value){if(value)reportSpecificDate=value;reportPeriod='specific';render();}
  window.setTikTokReportPeriod=setReportPeriod;
  window.setTikTokReportDate=setReportSpecificDate;
  function render() {
    const host=$('tiktok-report-content'); if(!host) return;
    const report=currentReport();
    if(!report || !report.rows.length) {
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
    if(notes.length && aiMatchCache?.fingerprint!==matchFingerprint) Promise.resolve().then(()=>matchReportProductsWithAI(false));
    const aiMapping=aiMatchCache?.fingerprint===matchFingerprint?(aiMatchCache.mapping||{}):{};
    const datedRows=allRows.map(r=>({...r,_reportDate:parseReportDate(r.orderDate)}));
    const validDates=datedRows.filter(r=>r._reportDate);
    // Acuan periode mengikuti tanggal pesanan terbaru dalam file ekspor.
    const latestDate=validDates.reduce((latest,r)=>!latest||r._reportDate>latest?r._reportDate:latest,null);
    if(!reportSpecificDate && latestDate) reportSpecificDate=dateKey(latestDate);
    let from=null,to=null;
    const anchor=latestDate||new Date();
    if(reportPeriod==='day'){from=new Date(anchor);to=new Date(anchor);}
    else if(reportPeriod==='week'){from=new Date(anchor);from.setDate(anchor.getDate()-((anchor.getDay()+6)%7));to=new Date(from);to.setDate(from.getDate()+6);}
    else if(reportPeriod==='month'){from=new Date(anchor.getFullYear(),anchor.getMonth(),1);to=new Date(anchor.getFullYear(),anchor.getMonth()+1,0);}
    else {const d=parseReportDate(reportSpecificDate)||anchor;from=d;to=d;}
    const fromKey=dateKey(from),toKey=dateKey(to);
    let rows=datedRows.filter(r=>r._reportDate && dateKey(r._reportDate)>=fromKey && dateKey(r._reportDate)<=toKey);
    if(!validDates.length) rows=allRows;
    const rangeLabel=reportPeriod==='day'?'Hari ini':reportPeriod==='week'?'Minggu ini':reportPeriod==='month'?'Bulan ini':new Date(reportSpecificDate+'T00:00:00').toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric'});
    const paid=rows.filter(r=>statusGroup(r.status)==='paid');
    const uniqueOrders=new Set(rows.map(r=>r.orderId).filter(Boolean));
    const earnings=paid.reduce((s,r)=>s+(r.finalEarnings||r.actualCommission),0);
    const units=rows.reduce((s,r)=>s+r.quantity,0);
    const gmv=rows.reduce((s,r)=>s+r.gmv,0);
    const contents=new Set(rows.map(r=>r.contentId).filter(Boolean));
    const counts={paid:0,excluded:0,processing:0,waiting:0,other:0};
    rows.forEach(r=>counts[statusGroup(r.status)]++);
    const products=new Map();
    for(const r of rows){
      const aiNoteId=aiMapping[String(r.product||'')];
      const aiMatched=aiNoteId?notes.find(n=>String(n.id)===String(aiNoteId)):null;
      const matched=aiMatched||matchNoteName(r.product,notes),displayName=matched?.name||r.product;
      const key=matched?('note:'+matched.id):(r.productId||r.product);
      const p=products.get(key)||{name:displayName,matched:!!matched,orders:new Set(),units:0,earnings:0,productUrl:''};
      if(!p.productUrl&&r.productUrl)p.productUrl=r.productUrl;
      if(r.orderId)p.orders.add(r.orderId);
      p.units+=r.quantity;if(statusGroup(r.status)==='paid')p.earnings+=r.finalEarnings||r.actualCommission;
      products.set(key,p);
    }
    const productRows=[...products.values()].sort((a,b)=>b.earnings-a.earnings);
    const metric=(label,value,sub,accent='text-white')=>`<div class="min-w-0 rounded-xl border border-slate-800 bg-slate-900/80 p-3"><p class="text-[10px] text-slate-400">${label}</p><p class="mt-1 break-words text-base font-bold tabular-nums ${accent}">${value}</p><p class="mt-0.5 text-[9px] text-slate-500">${sub}</p></div>`;
    const status=(label,n,cls)=>`<span class="rounded-lg bg-slate-800 px-2 py-1 text-[10px] ${cls}">${label} <b class="text-white">${number(n)}</b></span>`;
    host.innerHTML=`
      <section class="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
        <div class="mb-3 flex items-center justify-between"><div><p class="text-xs font-semibold text-white">Performa penjualan</p><p class="text-[10px] text-slate-400">${rangeLabel} · ${number(rows.length)} baris</p></div><button type="button" onclick="exportTikTokReportCsv()" class="rounded-lg bg-slate-800 px-3 py-2 text-[10px] font-semibold text-slate-200">Ekspor</button></div>
        <div class="grid grid-cols-3 gap-1.5">
          <button type="button" onclick="setTikTokReportPeriod('day')" class="rounded-lg px-2 py-2 text-[10px] font-semibold ${reportPeriod==='day'?'bg-orange-500 text-white':'bg-slate-800 text-slate-300'}">Hari</button>
          <button type="button" onclick="setTikTokReportPeriod('week')" class="rounded-lg px-2 py-2 text-[10px] font-semibold ${reportPeriod==='week'?'bg-orange-500 text-white':'bg-slate-800 text-slate-300'}">Minggu</button>
          <button type="button" onclick="setTikTokReportPeriod('month')" class="rounded-lg px-2 py-2 text-[10px] font-semibold ${reportPeriod==='month'?'bg-orange-500 text-white':'bg-slate-800 text-slate-300'}">Bulan</button>
        </div>
        <div class="mt-2 flex items-center gap-2"><label for="tiktok-report-date" class="shrink-0 text-[10px] text-slate-400">Tanggal spesifik</label><input id="tiktok-report-date" type="date" value="${esc(reportSpecificDate)}" onchange="setTikTokReportDate(this.value)" class="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-2 text-[11px] text-white"><span class="text-[9px] text-slate-500">${reportPeriod==='specific'?'Aktif':'Pilih tanggal'}</span></div>
      </section>
      <section class="grid grid-cols-2 gap-2">
        ${metric('Pendapatan final',money(earnings),'Komisi pesanan selesai','text-emerald-300')}
        ${metric('Pesanan',number(uniqueOrders.size),'Order unik')}
        ${metric('Unit terjual',number(units),'Jumlah produk')}
        ${metric('GMV',money(gmv),'Nilai transaksi')}
        ${metric('Pesanan selesai',number(counts.paid),number(rows.length?Math.round(counts.paid/rows.length*100):0)+'% dari baris','text-emerald-300')}
        ${metric('Produk terjual',number(productRows.length),'Produk unik')}
      </section>
      <section class="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
        <div class="mb-2 flex items-center justify-between"><p class="text-xs font-semibold text-white">Status pesanan</p><span class="text-[10px] text-slate-500">${number(rows.length)} data</span></div>
        <div class="flex flex-wrap gap-1.5">${status('Selesai',counts.paid,'text-emerald-300')}${status('Diproses',counts.processing,'text-amber-300')}${status('Menunggu',counts.waiting,'text-sky-300')}${status('Batal',counts.excluded,'text-rose-300')}${status('Lainnya',counts.other,'text-slate-300')}</div>
      </section>
      <section class="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
        <div class="mb-2 flex items-center justify-between gap-2"><div><p class="text-xs font-semibold text-white">Produk</p><p id="tiktok-report-ai-match-status" class="mt-0.5 text-[9px] text-slate-500">${aiMatchCache?.fingerprint===matchFingerprint?'Pencocokan Gemini tersimpan':'Nama produk akan dicocokkan dengan Catatan'}</p></div><div class="flex items-center gap-2"><span class="text-[10px] text-slate-500">${number(productRows.length)} produk</span><button type="button" onclick="matchTikTokReportProducts()" class="rounded-md bg-slate-800 px-2 py-1 text-[9px] text-sky-300">Cocokkan AI</button></div></div>
        <div class="divide-y divide-slate-800">${productRows.slice(0,50).map((p,i)=>`<div class="flex items-center gap-2 py-2"><span class="w-5 shrink-0 text-[10px] text-slate-500">${i+1}.</span><div class="min-w-0 flex-1"><p class="break-words text-[11px] font-medium ${p.productUrl?'text-sky-300':''}">${p.productUrl?`<a href="${esc(p.productUrl)}" title="Buka produk di TikTok">${esc(p.name)} ↗</a>`:esc(p.name)}</p><p class="mt-0.5 text-[9px] text-slate-500">${number(p.orders.size)} order · ${number(p.units)} unit${p.matched?' · Catatan':''}</p></div><span class="shrink-0 text-right text-[10px] font-semibold text-emerald-300">${money(p.earnings)}</span></div>`).join('')}</div>
      </section>
      <details class="rounded-xl border border-slate-800 bg-slate-900/50 px-3 py-2"><summary class="cursor-pointer text-[11px] font-medium text-slate-300">Detail data sumber</summary><div class="mt-2 grid grid-cols-3 gap-2 text-[10px]"><div><span class="text-slate-500">Content ID</span><p class="font-semibold text-white">${number(contents.size)}</p></div><div><span class="text-slate-500">Kolom</span><p class="font-semibold text-white">${number(report.headers?.length||0)}</p></div><div><span class="text-slate-500">Sheet</span><p class="font-semibold text-white">${number(report.sheets?.length||1)}</p></div></div><p class="mt-2 text-[9px] text-slate-500">Semua kolom sumber tetap disimpan. File: ${esc(report.sourceName||'TikTok')} · ${esc(report.importedAt||'')}</p></details>
      <div class="flex justify-end"><button type="button" onclick="clearTikTokReport()" class="px-2 py-1 text-[10px] text-rose-400">Hapus laporan</button></div>`;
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
    const say=(msg,err=false)=>{if(status){status.textContent=msg;status.className='text-[11px] '+(err?'text-rose-400':'text-slate-400');}};
    if(button)button.disabled=true;
    try{
      let headers=[],rawRows=[],sourceSheets=[];
      const ext=(file.name.split('.').pop()||'').toLowerCase();
      if(ext==='csv'){
        const text=await file.text();
        const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/).filter(line=>line.length);
        const parseLine=line=>{const out=[];let cur='',quoted=false;for(let i=0;i<line.length;i++){const ch=line[i];if(ch==='"'&&line[i+1]==='"'&&quoted){cur+='"';i++;}else if(ch==='"')quoted=!quoted;else if(ch===','&&!quoted){out.push(cur);cur='';}else cur+=ch;}out.push(cur);return out;};
        headers=parseLine(lines.shift()||'');
        rawRows=lines.map(line=>{const a=parseLine(line),o={};headers.forEach((h,i)=>o[h]=a[i]??'');return o;});
        sourceSheets=[{name:'CSV',headers:[...headers],rows:rawRows}];
      } else {
        await loadXlsx();
        const buffer=await file.arrayBuffer(),workbook=XLSX.read(buffer,{type:'array',cellDates:true});
        if(!workbook.SheetNames?.length)throw new Error('File Excel tidak memiliki sheet.');
        for(const sheetName of workbook.SheetNames){
          const sheet=workbook.Sheets[sheetName]; if(!sheet)continue;
          const sheetRows=XLSX.utils.sheet_to_json(sheet,{defval:'',raw:false});
          if(!sheetRows.length)continue;
          const sheetHeaders=[...new Set(sheetRows.flatMap(row=>Object.keys(row)))];
          const range=sheet['!ref']?XLSX.utils.decode_range(sheet['!ref']):null;
          if(range){
            const headerRow=range.s.r;
            for(let ri=0;ri<sheetRows.length;ri++){
              const row=sheetRows[ri],excelRow=headerRow+1+ri;
              for(let ci=range.s.c;ci<=range.e.c;ci++){
                const headCell=sheet[XLSX.utils.encode_cell({r:headerRow,c:ci})];
                const key=String(headCell?.v??'').trim(); if(!key)continue;
                const cell=sheet[XLSX.utils.encode_cell({r:excelRow,c:ci})];
                const target=cell?.l?.Target||cell?.l?.target;
                if(target){
                  if(row[key]===undefined||row[key]==='')row[key]=target;
                  else if(String(row[key])!==String(target))row[key+' URL']=target;
                }
              }
            }
          }
          const enrichedHeaders=[...new Set(sheetRows.flatMap(row=>Object.keys(row)))];
          sourceSheets.push({name:sheetName,headers:enrichedHeaders,rows:sheetRows});
          rawRows.push(...sheetRows.map(row=>({...row,__sourceSheet:sheetName})));
          headers=[...new Set([...headers,...enrichedHeaders])];
        }
      }
      if(!rawRows.length)throw new Error('File tidak berisi baris data pada sheet mana pun.');
      const headerNorm=headers.map(norm);
      const orderHeader=headerNorm.some(h=>aliases.orderId.some(a=>norm(a)===h));
      const productHeader=headerNorm.some(h=>aliases.product.some(a=>norm(a)===h));
      if(!orderHeader||!productHeader)throw new Error('Kolom Order ID dan Product Name tidak ditemukan. Data dari semua sheet sudah diperiksa; pastikan file merupakan ekspor pesanan TikTok Affiliate.');
      const incoming=rawRows.map(normalizeRow).filter(r=>r.orderId||r.product);
      if(!incoming.length)throw new Error('Tidak ditemukan baris pesanan yang dapat dibaca. Data sheet sumber tetap perlu diperiksa.');
      const old=currentReport();
      const map=new Map((old?.rows||[]).map(r=>[recordKey(r),r]));
      let added=0,updated=0;
      for(const r of incoming){const k=recordKey(r);if(map.has(k))updated++;else added++;map.set(k,r);}
      const rows=[...map.values()];
      progressData[STORE_KEY]={version:2,sourceName:file.name,importedAt:new Date().toLocaleString('id-ID'),headers,rows,sheets:sourceSheets};
      const saved=typeof saveData==='function'?await saveData():false;
      if(currentUser && typeof supabaseClient!=='undefined' && supabaseClient && saved!==true) say('Data terbaca, tetapi sinkronisasi cloud gagal. Periksa koneksi lalu coba impor/simpan lagi.',true);
      else say(`Berhasil membaca ${number(incoming.length)} baris pesanan dari ${number(sourceSheets.length)} sheet. ${number(added)} baru, ${number(updated)} diperbarui; semua kolom dan data sumber disimpan.`);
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
  async function clearReport(){if(!currentReport())return;if(!confirm('Hapus seluruh data laporan TikTok yang tersimpan?'))return;delete progressData[STORE_KEY];if(typeof saveData==='function')await saveData();render();}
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
  window.renderTikTokReport=render;
  document.addEventListener('DOMContentLoaded',render);
})();