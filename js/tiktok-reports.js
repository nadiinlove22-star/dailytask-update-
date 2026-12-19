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
    return data && Array.isArray(data.rows) ? data : null;
  }
  function statusGroup(status) {
    const s=norm(status);
    if (/paid|settled|complete|completed|dibayar|selesai|berhasil/.test(s)) return 'paid';
    if (/not eligible|ineligible|tidak memenuhi|tidak eligible|cancel|canceled|cancelled|refund|returned/.test(s)) return 'excluded';
    if (/processing|pending|diproses|proses/.test(s)) return 'processing';
    if (/awaiting|unpaid|belum bayar|menunggu pembayaran/.test(s)) return 'waiting';
    return 'other';
  }
  function matchNoteName(productName, notes) {
    const source=norm(productName);
    if(!source || !notes.length) return null;
    const candidates=notes.map(note=>{
      const target=norm(note.name);
      if(!target) return {note,score:0};
      if(source===target) return {note,score:1};
      const a=new Set(source.split(' ').filter(Boolean)), b=new Set(target.split(' ').filter(Boolean));
      const intersection=[...a].filter(token=>b.has(token)).length;
      const overlap=intersection/Math.max(1,Math.max(a.size,b.size));
      const containment=(source.includes(target)||target.includes(source)) ? Math.min(source.length,target.length)/Math.max(source.length,target.length) : 0;
      return {note,score:Math.max(overlap,containment)};
    }).sort((a,b)=>b.score-a.score);
    if(!candidates.length || candidates[0].score<0.82) return null;
    if(candidates[1] && candidates[0].score-candidates[1].score<0.08) return null;
    return candidates[0].note;
  }
  function render() {
    const host=$('tiktok-report-content'); if(!host) return;
    const report=currentReport();
    if(!report || !report.rows.length) {
      host.innerHTML='<div class="rounded-xl border border-slate-800 bg-slate-900/70 p-5 text-center"><div class="mb-2 text-2xl">📂</div><p class="text-sm font-semibold text-slate-200">Belum ada laporan TikTok</p><p class="mt-1 text-xs leading-relaxed text-slate-400">Impor file ekspor pesanan TikTok (.xlsx, .xls, atau .csv). Ringkasan dan nama produk akan disusun otomatis.</p></div>';
      return;
    }
    const rows=report.rows;
    const notes=Array.isArray(progressData?.__notes)?progressData.__notes:[];
    const paid=rows.filter(r=>statusGroup(r.status)==='paid');
    const uniqueOrders=new Set(rows.map(r=>r.orderId).filter(Boolean));
    const products=new Map();
    for(const r of rows){
      const matched=matchNoteName(r.product,notes);
      const displayName=matched?.name||r.product;
      const key=matched?('note:'+matched.id):(r.productId||r.product);
      const p=products.get(key)||{name:displayName,matched:!!matched,orders:new Set(),units:0,gmv:0,earnings:0};
      if(r.orderId)p.orders.add(r.orderId);
      p.units+=r.quantity;p.gmv+=r.gmv;
      if(statusGroup(r.status)==='paid')p.earnings+=r.finalEarnings||r.actualCommission;
      products.set(key,p);
    }
    const productRows=[...products.values()].sort((a,b)=>b.earnings-a.earnings);
    const statusCounts={paid:0,excluded:0,processing:0,waiting:0,other:0};
    rows.forEach(r=>statusCounts[statusGroup(r.status)]++);
    const paidEarnings=paid.reduce((s,r)=>s+(r.finalEarnings||r.actualCommission),0);
    const gmv=rows.reduce((s,r)=>s+r.gmv,0), units=rows.reduce((s,r)=>s+r.quantity,0);
    const contents=new Set(rows.map(r=>r.contentId).filter(Boolean));
    const dateValues=rows.map(r=>r.orderDate).filter(Boolean).sort();
    const dateLabel=dateValues.length?esc(dateValues[0])+(dateValues[dateValues.length-1]!==dateValues[0]?' – '+esc(dateValues[dateValues.length-1]):''):'Tanggal tidak tersedia';
    host.innerHTML=`
      <section class="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0"><p class="text-sm font-bold text-white">Ringkasan performa</p><p class="mt-1 truncate text-[10px] text-slate-400">${esc(report.sourceName||'File TikTok')} · ${dateLabel}</p></div>
          <button type="button" onclick="exportTikTokReportCsv()" class="shrink-0 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-[10px] font-semibold text-slate-200">Ekspor CSV</button>
        </div>
        <div class="mt-3 grid grid-cols-2 gap-2">
          <div class="rounded-lg border border-slate-800 bg-slate-950/60 p-3"><p class="text-[10px] text-slate-400">Pesanan unik</p><p class="mt-1 text-xl font-bold text-white tabular-nums">${number(uniqueOrders.size)}</p></div>
          <div class="rounded-lg border border-slate-800 bg-slate-950/60 p-3"><p class="text-[10px] text-slate-400">Unit terjual</p><p class="mt-1 text-xl font-bold text-white tabular-nums">${number(units)}</p></div>
          <div class="rounded-lg border border-slate-800 bg-slate-950/60 p-3"><p class="text-[10px] text-slate-400">GMV tercatat</p><p class="mt-1 text-sm font-bold text-white tabular-nums">${money(gmv)}</p></div>
          <div class="rounded-lg border border-emerald-800/50 bg-emerald-950/25 p-3"><p class="text-[10px] text-emerald-300">Pendapatan final*</p><p class="mt-1 text-sm font-bold text-emerald-200 tabular-nums">${money(paidEarnings)}</p></div>
        </div>
        <p class="mt-2 text-[9px] leading-relaxed text-slate-500">*Akumulasi pendapatan akhir pada baris berstatus lunas/selesai. Angka mengikuti kolom yang tersedia di file ekspor.</p>
      </section>
      <section class="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
        <div class="mb-3 flex items-center justify-between"><p class="text-xs font-bold text-white">Status pesanan</p><span class="text-[10px] text-slate-500">${number(rows.length)} baris data</span></div>
        <div class="space-y-2 text-xs">
          <div class="flex items-center justify-between"><span class="text-emerald-300">Dibayar / selesai</span><b class="tabular-nums text-white">${number(statusCounts.paid)}</b></div>
          <div class="flex items-center justify-between"><span class="text-amber-300">Diproses</span><b class="tabular-nums text-white">${number(statusCounts.processing)}</b></div>
          <div class="flex items-center justify-between"><span class="text-sky-300">Menunggu pembayaran</span><b class="tabular-nums text-white">${number(statusCounts.waiting)}</b></div>
          <div class="flex items-center justify-between"><span class="text-rose-300">Batal / tidak memenuhi</span><b class="tabular-nums text-white">${number(statusCounts.excluded)}</b></div>
          <div class="flex items-center justify-between"><span class="text-slate-400">Status lainnya</span><b class="tabular-nums text-white">${number(statusCounts.other)}</b></div>
        </div>
      </section>
      <section class="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
        <div class="mb-2 flex items-center justify-between gap-2"><p class="text-xs font-bold text-white">Rincian produk</p><span class="text-[10px] text-slate-500">${number(productRows.length)} produk</span></div>
        <p class="mb-2 text-[10px] text-slate-500">Nama yang cocok akan mengikuti Catatan. Nama yang belum cocok tetap memakai nama dari file TikTok.</p>
        <div class="overflow-x-auto"><table class="w-full min-w-[330px] text-left text-[10px]">
          <thead><tr class="border-b border-slate-700 text-slate-500"><th class="py-2 pr-2 font-medium">Nama produk</th><th class="px-2 text-right font-medium">Order</th><th class="px-2 text-right font-medium">Unit</th><th class="pl-2 text-right font-medium">Pendapatan</th></tr></thead>
          <tbody>${productRows.slice(0,50).map(p=>`<tr class="border-b border-slate-800/80"><td class="max-w-[145px] py-2 pr-2"><div class="break-words font-medium text-slate-200">${esc(p.name)}</div><span class="mt-0.5 inline-block rounded px-1.5 py-0.5 text-[9px] ${p.matched?'bg-emerald-900/40 text-emerald-300':'bg-slate-800 text-slate-500'}">${p.matched?'Sesuai Catatan':'Nama file'}</span></td><td class="px-2 text-right tabular-nums text-slate-300">${number(p.orders.size)}</td><td class="px-2 text-right tabular-nums text-slate-300">${number(p.units)}</td><td class="whitespace-nowrap pl-2 text-right tabular-nums text-emerald-300">${money(p.earnings)}</td></tr>`).join('')}</tbody>
        </table></div>
      </section>
      <section class="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
        <div class="flex items-center justify-between"><p class="text-xs font-bold text-white">Konten & data impor</p><span class="text-[10px] text-slate-500">${esc(report.importedAt||'')}</span></div>
        <div class="mt-2 grid grid-cols-2 gap-2"><div class="rounded-lg bg-slate-950/50 p-2"><p class="text-[10px] text-slate-500">Content ID unik</p><p class="mt-1 text-sm font-semibold text-white">${number(contents.size)}</p></div><div class="rounded-lg bg-slate-950/50 p-2"><p class="text-[10px] text-slate-500">Kolom terbaca</p><p class="mt-1 text-sm font-semibold text-white">${number(report.headers?.length||0)}</p></div></div>
        <p class="mt-2 text-[10px] text-slate-500">Impor ulang memperbarui baris yang sama. Data mentah tetap tersimpan untuk ekspor CSV.</p>
      </section>
      <div class="flex items-center justify-between gap-2"><span class="text-[10px] text-slate-500">Terakhir diperbarui: ${esc(report.importedAt||'—')}</span><button type="button" onclick="clearTikTokReport()" class="shrink-0 text-[10px] text-rose-400">Hapus laporan</button></div>`;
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
  window.importTikTokReport=importFile;
  window.exportTikTokReportCsv=exportCsv;
  window.clearTikTokReport=clearReport;
  window.renderTikTokReport=render;
  document.addEventListener('DOMContentLoaded',render);
})();