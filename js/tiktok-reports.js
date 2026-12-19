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
  function render() {
    const host=$('tiktok-report-content'); if(!host) return;
    const report=currentReport();
    if(!report || !report.rows.length) {
      host.innerHTML='<div class="rounded-xl border border-slate-800 bg-slate-900/70 p-4 text-center"><div class="text-2xl mb-2">📂</div><p class="text-sm font-semibold text-slate-200">Belum ada laporan TikTok</p><p class="mt-1 text-xs text-slate-400">Pilih file ekspor pesanan TikTok Affiliate (.xlsx, .xls, atau .csv). Data akan dibaca otomatis.</p></div>';
      return;
    }
    const rows=report.rows;
    const paid=rows.filter(r=>statusGroup(r.status)==='paid');
    const uniqueOrders=new Set(rows.map(r=>r.orderId).filter(Boolean));
    const products=new Map();
    for(const r of rows){const key=r.productId||r.product;const p=products.get(key)||{name:r.product,orders:new Set(),units:0,gmv:0,earnings:0};if(r.orderId)p.orders.add(r.orderId);p.units+=r.quantity;p.gmv+=r.gmv;if(statusGroup(r.status)==='paid')p.earnings+=r.finalEarnings||r.actualCommission;products.set(key,p);}
    const productRows=[...products.values()].sort((a,b)=>b.earnings-a.earnings);
    const statusCounts={paid:0,excluded:0,processing:0,waiting:0,other:0};
    rows.forEach(r=>statusCounts[statusGroup(r.status)]++);
    const paidEarnings=paid.reduce((s,r)=>s+(r.finalEarnings||r.actualCommission),0);
    const gmv=rows.reduce((s,r)=>s+r.gmv,0);
    const units=rows.reduce((s,r)=>s+r.quantity,0);
    const contents=new Set(rows.map(r=>r.contentId).filter(Boolean));
    host.innerHTML=`
      <div class="flex items-center justify-between gap-2"><div class="min-w-0"><p class="text-sm font-bold text-white">Ringkasan laporan</p><p class="truncate text-[10px] text-slate-400">${esc(report.sourceName||'File TikTok')} · ${esc(report.importedAt||'')}</p></div><button type="button" onclick="exportTikTokReportCsv()" class="shrink-0 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-[11px] font-semibold text-slate-200">Ekspor CSV</button></div>
      <div class="grid grid-cols-2 gap-2">
        <div class="rounded-xl border border-slate-800 bg-slate-900 p-3"><p class="text-[10px] text-slate-400">Pesanan unik</p><p class="mt-1 text-xl font-bold text-white">${number(uniqueOrders.size)}</p></div>
        <div class="rounded-xl border border-slate-800 bg-slate-900 p-3"><p class="text-[10px] text-slate-400">Produk terjual</p><p class="mt-1 text-xl font-bold text-white">${number(units)}</p></div>
        <div class="rounded-xl border border-slate-800 bg-slate-900 p-3"><p class="text-[10px] text-slate-400">GMV terdata</p><p class="mt-1 text-base font-bold text-white">${money(gmv)}</p></div>
        <div class="rounded-xl border border-emerald-700/40 bg-emerald-950/20 p-3"><p class="text-[10px] text-emerald-300">Pendapatan final (lunas)</p><p class="mt-1 text-base font-bold text-emerald-200">${money(paidEarnings)}</p></div>
      </div>
      <div class="rounded-xl border border-slate-800 bg-slate-900 p-3"><p class="mb-2 text-xs font-bold text-white">Status pesanan · ${number(rows.length)} baris</p><div class="grid grid-cols-2 gap-y-2 text-xs"><span class="text-emerald-300">Dibayar</span><b class="text-right">${number(statusCounts.paid)}</b><span class="text-amber-300">Diproses</span><b class="text-right">${number(statusCounts.processing)}</b><span class="text-sky-300">Menunggu bayar</span><b class="text-right">${number(statusCounts.waiting)}</b><span class="text-rose-300">Tidak memenuhi / batal</span><b class="text-right">${number(statusCounts.excluded)}</b><span class="text-slate-400">Lainnya</span><b class="text-right">${number(statusCounts.other)}</b></div></div>
      <div class="rounded-xl border border-slate-800 bg-slate-900 p-3"><div class="mb-2 flex items-center justify-between"><p class="text-xs font-bold text-white">Produk berdasarkan pendapatan</p><span class="text-[10px] text-slate-500">${number(productRows.length)} produk</span></div><div class="overflow-x-auto"><table class="w-full text-left text-[11px]"><thead class="text-slate-500"><tr><th class="py-2 pr-3">Produk</th><th class="px-2 text-right">Pesanan</th><th class="px-2 text-right">Unit</th><th class="pl-2 text-right">Pendapatan</th></tr></thead><tbody>${productRows.slice(0,30).map(p=>`<tr class="border-t border-slate-800"><td class="max-w-[150px] py-2 pr-3 text-slate-200">${esc(p.name)}</td><td class="px-2 text-right">${number(p.orders.size)}</td><td class="px-2 text-right">${number(p.units)}</td><td class="pl-2 text-right text-emerald-300">${money(p.earnings)}</td></tr>`).join('')}</tbody></table></div></div>
      <div class="rounded-xl border border-slate-800 bg-slate-900 p-3"><p class="mb-2 text-xs font-bold text-white">Sumber konten</p><p class="text-sm text-slate-200">${number(contents.size)} Content ID unik</p><p class="mt-1 text-[10px] text-slate-500">Baris mentah tersimpan: ${number(rows.length)} · kolom asli: ${number(report.headers?.length||0)}</p></div>
      <div class="flex items-center justify-between gap-2"><p class="text-[10px] text-slate-500">Impor berikutnya akan memperbarui data yang sama, bukan menggandakan baris identik.</p><button type="button" onclick="clearTikTokReport()" class="shrink-0 text-[10px] text-rose-400">Hapus laporan</button></div>`;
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
      let headers=[],rawRows=[];
      const ext=(file.name.split('.').pop()||'').toLowerCase();
      if(ext==='csv'){
        const text=await file.text();
        const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/).filter(Boolean);
        const parseLine=line=>{const out=[];let cur='',quoted=false;for(let i=0;i<line.length;i++){const ch=line[i];if(ch==='"'&&line[i+1]==='"'&&quoted){cur+='"';i++;}else if(ch==='"')quoted=!quoted;else if(ch===','&&!quoted){out.push(cur);cur='';}else cur+=ch;}out.push(cur);return out;};
        headers=parseLine(lines.shift()||'');rawRows=lines.map(line=>{const a=parseLine(line),o={};headers.forEach((h,i)=>o[h]=a[i]??'');return o;});
      } else {
        await loadXlsx();
        const buffer=await file.arrayBuffer(),workbook=XLSX.read(buffer,{type:'array',cellDates:true});
        const sheet=workbook.Sheets[workbook.SheetNames[0]];
        if(!sheet)throw new Error('Sheet laporan kosong.');
        rawRows=XLSX.utils.sheet_to_json(sheet,{defval:'',raw:false});
        headers=rawRows.length?Object.keys(rawRows[0]):[];
      }
      if(!rawRows.length)throw new Error('File tidak berisi baris data.');
      const headerNorm=headers.map(norm);
      const orderHeader=headerNorm.some(h=>aliases.orderId.some(a=>norm(a)===h));
      const productHeader=headerNorm.some(h=>aliases.product.some(a=>norm(a)===h));
      if(!orderHeader||!productHeader)throw new Error('Kolom wajib Order ID dan Product Name tidak ditemukan. Pastikan file berasal dari ekspor pesanan TikTok Affiliate.');
      const incoming=rawRows.map(normalizeRow).filter(r=>r.orderId||r.product);
      const old=currentReport();
      const map=new Map((old?.rows||[]).map(r=>[recordKey(r),r]));
      let added=0,updated=0;
      for(const r of incoming){const k=recordKey(r);if(map.has(k))updated++;else added++;map.set(k,r);}
      const rows=[...map.values()];
      progressData[STORE_KEY]={version:1,sourceName:file.name,importedAt:new Date().toLocaleString('id-ID'),headers,rows};
      const saved=typeof saveData==='function'?await saveData():false;
      if(currentUser && typeof supabaseClient!=='undefined' && supabaseClient && saved!==true) say('Data terbaca, tetapi sinkronisasi cloud gagal. Periksa koneksi lalu coba impor/simpan lagi.',true);
      else say(`Berhasil membaca ${number(incoming.length)} baris. ${number(added)} baru, ${number(updated)} diperbarui; ${number(rows.length)} baris tersimpan.`);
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
    const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='Laporan_TikTok_Affiliate.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),500);
  }
  async function clearReport(){if(!currentReport())return;if(!confirm('Hapus seluruh data laporan TikTok yang tersimpan?'))return;delete progressData[STORE_KEY];if(typeof saveData==='function')await saveData();render();}
  window.importTikTokReport=importFile;
  window.exportTikTokReportCsv=exportCsv;
  window.clearTikTokReport=clearReport;
  window.renderTikTokReport=render;
  document.addEventListener('DOMContentLoaded',render);
})();