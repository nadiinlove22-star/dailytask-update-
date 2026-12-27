/* Daily Task diagnostic recorder.
 * Local-only, bounded, and privacy-aware: never records form values, passwords, tokens, or request bodies.
 */
(() => {
  'use strict';
  const KEY = 'dailyTaskDiagnosticLogsV1';
  const MAX = 2500;
  const recent = [];
  let activeTab = 'tasks';
  let mutationCount = 0;
  let mutationSample = [];
  let mutationTimer = 0;
  let lastTapAt = 0;
  const now = () => new Date().toISOString();
  const safe = value => {
    try { return String(value == null ? '' : value).replace(/\s+/g, ' ').slice(0, 180); }
    catch (_) { return ''; }
  };
  const read = () => {
    try {
      const value = JSON.parse(localStorage.getItem(KEY) || '[]');
      return Array.isArray(value) ? value : [];
    } catch (_) { return recent.slice(); }
  };
  const write = rows => {
    try { localStorage.setItem(KEY, JSON.stringify(rows.slice(-MAX))); }
    catch (err) { recent.push({at:now(),type:'log_storage_error',tab:activeTab,detail:safe(err && err.message)}); }
  };
  function record(type, detail, extra) {
    const item = {at:now(),type:safe(type),tab:activeTab,detail:safe(detail)};
    if (extra && typeof extra === 'object') {
      Object.keys(extra).slice(0,8).forEach(key => {
        const k=safe(key);
        if (!/password|token|secret|email|value|body|content/i.test(k)) item[k]=safe(extra[key]);
      });
    }
    recent.push(item);
    if (recent.length > 20) recent.shift();
    const rows=read(); rows.push(item); write(rows);
    return item;
  }
  const getTab = () => {
    const page=document.querySelector('.tab-page:not(.hidden)');
    if (page && page.id) return page.id.replace(/^tab-/,'');
    try { return localStorage.getItem('dailyTaskActiveTab') || activeTab; } catch (_) { return activeTab; }
  };
  const label = el => {
    if (!el) return '';
    return safe(el.getAttribute('aria-label') || el.getAttribute('title') || el.innerText || el.textContent || el.id || el.tagName)
      .replace(/\s+/g,' ').trim().slice(0,90);
  };
  const api = {
    record,
    getLogs: () => read(),
    clear() { try { localStorage.removeItem(KEY); } catch (_) {} recent.length=0; record('log_cleared','Log diagnostik dihapus oleh pengguna.'); },
    export() {
      const blob=new Blob([JSON.stringify(read(),null,2)],{type:'application/json'});
      const url=URL.createObjectURL(blob), a=document.createElement('a');
      a.href=url; a.download='daily-task-diagnostic-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),1000);
      record('log_exported','Log diagnostik diekspor.');
    },
    refresh() { renderLogPanel(); }
  };
  window.DailyTaskDiagnostics=api;
  activeTab=getTab();
  record('app_boot','Perekam diagnostik aktif.',{url:location.pathname,online:navigator.onLine,visibility:document.visibilityState});

  document.addEventListener('click', event => {
    const el=event.target && event.target.closest ? event.target.closest('button,a,[role="button"],[onclick]') : event.target;
    if (!el) return;
    const t=Date.now(); if (t-lastTapAt<35) return; lastTapAt=t;
    record('user_action',label(el),{element:el.id||el.tagName,action:el.getAttribute('onclick')||el.getAttribute('type')||''});
  }, true);
  document.addEventListener('change', event => {
    const el=event.target;
    if (!el || !/INPUT|SELECT|TEXTAREA/.test(el.tagName)) return;
    record('field_change','Kolom berubah (isi tidak direkam).',{element:el.id||el.name||el.tagName,fieldType:el.type||el.tagName});
  }, true);
  document.addEventListener('focusin', event => {
    const el=event.target;
    if (el && /INPUT|SELECT|TEXTAREA/.test(el.tagName)) record('field_focus','Kolom mendapat fokus.',{element:el.id||el.name||el.tagName,fieldType:el.type||el.tagName});
  }, true);

  function updateTab(reason) {
    const next=getTab();
    if (next!==activeTab) {
      const previous=activeTab; activeTab=next;
      record('tab_change',previous+' → '+next,{reason});
    }
  }
  document.addEventListener('click', event => {
    const nav=event.target && event.target.closest ? event.target.closest('[id^="nav-"]') : null;
    if (nav) setTimeout(()=>updateTab('navigation_click'),0);
  }, true);
  const tabObserver=new MutationObserver(()=>updateTab('tab_visibility_mutation'));
  const main=document.querySelector('main');
  if (main) tabObserver.observe(main,{subtree:true,attributes:true,attributeFilter:['class','hidden','style']});

  window.addEventListener('error', event => {
    const target=event.target;
    if (target && target!==window) {
      record('resource_error','Resource gagal dimuat.',{tag:target.tagName,source:target.src||target.href||''});
      return;
    }
    record('javascript_error',event.message||'Error tidak diketahui',{file:event.filename||'',line:event.lineno||0,column:event.colno||0});
  }, true);
  window.addEventListener('unhandledrejection', event => {
    const reason=event.reason;
    record('unhandled_rejection',reason && (reason.message||reason.name) || safe(reason) || 'Promise ditolak tanpa penanganan');
  });
  window.addEventListener('online',()=>record('network_online','Koneksi kembali online.'));
  window.addEventListener('offline',()=>record('network_offline','Koneksi terputus; aplikasi masuk mode offline.'));
  document.addEventListener('visibilitychange',()=>record('visibility_change','Visibilitas: '+document.visibilityState));
  window.addEventListener('focus',()=>record('window_focus','Aplikasi mendapat fokus.'));
  window.addEventListener('blur',()=>record('window_blur','Aplikasi kehilangan fokus.'));
  window.addEventListener('pageshow',e=>record('page_show','Halaman tampil kembali.',{persisted:e.persisted}));
  window.addEventListener('pagehide',e=>record('page_hide','Halaman ditinggalkan.',{persisted:e.persisted}));
  window.addEventListener('beforeunload',()=>record('page_unload','Halaman akan ditutup atau dimuat ulang.'));

  const originalConsoleError=console.error.bind(console);
  console.error=function(...args) {
    try { record('console_error',args.map(x=>x && (x.message||x.stack) || safe(x)).join(' | ').slice(0,500)); } catch (_) {}
    return originalConsoleError(...args);
  };
  const originalConsoleWarn=console.warn.bind(console);
  console.warn=function(...args) {
    try { record('console_warning',args.map(safe).join(' | ').slice(0,350)); } catch (_) {}
    return originalConsoleWarn(...args);
  };

  if (window.PerformanceObserver) {
    try {
      const observer=new PerformanceObserver(list=>list.getEntries().forEach(entry=>{
        if (entry.duration>=120) record('long_task','JavaScript memblokir UI selama '+Math.round(entry.duration)+' ms.',{duration:Math.round(entry.duration),start:Math.round(entry.startTime)});
      }));
      observer.observe({type:'longtask',buffered:true});
    } catch (_) {}
    try {
      const observer=new PerformanceObserver(list=>list.getEntries().forEach(entry=>{
        if (entry.value>=0.08) record('layout_shift','Perubahan layout terdeteksi.',{score:entry.value.toFixed(3),recentInput:entry.hadRecentInput});
      }));
      observer.observe({type:'layout-shift',buffered:true});
    } catch (_) {}
  }

  // Aggregate DOM churn rather than storing every mutation; useful for diagnosing blink/flicker without log floods.
  if (main) {
    const observer=new MutationObserver(records=>{
      mutationCount+=records.length;
      records.slice(0,4).forEach(r=>{
        const node=r.target && r.target.nodeType===1 ? r.target : r.target && r.target.parentElement;
        if(node && node.id && mutationSample.length<8 && !mutationSample.includes(node.id)) mutationSample.push(node.id);
      });
      if(!mutationTimer) mutationTimer=setTimeout(()=>{
        const count=mutationCount, sample=mutationSample.slice();
        mutationCount=0; mutationSample=[]; mutationTimer=0;
        if(count>=80) record('ui_mutation_burst','Perubahan DOM padat; kemungkinan render ulang/berkedip.',{mutations:count,areas:sample.join(',')});
      },1500);
    });
    observer.observe(main,{subtree:true,childList:true,attributes:true,characterData:false,attributeFilter:['class','style','hidden']});
  }

  function wrap(name, labelText) {
    const original=window[name];
    if(typeof original!=='function'||original.__diagnosticWrapped) return;
    const wrapped=function(...args) {
      const started=performance.now();
      record('process_start',labelText+' dimulai.');
      let result;
      try { result=original.apply(this,args); }
      catch(err) { record('process_error',labelText+' gagal: '+(err.message||err)); throw err; }
      if(result && typeof result.then==='function') {
        return result.then(value=>{
          const ms=Math.round(performance.now()-started);
          record('process_end',labelText+' selesai.',{durationMs:ms});
          if(ms>=1200) record('slow_process',labelText+' berjalan '+ms+' ms.',{durationMs:ms});
          return value;
        },err=>{
          record('process_error',labelText+' gagal: '+(err && (err.message||err)));
          throw err;
        });
      }
      const ms=Math.round(performance.now()-started);
      record('process_end',labelText+' selesai.',{durationMs:ms});
      if(ms>=1200) record('slow_process',labelText+' berjalan '+ms+' ms.',{durationMs:ms});
      return result;
    };
    wrapped.__diagnosticWrapped=true; window[name]=wrapped;
  }
  [
    ['switchTab','Pindah tab'],['saveData','Simpan data'],['syncLocalSnapshot','Sinkronisasi cloud'],
    ['loadDataFromSupabase','Muat data cloud'],['handleAuthSubmit','Proses login/daftar'],
    ['handleLogout','Logout'],['backupToInternalStorage','Backup data'],['restoreFromInternalStorage','Pulihkan backup'],
    ['saveNewTask','Tambah tugas'],['saveEditTask','Edit tugas'],['toggleCheck','Ubah status tugas'],
    ['incrementTask','Tambah progres tugas'],['decrementTask','Kurangi progres tugas'],
    ['deleteTask','Hapus tugas'],['resetCurrentDay','Reset progres harian'],
    ['saveNotes','Simpan catatan'],['saveNoteEditor','Simpan editor catatan'],['copyNote','Salin caption/link'],
    ['moveNote','Pindah urutan catatan'],['deleteNote','Hapus catatan'],
    ['saveProductEditor','Simpan produk Analisa'],['deleteAnalysisProduct','Hapus produk Analisa'],
    ['saveContentStock','Simpan stok konten'],['cancelActiveContentStock','Batalkan stok aktif'],
    ['finishActiveContentStock','Selesaikan stok aktif'],['saveAffiliateScheduleSettings','Simpan pengaturan Jadwal'],
    ['scheduleAffiliateRecommendation','Jadwalkan rekomendasi'],['toggleAffiliateSlotDone','Ubah status upload Jadwal'],
    ['applyGeneratedNoteCaptions','Terapkan caption Gemini'],['applyPerformanceCaptionRecommendations','Terapkan rekomendasi AI'],
    ['runNoteCaptionPerformanceAI','Analisa performa caption AI'],['generateNoteCaptions','Buat caption Gemini'],
    ['importTikTokReport','Impor laporan TikTok'],['clearReport','Hapus laporan'],['exportCsv','Ekspor laporan'],
    ['renderTodoList','Render Tugas'],['renderNotes','Render Catatan'],['renderAnalysisTab','Render Analisa'],
    ['renderTikTokReport','Render Laporan'],['renderAffiliateSchedule','Render Jadwal']
  ].forEach(([name,title])=>wrap(name,title));

  function renderLogPanel() {
    const host=document.getElementById('diagnostic-log-list');
    const count=document.getElementById('diagnostic-log-count');
    if(!host) return;
    const rows=read(), visible=rows.slice(-120).reverse();
    if(count) count.textContent=rows.length+' catatan tersimpan · menampilkan '+visible.length+' terbaru';
    host.replaceChildren();
    if(!visible.length) { const p=document.createElement('p');p.className='text-xs text-slate-400';p.textContent='Belum ada log.';host.appendChild(p);return; }
    const frag=document.createDocumentFragment();
    visible.forEach(item=>{
      const row=document.createElement('div');row.className='rounded-lg border border-slate-800 bg-slate-950/40 p-2';
      const head=document.createElement('div');head.className='flex items-center justify-between gap-2 text-[10px]';
      const type=document.createElement('strong');type.className='text-emerald-300';type.textContent=item.type||'event';
      const time=document.createElement('span');time.className='text-slate-500';time.textContent=item.at?new Date(item.at).toLocaleString('id-ID'):'';
      const body=document.createElement('p');body.className='mt-1 break-words text-[11px] text-slate-300';body.textContent=(item.tab?'['+item.tab+'] ':'')+(item.detail||'');
      head.append(type,time);row.append(head,body);frag.appendChild(row);
    });
    host.appendChild(frag);
  }
  window.refreshDiagnosticLogs=renderLogPanel;
  document.addEventListener('click',event=>{
    const id=event.target && event.target.closest ? event.target.closest('#diagnostic-log-refresh,#diagnostic-log-export,#diagnostic-log-clear') : null;
    if(!id) return;
    if(id.id==='diagnostic-log-refresh') renderLogPanel();
    if(id.id==='diagnostic-log-export') api.export();
    if(id.id==='diagnostic-log-clear' && confirm('Hapus semua log diagnostik di perangkat ini?')) { api.clear(); renderLogPanel(); }
  });
  document.addEventListener('click',event=>{
    if(event.target && event.target.closest && event.target.closest('#nav-settings')) setTimeout(renderLogPanel,80);
  });
  record('diagnostic_ready','Pemantauan aktivitas dan error aktif.');
})();