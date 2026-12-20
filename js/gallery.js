/* Daily Task Gallery — private per-user photo storage. */
(() => {
  'use strict';
  const BUCKET = 'daily-task-gallery';
  const $ = id => document.getElementById(id);
  let loaded = false;
  let busy = false;
  let previewUrl = null;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const setStatus = message => { const el=$('gallery-status'); if(el) el.textContent=message; };
  const client = () => window.supabaseClient || (typeof supabaseClient !== 'undefined' ? supabaseClient : null);
  function showPreview(url, name) {
    const modal=$('gallery-preview'), img=$('gallery-preview-image'), title=$('gallery-preview-title');
    if(!modal||!img) return;
    if(previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl=url; img.src=url; title.textContent=name||'Foto';
    modal.classList.remove('hidden'); modal.classList.add('flex');
  }
  window.closeGalleryPreview = function() {
    const modal=$('gallery-preview');
    if(modal){modal.classList.add('hidden');modal.classList.remove('flex');}
    const img=$('gallery-preview-image'); if(img) img.src='';
    if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl=null;}
  };
  function setBusy(value) {
    busy=value;
    const btn=$('gallery-upload-button');
    if(btn){btn.disabled=value;btn.textContent=value?'Mengunggah…':'＋ Upload foto';}
  }
  async function listPhotos() {
    const db=client(), user=typeof currentUser!=='undefined'?currentUser:null, host=$('gallery-grid');
    if(!db||!user||!host){setStatus('Masuk ke akun untuk membuka Galeri.');return;}
    setStatus('Memuat foto…');
    const {data,error}=await db.storage.from(BUCKET).list(String(user.id),{limit:200,sortBy:{column:'created_at',order:'desc'}});
    if(error) throw error;
    const files=(data||[]).filter(x=>x.name && !x.name.startsWith('.'));
    host.innerHTML='';
    if(!files.length){
      host.innerHTML='<div class="col-span-full rounded-xl border border-dashed border-slate-700 p-8 text-center"><div class="text-3xl mb-2">🖼️</div><p class="text-xs text-slate-300">Belum ada foto</p><p class="mt-1 text-[10px] text-slate-500">Upload foto apa saja untuk mulai mengisi Galeri.</p></div>';
      setStatus('0 foto'); loaded=true; return;
    }
    for(const file of files){
      const path=String(user.id)+'/'+file.name;
      const {data:signed,error:signedError}=await db.storage.from(BUCKET).createSignedUrl(path,3600);
      if(signedError) continue;
      const card=document.createElement('article');
      card.className='overflow-hidden rounded-xl border border-slate-700 bg-slate-900';
      const img=document.createElement('img');
      img.src=signed.signedUrl; img.alt=file.name; img.loading='lazy';
      img.className='aspect-square w-full object-cover bg-slate-800';
      img.addEventListener('click',()=>showPreview(signed.signedUrl,file.name));
      const footer=document.createElement('div'); footer.className='flex items-center justify-between gap-1 p-2';
      const name=document.createElement('span'); name.className='min-w-0 flex-1 truncate text-[9px] text-slate-400'; name.textContent=file.name;
      const del=document.createElement('button'); del.type='button'; del.className='rounded-md border border-rose-500/30 px-2 py-1 text-[10px] text-rose-300'; del.textContent='Hapus';
      del.addEventListener('click',()=>window.deleteGalleryPhoto(file.name));
      footer.append(name,del); card.append(img,footer); host.append(card);
    }
    setStatus(files.length+' foto');
    loaded=true;
  }
  window.renderGallery = async function(force=false) {
    if(busy) return;
    if(loaded&&!force) return;
    try { await listPhotos(); }
    catch(error){console.error('Gallery load error:',error);setStatus('Gagal memuat: '+(error.message||'periksa koneksi')); }
  };
  window.openGalleryPicker = function(){ if(!busy) $('gallery-file-input')?.click(); };
  window.uploadGalleryPhotos = async function(event) {
    const input=event?.target, files=Array.from(input?.files||[]);
    if(!files.length||busy) return;
    const db=client(), user=typeof currentUser!=='undefined'?currentUser:null;
    if(!db||!user){alert('Masuk ke akun terlebih dahulu.');if(input)input.value='';return;}
    const valid=files.filter(file=>file.type.startsWith('image/'));
    const tooLarge=valid.filter(file=>file.size>12*1024*1024);
    if(tooLarge.length){alert('Maksimal ukuran setiap foto 12 MB. '+tooLarge.length+' foto terlalu besar.');if(input)input.value='';return;}
    if(valid.length!==files.length){alert('Hanya file foto/gambar yang bisa diunggah.');}
    if(!valid.length){if(input)input.value='';return;}
    setBusy(true);setStatus('Mengunggah '+valid.length+' foto…');
    let success=0,failed=[];
    try {
      for(const file of valid){
        const ext=(file.name.split('.').pop()||'jpg').toLowerCase().replace(/[^a-z0-9]/g,'')||'jpg';
        const path=String(user.id)+'/'+Date.now()+'-'+Math.random().toString(36).slice(2,9)+'.'+ext;
        const {error}=await db.storage.from(BUCKET).upload(path,file,{contentType:file.type,upsert:false,cacheControl:'3600'});
        if(error) failed.push(file.name+': '+error.message); else success++;
      }
      loaded=false; await listPhotos();
      setStatus(success+' foto berhasil diunggah'+(failed.length?' · '+failed.length+' gagal':''));
      if(failed.length) alert('Sebagian foto gagal diunggah:\n'+failed.slice(0,3).join('\n'));
    } catch(error){setStatus('Upload gagal: '+(error.message||'periksa koneksi'));}
    finally{setBusy(false);if(input)input.value='';}
  };
  window.deleteGalleryPhoto = async function(name) {
    if(busy||!confirm('Hapus foto ini dari Galeri?')) return;
    const db=client(),user=typeof currentUser!=='undefined'?currentUser:null;
    if(!db||!user)return;
    setBusy(true);setStatus('Menghapus foto…');
    try{
      const {error}=await db.storage.from(BUCKET).remove([String(user.id)+'/'+name]);
      if(error)throw error;
      loaded=false;await listPhotos();
    }catch(error){alert('Gagal menghapus foto: '+(error.message||'periksa koneksi'));}
    finally{setBusy(false);}
  };
  window.addEventListener('online',()=>{if(document.getElementById('tab-gallery')&&!document.getElementById('tab-gallery').classList.contains('hidden')){loaded=false;window.renderGallery(true);}});
})();