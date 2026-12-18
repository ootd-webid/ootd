import {catalogSizes} from '../lib/catalog-sizes';
import {StudioNotice} from './studio-notice';
import {StudioHelp} from './studio-help';
import './product-toolbar.css';
import {videoRenditionLimit} from '../lib/video-policy';
import {prepareVideo,beginVideoAudio} from './video';
import {snapshotVideoFile} from '../lib/video-file-snapshot';
import {prepareUploadVideo,uploadVideoMime,videoUploadLimit} from '../lib/prepare-upload-video';
import {mp4Download} from '../lib/mp4-download';
import type {VideoBucket} from '../lib/video-resumable';
import {reliableVideoUpload,sdkVideoUpload,relayVideoUpload,VideoConfirmationError} from '../lib/video-upload';
import publicProject from '../config/public-project.json';
import {masterBucket,videoMasterPath,mediaExtension} from '../lib/media-master';
import {downloadProductMaster} from './drive-archive';
import {masterDownloadSummary} from '../lib/drive-master-download';
import {VideoUploadProgress,type VideoUploadState} from './video-upload-progress';
import {changeVideoPaths,validOwnedVideo} from '../lib/media-edit';
import {productVideos,maxProductVideos} from '../lib/media-library';
import {ensureStorageSpace,readStorageUsage} from './storage-budget';
import {VisualAnalysis} from './visual-analysis';
import {saveFile,zipFiles} from './download-photos';
import {useEffect,useMemo,useRef,useState} from 'react';
import {readyCaptions} from '../supabase/functions/ootd-caption/ready-captions';
import {z} from 'zod';
import {requireAdmin} from './auth';
import type {ProductShortcut} from './overview';
import {stalePriceDate} from './studio-data';
import {Gallery} from './gallery';
import {DownloadMedia} from './download-media';
import {ContentPlanner} from './content-planner';
import {AffiliateContent,type CaptionSessions} from './affiliate-content';
import {recordCopy,activityLabels} from './activity';
import {Icon,type Platform} from './studio-icons';
import {StudioModal} from './studio-modal';
import {autoCategoryProductInput,affiliateMarketplace} from '../lib/product-input';
import {marketplaceLabels,marketplaces,pastedMarketplaceLink} from '../lib/affiliate-marketplace';
import {importProductInfo,autoCategory,marketQueue,type MarketData} from './auto-category';
import {MarketReview} from './market-review';
import {ProductResearchPanel} from './product-research-panel';
import {audienceLabels,isAudience,type Audience} from '../supabase/functions/ootd-caption/audience';
import {PRODUCT_PAGE_SIZE} from '../lib/admin-ui';
import {localClassification,requireVersion} from '../lib/product-write';
type Category={id:string;name:string};
type Product={first_published_at?:string|null;updated_at?:string;audience?:Audience;slug?:string;product_images?:{id:string;url:string;position:number}[];video_path?:string|null;video_paths?:string[];id:string;name:string;affiliate_url:string;marketplace:string;marketplace_links?:Record<string,string>;category_id:string;price:number;note:string;sizes:string[];colors:string[];status:string;price_checked_at:string|null;deleted_at:string|null};
const statuses:Record<string,string>={draft:'Draf',active:'Tayang',hidden:'Tersembunyi',soldout:'Habis'};
const format=(n:number)=>'Rp'+n.toLocaleString('id-ID');
async function syncTitleAlt(sb:Awaited<ReturnType<typeof requireAdmin>>,id:string,previous:string,next:string){if(previous===next)return;try{const r=await sb.from('product_images').update({alt:next}).eq('product_id',id).eq('alt',previous);if(r.error)console.warn('ootd-studio: generated alt sync failed');}catch{console.warn('ootd-studio: generated alt sync failed');}}
async function localCategory(sb:Awaited<ReturnType<typeof requireAdmin>>,name:string,note:string,contributor=false){
 const fallback=localClassification(name,note);
 for(const choice of [{slug:fallback.slug,name:fallback.label},{slug:'lainnya',name:'Lainnya'}]){
  const found=await sb.from('categories').select('id,name,is_visible').eq('slug',choice.slug).maybeSingle();if(found.error)throw Error('Kategori lokal tidak dapat diperiksa.');
  if(found.data){if(found.data.is_visible)return {...found.data,audience:fallback.audience};continue;}
  if(contributor)continue;
  const saved=await sb.from('categories').upsert({...choice,position:40,is_visible:true},{onConflict:'slug',ignoreDuplicates:true});if(saved.error)throw Error('Kategori lokal gagal disimpan.');
  const row=await sb.from('categories').select('id,name,is_visible').eq('slug',choice.slug).maybeSingle();if(row.error)throw Error('Kategori lokal tidak dapat diperiksa.');if(row.data?.is_visible)return {...row.data,audience:fallback.audience};
 }
 throw Error('Kategori terkait dan Lainnya disembunyikan. Aktifkan kategori melalui pengaturan.');
}
export function Products({account,shortcut={},onUnsavedChange,contributor=false}:{account:string;shortcut?:ProductShortcut;onUnsavedChange?:(value:boolean)=>void;contributor?:boolean}){
 const params=new URLSearchParams(location.search);
 const [share,setShare]=useState<{product:Product;mode:Platform|'media'|'manage-photos'|'planner'}|null>(null),[covers,setCovers]=useState<Record<string,string>>({}),[menu,setMenu]=useState<string|null>(null);
 const [contributors,setContributors]=useState<Record<string,string>>({});
 const [editable,setEditable]=useState<Record<string,boolean>>({});
 const [trash,setTrash]=useState<Product|null>(null);
 const [marketReview,setMarketReview]=useState<{product:Product;data?:MarketData}|null>(null);
 const [queued,setQueued]=useState<Record<string,{data:MarketData;checkedAt:string}>>({});
 const [listView,setListView]=useState(false);
 const [returnId,setReturnId]=useState('');
 const [draftState,setDraftState]=useState('');
 const draftKey=(id:string)=>'ootd:editor:'+account+':'+id;
 function clearDraft(id:string){try{localStorage.removeItem(draftKey(id));}catch{}setDraftState('');}
 const [dirty,setDirty]=useState(false),[leaveEditor,setLeaveEditor]=useState(false);
 useEffect(()=>{onUnsavedChange?.(dirty);return()=>onUnsavedChange?.(false);},[dirty,onUnsavedChange]);
 useEffect(()=>{if(!dirty)return;const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty]);
 const [editorRevision,resetEditor]=useState(0);
 const [mediaBusy,setMediaBusy]=useState(false);
 const [audience,setAudience]=useState(()=>{const v=params.get('segmen');return isAudience(v)?v:'';});
 useEffect(()=>{if(!menu)return;const outside=(event:PointerEvent)=>{const el=event.target;if(el instanceof Element&&!el.closest('.card-menu, .card-action-more, .card-more'))setMenu(null);};const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')setMenu(null);};document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};},[menu]);
 const [reviewFilter,setReviewFilter]=useState(!contributor&&(shortcut.mode==='photo'||shortcut.mode==='price')?shortcut.mode:'');
 const [coverage,setCoverage]=useState<{name:string;sizes:string[];colors:string[];note:string}[]|null>(null);
 async function auditCatalog(){
  try{
   const sb=await requireAdmin();
   const r=await sb.from('products').select('name,sizes,colors,note').eq('status','active').is('deleted_at',null).order('name').limit(1000);
   if(r.error)throw r.error;
   setCoverage(r.data);
  }catch{setMsg('Kelengkapan katalog belum dapat dimuat.');}
 }
 const [rows,setRows]=useState<Product[]>([]),[categories,setCategories]=useState<Category[]>([]),[count,setCount]=useState(0),[page,setPage]=useState(1),[query,setQuery]=useState(params.get('cari')??''),[search,setSearch]=useState(params.get('cari')??''),[status,setStatus]=useState(()=>{const v=params.get('status')??'';return contributor&&!['','draft','active','soldout'].includes(v)?'':v;}),[category,setCategory]=useState(params.get('kategori')??''),[sort,setSort]=useState(params.get('urut')??'baru'),[edit,setEdit]=useState<Product|'new'|null>(shortcut.mode==='new'?'new':null),[pending,setPending]=useState(true),[msg,setMsg]=useState(''),[success,setSuccess]=useState(''),[revision,reload]=useState(0);
 useEffect(()=>{
  if(!returnId||edit||pending)return;
  const frame=requestAnimationFrame(()=>{
   const card=document.getElementById('saved-'+returnId);
   if(card){card.focus({preventScroll:true});card.scrollIntoView({block:'center',behavior:'instant'});}
   setReturnId('');
  });
  return ()=>cancelAnimationFrame(frame);
 },[returnId,edit,pending,rows]);
 const captionSessions=useRef<CaptionSessions>(new Map());
 const captionPacks=useMemo(()=>new Map([...rows,...(edit&&edit!=='new'?[edit]:[])].filter(p=>!p.deleted_at).map(p=>[p.id,readyCaptions({...p,category:categories.find(c=>c.id===p.category_id)?.name})])),[rows,edit,categories]);
 useEffect(()=>{
  const url=new URL(location.href);
  for(const [key,value] of Object.entries({cari:search,status,kategori:category,segmen:audience,urut:sort==='baru'?'':sort})){
   if(value)url.searchParams.set(key,value);else url.searchParams.delete(key);
  }
  if(!reviewFilter&&['photo','price'].includes(url.searchParams.get('tinjau')??''))url.searchParams.delete('tinjau');
  history.replaceState(null,'',url);
 },[search,status,category,audience,sort,reviewFilter]);
 useEffect(()=>{
  if(!shortcut.id)return;
  let alive=true;
  void (async()=>{const client=await requireAdmin();const access=await client.rpc('ootd_can_edit_product',{target:shortcut.id});if(access.error||access.data!==true)throw Error('Produk bukan milik akun Anda.');const result=await client.from('products').select('*').eq('id',shortcut.id).is('deleted_at',null).single();if(contributor&&result.data?.status!=='draft')throw Error('Produk yang telah tayang hanya dapat disunting Owner.');
   if(result.error)throw Error('Produk tidak tersedia.');if(alive)setEdit(result.data);
  })().catch(()=>{if(alive)setMsg('Produk tidak tersedia.');});
  return()=>{alive=false;};
 },[shortcut.id]);
 useEffect(()=>{let alive=true,loaded=false;setPending(true);setRows([]);setCount(0);setMsg('');setQueued({});setContributors({});setEditable({});
 (async()=>{const sb=await requireAdmin();let q=sb.from('products').select('id,slug,name,affiliate_url,marketplace,marketplace_links,category_id,audience,price,note,sizes,colors,status,price_checked_at,first_published_at,updated_at,deleted_at,video_path,video_paths,product_images(id,url,position)',{count:'exact'});
 q=status==='sampah'?q.gte('deleted_at',new Date(Date.now()-30*86400000).toISOString()):q.is('deleted_at',null);
 if(reviewFilter==='photo')q=q.is('product_images',null);
 if(reviewFilter==='price')q=q.eq('status','active').lte('first_published_at',stalePriceDate()).or('price_checked_at.is.null,price_checked_at.lt.'+stalePriceDate());
 if(status&&status!=='sampah')q=q.eq('status',status);
 else if(contributor)q=q.in('status',['active','soldout']).not('first_published_at','is',null);
 if(category)q=q.eq('category_id',category);
 if(audience)q=q.eq('audience',audience);
 if(search)q=q.ilike('name','%'+search.replace(/[\\%_]/g,'\\$&')+'%');
 const [p,c]=await Promise.all([q.order(sort==='baru'?'created_at':sort.startsWith('harga')?'price':'name',{ascending:!['baru','harga-tinggi'].includes(sort)}).order('id').range((page-1)*PRODUCT_PAGE_SIZE,page*PRODUCT_PAGE_SIZE-1),sb.from('categories').select('id,name').order('position').order('id')]);
 if(p.error||c.error)throw Error('Daftar produk atau kategori gagal dimuat.');
 loaded=true;if(alive){setRows(p.data);setCategories(c.data);setCount(p.count??0);setCovers({});setPending(false);}
 if(p.data.length)void sb.rpc('ootd_product_permissions',{targets:p.data.map(row=>row.id)}).then(result=>{if(alive&&!result.error&&Array.isArray(result.data)){const entries=result.data as {product_id:string;editable:boolean;contributor:string|null}[];setEditable(Object.fromEntries(entries.map(x=>[x.product_id,x.editable])));setContributors(Object.fromEntries(entries.filter(x=>x.contributor!==null).map(x=>[x.product_id,x.contributor as string])));}});
 if(!contributor)void marketQueue(p.data.filter(row=>row.status==='active'&&!row.deleted_at).map(row=>row.id)).then(items=>{if(alive)setQueued(Object.fromEntries(items.map(x=>[x.product_id,{data:x.market_data,checkedAt:x.checked_at}])));}).catch(()=>{});
 const photos=p.data.flatMap(row=>{const photo=[...(row.product_images??[])].sort((a,b)=>a.position-b.position)[0];return photo&&photo.url===row.id+'/'+photo.id+'-1080.webp'?[{id:row.id,path:photo.url.replace(/-1080\.webp$/,'-360.webp')}]:[];});
 if(photos.length){const signed=await sb.storage.from('fashion-images').createSignedUrls(photos.map(p=>p.path),1800);if(alive&&!signed.error)setCovers(Object.fromEntries(photos.flatMap((p,i)=>signed.data?.[i]?.signedUrl?[[p.id,signed.data[i].signedUrl]]:[])));}
 })().catch(()=>{if(alive&&!loaded)setMsg('Daftar produk gagal dimuat. Periksa sesi dan koneksi.');}).finally(()=>{if(alive&&!loaded)setPending(false);});return()=>{alive=false;};
 },[page,search,status,category,audience,sort,revision,reviewFilter,contributor]);
 async function save(f:FormData){
  if(pending||mediaBusy||!edit)return;setPending(true);setMsg('');setSuccess('');
  try{
   if(contributor)f.set('status','draft');
   const p=autoCategoryProductInput.safeParse(Object.fromEntries(f));if(!p.success)throw Error('Periksa nama, harga, status dan tautan sesuai marketplace.');
   const marketplace_links:Record<string,string>={};
   for(const market of marketplaces){const value=String(f.get('marketplace_link_'+market)??'').trim();if(market===p.data.marketplace||!value)continue;if(value.length>4096||affiliateMarketplace(value)!==market)throw Error(market==='tiktok_shop'?'Gunakan satu tautan HTTPS TikTok Shop, misalnya vt.tiktok.com atau vt.tokopedia.com/t/…':'Tautan '+marketplaceLabels[market]+' tidak valid.');marketplace_links[market]=value;}
   const sb=await requireAdmin();const old=edit==='new'?null:edit;
   const contentChanged=!old||old.name!==p.data.name||old.note!==p.data.note||old.affiliate_url!==p.data.affiliate_url;
   const needsClassification=contentChanged||!old?.audience||old.audience==='unknown';
   let aiUnavailable=false;let classified:Awaited<ReturnType<typeof autoCategory>>|null=null;
   if(needsClassification)try{classified=await autoCategory(p.data.name,p.data.note,p.data.affiliate_url,contentChanged&&f.get('optimize_title')==='on');}catch{aiUnavailable=true;}
   const local=!classified&&needsClassification?await localCategory(sb,p.data.name,p.data.note,contributor):null;
   const category_id=classified?.category_id??local?.id??old?.category_id;if(!category_id)throw Error('Kategori belum tersedia.');
   if(local)setCategories(list=>list.some(c=>c.id===local.id)?list:[...list,{id:local.id,name:local.name}]);
   if(classified)setCategories(list=>list.some(c=>c.id===classified.category_id)?list:[...list,{id:classified.category_id,name:classified.name}]);
   const values={...p.data,marketplace_links,name:classified?.optimized_name??p.data.name,category_id,audience:classified?.audience??local?.audience??old?.audience??'unknown',...(!old||old.price!==p.data.price?{price_checked_at:new Date().toISOString()}:{})};
   const slug=(values.name.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'produk')+'-'+crypto.randomUUID().slice(0,8);
   const r=old?await sb.from('products').update(values).eq('id',old.id).eq('updated_at',requireVersion(old.updated_at)).is('deleted_at',null).select('id,updated_at,first_published_at,slug').single():await sb.from('products').insert({...values,slug}).select('id,updated_at,first_published_at,slug').single();
   if(r.error)throw Error(old?'Produk berubah atau gagal disimpan. Muat ulang sebelum mencoba lagi.':'Produk gagal disimpan. Periksa kategori dan coba lagi.');
   if(old)await syncTitleAlt(sb,old.id,old.name,values.name);
   const saved={...old,...values,...r.data!,price_checked_at:values.price_checked_at??old?.price_checked_at??null,deleted_at:null};clearDraft(old?.id??'new');setDirty(false);
   if(old){
    setListView(false);setMenu(null);
    setRows(prev=>prev.some(row=>row.id===saved.id)?prev.map(row=>row.id===saved.id?saved:row):[saved,...prev]);
    setReturnId(saved.id);closeEditor(false);
   }else{setEdit(saved);resetEditor(n=>n+1);}
   const md=classified?.market_data;if(classified?.link_status==='retrieved'&&md&&(md.price!==null||md.sizes.length||md.colors.length||md.description))setMarketReview({product:saved,data:md});
   setSuccess(classified?'Produk disimpan · '+(classified.optimized_name&&classified.optimized_name!==p.data.name?'Judul SEO diperbarui · ':'')+(classified.link_status==='retrieved'?'URL produk terbaca · ':classified.link_status==='unavailable'?'URL tidak terverifikasi, pakai data admin · ':'')+classified.name+' · '+audienceLabels[classified.audience]:aiUnavailable?'Produk disimpan. Kategori ditentukan dari kata kunci produk.':'Produk disimpan.');
  }catch(e){setMsg(e instanceof Error?e.message:'Gagal menyimpan produk.');}finally{setPending(false);}
 }
 async function recategorize(p:Product){if(pending)return;setMenu(null);setPending(true);setMsg('');setSuccess('');try{const selected=await autoCategory(p.name,p.note,p.affiliate_url,true);const sb=await requireAdmin();const r=await sb.from('products').update({name:selected.optimized_name??p.name,category_id:selected.category_id,audience:selected.audience}).eq('id',p.id).eq('updated_at',requireVersion(p.updated_at)).is('deleted_at',null).select('id,updated_at').single();if(r.error)throw Error('Produk berubah atau optimasi gagal disimpan. Muat ulang.');await syncTitleAlt(sb,p.id,p.name,selected.optimized_name??p.name);const md=selected.market_data;if(selected.link_status==='retrieved'&&md&&(md.price!==null||md.sizes.length||md.colors.length||md.description))setMarketReview({product:{...p,name:selected.optimized_name??p.name,category_id:selected.category_id,audience:selected.audience,updated_at:r.data.updated_at},data:md});setSuccess('Optimasi produk · '+(selected.link_status==='retrieved'?'URL terbaca · ':selected.link_status==='unavailable'?'Data admin · ':'')+selected.name+' · '+audienceLabels[selected.audience]);reload(n=>n+1);}catch(e){setMsg(e instanceof Error?e.message:'Kategori gagal diperbarui.');}finally{setPending(false);}}
 async function change(p:Product,action:'trash'|'restore'|'check'|'active'|'hidden'){
  if(contributor)return;
  if(pending||!z.uuid().safeParse(p.id).success)return;
  setMenu(null);
  setPending(true);setMsg('');setSuccess('');
  try{const sb=await requireAdmin();const now=new Date();const v=action==='trash'?{deleted_at:now.toISOString()}:action==='restore'?{deleted_at:null,status:'hidden'}:action==='check'?{price_checked_at:now.toISOString()}:{status:action};
   const q=sb.from('products').update(v).eq('id',p.id).eq('updated_at',requireVersion(p.updated_at));
   const r=await (action==='restore'?q.gte('deleted_at',new Date(now.getTime()-30*86400000).toISOString()):q.is('deleted_at',null)).select('id').single();
   if(r.error)throw Error('Produk tidak dapat diperbarui. Muat ulang.');
   setSuccess('Produk diperbarui.');setPage(1);reload(n=>n+1);
  }catch(e){setMsg(e instanceof Error?e.message:'Gagal memperbarui produk.');}finally{setPending(false);}
 }
 function closeEditor(refresh=true){setDraftState("");setDirty(false);setLeaveEditor(false);setEdit(null);const url=new URL(location.href);url.searchParams.delete('produk');if(url.searchParams.get('tinjau')==='new')url.searchParams.delete('tinjau');history.replaceState(null,'',url);setMsg('');if(refresh)reload(n=>n+1);}
 return <>
 {leaveEditor&&<StudioModal title="Tinggalkan perubahan yang belum disimpan?" close={()=>setLeaveEditor(false)}><p>Perubahan pada formulir produk belum disimpan. Media yang sudah diunggah tetap tersimpan.</p><div className="chips"><button className="btn alt" onClick={()=>setLeaveEditor(false)}>Batal</button><button className="btn" onClick={()=>closeEditor()}>Tinggalkan editor</button><button className="btn alt" onClick={()=>{if(edit)clearDraft(edit==='new'?'new':edit.id);closeEditor();}}>Buang draf</button></div></StudioModal>}
 <StudioNotice message={msg||success} tone={msg?'error':'success'} title={msg?'Periksa produk':undefined}/>
 {share&&(!contributor||share.mode!=='media')&&<StudioModal title={share.mode==='media'?'Unduh Media':share.mode==='manage-photos'?'Kelola foto':share.mode==='planner'?'Content Planner':'Salin Caption Afiliasi'} subtitle={share.product.name} image={covers[share.product.id]} close={()=>setShare(null)}>{share.mode==='media'?<DownloadMedia id={share.product.id}/>:share.mode==='manage-photos'?<Gallery id={share.product.id} allowDownload={!contributor} onChange={()=>reload(n=>n+1)}/>:share.mode==='planner'?<ContentPlanner key={share.product.id} product={{...share.product,category:categories.find(c=>c.id===share.product.category_id)?.name}}/>:<AffiliateContent key={share.product.id+'-'+share.mode} product={share.product} sessions={captionSessions.current} prepared={captionPacks.get(share.product.id)??readyCaptions({...share.product,category:categories.find(c=>c.id===share.product.category_id)?.name})} initialPlatform={share.mode}/>}</StudioModal>}
 {marketReview&&<StudioModal title="Rekomendasi data marketplace" subtitle={marketReview.product.name} close={()=>setMarketReview(null)}><MarketReview product={marketReview.product} initial={marketReview.data} done={updates=>{const id=marketReview.product.id;setMarketReview(null);setEdit(old=>old&&old!=='new'&&old.id===id?{...old,...updates}:old);resetEditor(n=>n+1);setSuccess('Data marketplace diperbarui.');reload(n=>n+1);}}/></StudioModal>}
 {trash&&!contributor&&<StudioModal title="Arsipkan produk?" subtitle={trash.name} close={()=>setTrash(null)}><p>Produk dapat dipulihkan dari Sampah selama 30 hari.</p><div className="chips"><button className="btn alt" onClick={()=>setTrash(null)}>Batal</button><button className="btn" onClick={()=>{const p=trash;setTrash(null);void change(p,'trash');}}>Arsipkan</button></div></StudioModal>}
 {edit?<section className="product-workspace"><div className="section-head"><div><h2>{edit==='new'?'Tambah produk':'Edit produk'}</h2>{dirty&&<small role="status">{draftState||'Perubahan belum disimpan'}</small>}{pending&&<small role="status">Memproses…</small>}</div><div className="chips">{(edit==='new'||edit.status==='draft')&&<button className="btn alt" form="studio-product" name="draft" disabled={pending||mediaBusy}>Simpan draf</button>}{!contributor&&(edit==='new'||edit.status==='draft')&&<button className="btn" form="studio-product" name="publish" disabled={pending||mediaBusy}>Tayangkan</button>}{!contributor&&edit!=='new'&&edit.status!=='draft'&&<button className="btn admin-primary" form="studio-product" disabled={pending||mediaBusy}>Simpan perubahan</button>}{edit!=='new'&&<button type="button" className="btn alt" onClick={()=>{setShare({product:edit,mode:'shopee'});}}>Caption &amp; link</button>}{edit!=='new'&&<button type="button" className="btn alt" onClick={()=>setShare({product:edit,mode:'planner'})}>Content Planner</button>}<a className="btn alt jump-preview" href="#buyer-preview">Lihat pratinjau</a><button className="btn alt" disabled={pending||mediaBusy} onClick={()=>{if(dirty)setLeaveEditor(true);else closeEditor();}}>Kembali</button></div></div><Editor dirty={dirty} draftKey={draftKey(edit==='new'?'new':edit.id)} report={setDraftState} contributor={contributor} key={(edit==='new'?'new':edit.id)+'-'+editorRevision} product={edit==='new'?undefined:edit} categories={categories} pending={pending} save={save} onDirty={()=>setDirty(true)} onMediaBusy={setMediaBusy} onVideoVersion={(version,paths)=>setEdit(old=>old&&old!=='new'&&edit!=='new'&&old.id===edit.id?{...old,updated_at:version,video_path:paths[0]??null,video_paths:paths}:old)}/></section>:<>
 <div className="studio-catalog-toolbar"><div className="studio-catalog-search-row"><form className="catalog-search" onSubmit={e=>{e.preventDefault();setSearch(query.trim().slice(0,200));setPage(1);}}><input aria-label="Cari produk" placeholder="Cari produk" value={query} maxLength={200} onChange={e=>setQuery(e.target.value)}/><button type="submit" aria-label="Cari"><Icon name="search"/></button></form><details className="studio-filter"><summary aria-label="Filter" title="Filter"><Icon name="filter"/>{(category||audience||status||reviewFilter)&&<span className="studio-filter-count">{[category,audience,status,reviewFilter].filter(Boolean).length}</span>}</summary><div className="studio-filter-fields"><select aria-label="Kategori" value={category} onChange={e=>{setCategory(e.target.value);setPage(1);}}><option value="">Semua kategori</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select><select aria-label="Segmen produk" value={audience} onChange={e=>{const v=e.target.value;setAudience(isAudience(v)?v:'');setPage(1);}}><option value="">Semua segmen</option>{Object.entries(audienceLabels).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select><select aria-label="Status produk" value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}}><option value="">Semua status</option>{Object.entries(statuses).map(([v,l])=><option key={v} value={v}>{l}</option>)}{!contributor&&<option value="sampah">Sampah</option>}</select>{!contributor&&<label className="check"><input type="checkbox" checked={reviewFilter==='price'} onChange={e=>{setReviewFilter(e.target.checked?'price':'');setPage(1);}}/>Harga perlu ditinjau</label>}</div></details><button type="button" className="studio-icon" title="Muat ulang / reset filter" aria-label="Muat ulang produk" disabled={pending} onClick={()=>{setQuery('');setSearch('');setCategory('');setAudience('');setStatus('');setSort('baru');setReviewFilter('');setPage(1);reload(n=>n+1);}}><Icon name="refresh"/></button></div><button className="btn studio-add" disabled={pending} onClick={()=>{setEdit('new');setMsg('');setSuccess('');}}><Icon name="plus"/> Tambah produk</button></div>
 {!contributor&&<details className="studio-advanced" style={{gridColumn:'1 / -1'}} onToggle={e=>{if(e.currentTarget.open)void auditCatalog();}}><summary>Kelengkapan katalog</summary>
 {coverage&&<><p>{coverage.length} produk aktif · {coverage.filter(p=>!p.sizes.length).length} tanpa ukuran · {coverage.filter(p=>!p.colors.length).length} tanpa warna</p>
 <div style={{maxHeight:300,overflowY:'auto'}}>{coverage.filter(p=>!p.sizes.length||!p.colors.length).map((p,i)=><p key={i}><strong>{p.name}</strong><br/>{!p.sizes.length&&('Ukuran · '+(catalogSizes(p.note??'').map(f=>f.value).join(', ')||'Perlu diperiksa'))}{!p.colors.length&&' · Warna belum diisi'}</p>)}</div><small>Usulan diambil dari deskripsi. Buka editor untuk meninjau sebelum menyimpan.</small></>}</details>}
 <div className="studio-status-filters" role="group" aria-label="Filter cepat status">
  {([['','Semua'],['active','Aktif'],['draft','Draf']] as const).map(([value,label])=><button key={label} type="button" className="chip" aria-pressed={status===value} onClick={()=>{setStatus(value);setPage(1);}}>{label}</button>)}
 </div>
 <div className="studio-grid-tools"><span>{count>0?count+' produk':''}</span><div><select aria-label="Urutkan" value={sort} onChange={e=>{setSort(e.target.value);setPage(1);}}><option value="baru">Terbaru</option><option value="nama">Nama</option><option value="harga">Harga terendah</option><option value="harga-tinggi">Harga tertinggi</option></select><div className="view-switch"><button type="button" className="studio-icon" aria-label="Tampilan grid" aria-pressed={!listView} onClick={()=>setListView(false)}><Icon name="category"/></button><button type="button" className="studio-icon" aria-label="Tampilan daftar" aria-pressed={listView} onClick={()=>setListView(true)}><Icon name="menu"/></button></div></div></div>
 {reviewFilter&&<p className="muted">{reviewFilter==='photo'?'Produk tanpa foto':'Harga perlu ditinjau'}{reviewFilter==='price'&&<StudioHelp title="Peninjauan harga">Harga ditandai setelah minimal 30 hari sejak produk tayang dan pemeriksaan terakhir.</StudioHelp>}</p>}
 {pending?<p role="status">Memuat produk…</p>:rows.length?<div className={'studio-product-grid'+(listView?' is-list':'')}>{listView&&<div className="studio-catalog-columns" aria-hidden="true"><span>Produk</span><span>Harga dan status</span><span>Aksi</span></div>}{rows.map(p=><article className="studio-product-card" tabIndex={-1} id={"saved-"+p.id} key={p.id}><div className="card-media">{covers[p.id]?<img src={covers[p.id]} alt={p.name} loading="lazy" decoding="async"/>:<div className="card-placeholder"><Icon name="image"/></div>}{p.deleted_at&&editable[p.id]&&<button type="button" className="card-more studio-icon is-archived" aria-label={'Opsi '+p.name} aria-expanded={menu===p.id} onClick={()=>setMenu(menu===p.id?null:p.id)}><Icon name="more"/></button>}</div><div className="card-info"><h3 title={p.name}>{p.name}</h3><span className={'market-label market-'+p.marketplace}>{p.marketplace==='shopee'?<Icon name="shopee"/>:p.marketplace==='tiktok_shop'?<Icon name="tiktok"/>:<Icon name="layers"/>}{marketplaceNames[p.marketplace]??p.marketplace}{p.audience&&p.audience!=='unknown'&&<span> · {audienceLabels[p.audience]}</span>}</span><div className="studio-product-facts"><strong>{format(p.price)}</strong><span className={'card-state'+(p.status==='active'&&!p.deleted_at?' active':'')}>{p.deleted_at?'Sampah':p.status==='active'?'✓ Aktif':statuses[p.status]??p.status}</span></div>{listView&&p.updated_at&&<small><time dateTime={p.updated_at}>Diperbarui {new Date(p.updated_at).toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Jakarta'})}</time></small>}{!contributor&&<small className="product-contributor" title={contributors[p.id]||'Akun tidak tercatat'}><Icon name="user"/>{contributors[p.id]?.split('@')[0]||'Akun tidak tercatat'}</small>}{editable[p.id]&&queued[p.id]&&<button type="button" className="btn alt market-ready" onClick={()=>setMarketReview({product:p})}>Rekomendasi siap</button>}</div>{!p.deleted_at&&<div className="card-actions"><button type="button" className="card-caption" aria-label={'Caption '+p.name} onClick={()=>{setMenu(null);setShare({product:p,mode:'shopee'});}}>Caption</button><button type="button" className="studio-icon" title="Salin link afiliasi" aria-label={'Salin link afiliasi '+p.name} disabled={!p.affiliate_url} onClick={()=>{void navigator.clipboard.writeText(p.affiliate_url).then(()=>{setMsg('');setSuccess('Link afiliasi disalin.');void recordCopy(p.id,'copy_link').then(ok=>{if(!ok)setMsg('Link berhasil disalin; riwayat belum tercatat.');});}).catch(()=>setMsg('Clipboard tidak tersedia. Buka popup caption untuk menyalin link.'));}}><Icon name="link"/></button>{(!contributor||(editable[p.id]&&p.status==='draft'))&&<button type="button" className="studio-icon card-action-more" aria-label={'Opsi '+p.name} aria-expanded={menu===p.id} onClick={()=>setMenu(menu===p.id?null:p.id)}><Icon name="more"/></button>}{!p.deleted_at&&editable[p.id]&&<button type="button" className="btn alt planner-card-action" aria-label={'Content Planner '+p.name} onClick={()=>{setMenu(null);setShare({product:p,mode:'planner'});}}>Content Planner</button>}</div>}{menu===p.id&&<><div className="card-menu">{p.deleted_at?editable[p.id]&&<button onClick={()=>void change(p,'restore')}>Pulihkan</button>:<>{!contributor&&<button onClick={()=>{setMenu(null);setShare({product:p,mode:'media'});}} aria-label={'Unduh Media '+p.name}><Icon name="download"/>Unduh Media</button>}{editable[p.id]&&(!contributor||p.status==='draft')&&<><button onClick={()=>{setMenu(null);setEdit(p);setMsg('');setSuccess('');}}><Icon name="edit"/>Edit produk</button><button onClick={()=>{setMenu(null);setShare({product:p,mode:'manage-photos'});}}><Icon name="image"/>Kelola foto</button>{!contributor&&<button onClick={()=>void change(p,p.status==='active'?'hidden':'active')}><Icon name="status"/>{p.status==='active'?'Sembunyikan':'Tayangkan'}</button>}<button onClick={()=>void recategorize(p)}><Icon name="category"/>Optimalkan judul &amp; kategori</button>{!contributor&&<><button onClick={()=>{setMenu(null);setMarketReview({product:p});}}><Icon name="refresh"/>Periksa harga &amp; data</button><button onClick={()=>void change(p,'check')}><Icon name="status"/>Tandai harga dicek manual</button><button onClick={()=>{setMenu(null);setTrash(p);}}><Icon name="archive"/>Arsipkan</button></>}</>}{p.status==='active'&&p.slug&&<a target="_blank" rel="noopener noreferrer" href={'https://ootd.web.id/?produk='+encodeURIComponent(p.slug)}><Icon name="external"/>Lihat publik</a>}</>}</div></>}</article>)}</div>:<section className="empty"><h2>Belum ada produk yang sesuai</h2></section>}
 {count>PRODUCT_PAGE_SIZE&&<nav className="admin-pagination" aria-label="Halaman produk"><span>Halaman {page}</span><button className="btn alt" disabled={pending||page<=1} onClick={()=>setPage(p=>p-1)}>Sebelumnya</button><button className="btn alt" disabled={pending||page*PRODUCT_PAGE_SIZE>=count} onClick={()=>setPage(p=>p+1)}>Berikutnya</button></nav>}</>}
 </>;
}
const marketplaceNames:Record<string,string>=marketplaceLabels;
function Editor({dirty,draftKey,report,product:p,categories,pending,save,onVideoVersion,onMediaBusy,onDirty,contributor=false }:{dirty:boolean;draftKey:string;report:(s:string)=>void;contributor?:boolean;product?:Product;categories:Category[];pending:boolean;save:(f:FormData)=>Promise<void>;onVideoVersion:(version:string,paths:string[])=>void;onMediaBusy:(busy:boolean)=>void;onDirty:()=>void}){
 const [link,setLink]=useState(p?.affiliate_url??''),[market,setMarket]=useState(p?.marketplace??'shopee');
 const [otherLinks,setOtherLinks]=useState<Record<string,string>>(p?.marketplace_links??{});
 function switchMarket(next:string,value?:string){if(next===market){if(value!==undefined)setLink(value);return;}setOtherLinks(prev=>({...prev,[market]:link}));setLink(value??otherLinks[next]??'');setMarket(next);onDirty();}
 const [name,setName]=useState(p?.name??''),[price,setPrice]=useState(p?.price??0),[note,setNote]=useState(p?.note??'');

 const [rawInfo,setRawInfo]=useState(''),[importBusy,setImportBusy]=useState(false),[importMessage,setImportMessage]=useState(''),[importCategory,setImportCategory]=useState('');
 const importLock=useRef(false),currentFields=useRef({rawInfo,name,price,note,link,market});
 currentFields.current={rawInfo,name,price,note,link,market};
 async function generateInfo(){
  if(importLock.current||pending||descriptionBusy||!rawInfo.trim())return;
  const before=currentFields.current;
  importLock.current=true;setImportBusy(true);setImportMessage('');setImportCategory('');
  try{
   const result=await importProductInfo(before.rawInfo);
   const now=currentFields.current;
   if(Object.keys(before).some(k=>before[k as keyof typeof before]!==now[k as keyof typeof now])){setImportMessage('Input berubah. Klik Generate kembali agar tidak menimpa perubahan.');return;}
   setName(result.title);if(result.description)setNote(result.description);
   if(result.price!==null)setPrice(result.price);
   const m=affiliateMarketplace(result.link);if(m)switchMarket(m,result.link);
   setImportCategory(result.category+' · '+audienceLabels[result.audience]);
   setImportMessage((result.source==='local'?'Data dasar berhasil diambil dari teks produk. ':'Usulan diisikan ke form. ')+[result.description_source==='local'&&result.description?'Deskripsi memakai fakta dari teks asli.':'',result.price===null?'Harga belum jelas; isi atau periksa manual.':'',!m?'Tautan belum jelas; isi atau periksa manual.':'',!result.description?'Deskripsi perlu dilengkapi manual.':''].filter(Boolean).join(' ')+' Periksa sebelum menyimpan.');
   onDirty();
  }catch(e){setImportMessage(e instanceof Error?e.message:'Info belum dapat diolah.');}
  finally{importLock.current=false;setImportBusy(false);}
 }
 const [descriptionBusy,setDescriptionBusy]=useState(false);
 const [sizes,setSizes]=useState(p?.sizes.join(', ')??''),[colors,setColors]=useState(p?.colors.join(', ')??'');
 const [statusValue,setStatusValue]=useState(p?.status??'draft'),[optimize,setOptimize]=useState(true);
 const [conflict,setConflict]=useState(false);
 function restore(force=false){
  try{
   const raw=localStorage.getItem(draftKey);if(!raw)return;
   const d=JSON.parse(raw);
   if(!force&&d.version!==p?.updated_at){setConflict(true);return;}
   setName(d.name);setLink(d.link);setMarket(d.market);setOtherLinks(d.otherLinks);
   setPrice(d.price);setNote(d.note);setSizes(d.sizes);setColors(d.colors);setRawInfo(d.rawInfo);
   setOptimize(d.optimize);setStatusValue(d.statusValue);setConflict(false);onDirty();
  }catch{report('Draf lokal tidak dapat dibaca.');}
 }
 useEffect(()=>{restore();},[draftKey]);
 useEffect(()=>{
  if(!dirty||conflict||pending)return;
  try{
   localStorage.setItem(draftKey,JSON.stringify({version:p?.updated_at,name,link,market,otherLinks,price,note,sizes,colors,rawInfo,optimize,statusValue}));
   report('Draf tersimpan di perangkat ini');
  }catch{report('Draf lokal gagal disimpan. Simpan secara manual.');}
 },[dirty,conflict,pending,draftKey,p?.updated_at,name,link,market,otherLinks,price,note,sizes,colors,rawInfo,optimize,statusValue,report]);
 const [photos,setPhotos]=useState<{id:string;url:string;src:string;alt:string}[]>([]),[selected,select]=useState(0);
 const [videos,setVideos]=useState<{path:string;src:string}[]>([]),[storage,setStorage]=useState<number|null>(null),[message,setMessage]=useState(''),[uploading,setUploading]=useState(false);
 const [galleryBusy,setGalleryBusy]=useState(!!p?.id),[videoProgress,setVideoProgress]=useState<VideoUploadState|null>(null),[removeVideo,setRemoveVideo]=useState<string|null>(null);
 const videoLock=useRef(false);
 const [retryVideo,setRetryVideo]=useState<{file:File;replace?:string}|null>(null);
 useEffect(()=>{onMediaBusy(uploading||galleryBusy||importBusy||descriptionBusy);},[uploading,galleryBusy,importBusy,descriptionBusy,onMediaBusy]);
 useEffect(()=>()=>onMediaBusy(false),[onMediaBusy]);
 const [activity,setActivity]=useState<{action:string;actor_email:string|null;created_at:string}[]>([]);
 const [revision,refresh]=useState(0);
 useEffect(()=>{
  if(!p?.id)return;
  let active=true;
  void (async()=>{
   const sb=await requireAdmin();
   const entries=await sb.from('catalog_activity').select('action,actor_email,created_at').eq('product_id',p.id).order('created_at',{ascending:false}).limit(30);
   if(active&&!entries.error)setActivity(entries.data);
   const row=await sb.from('products').select('video_path,video_paths').eq('id',p.id).single();
   if(!row.error&&row.data){const paths=productVideos(row.data);const signed=paths.length?await sb.storage.from('product-videos').createSignedUrls(paths,900):null;if(active)setVideos(paths.map((path,i)=>({path,src:signed?.data?.[i]?.signedUrl??''})));}
   try{const usage=await readStorageUsage();if(active)setStorage(usage);}catch{}
  })().catch(()=>{if(active)setMessage('Media atau riwayat gagal dimuat.');});
  return()=>{active=false;};
 },[p?.id,revision]);
 async function upload(input:File,replace?:string,preferWebm=false){
  if(!p?.id||videoLock.current||uploading)return;
  if(galleryBusy||pending){setVideoProgress({file:input.name,stage:'prepare',percent:0,detail:'Media sedang diproses. Coba lagi setelah proses sebelumnya selesai.',status:'failed'});setRetryVideo({file:input,replace});return;}
  const type=uploadVideoMime(input.name,input.type);
  const file=input;
  const existing=productVideos(p);
  let stage:VideoUploadState['stage']='prepare',percent:number|null=0;
  const report=(s:VideoUploadState['stage'],n:number|null,d:string,status:VideoUploadState['status']='running')=>{stage=s;percent=n;setVideoProgress({file:file.name,fileInfo:(file.size/1048576).toFixed(2)+' MB · '+(type||'format tidak dikenal'),stage:s,percent:n,detail:d,status});};
  setRetryVideo(null);setMessage('');
  if(replace&&(!existing.includes(replace)||!validOwnedVideo(p.id,replace))){report('prepare',0,'Video sudah berubah. Muat ulang produk.','failed');return;}
  if(!replace&&existing.length>=maxProductVideos){report('prepare',0,'Maksimal 10 video per produk.','failed');return;}
  if(!file.size||file.size>videoUploadLimit||!['video/mp4','video/webm'].includes(type)){report('prepare',0,'Pilih MP4 atau WebM, maksimal 25 MB per file.','failed');return;}
  videoLock.current=true;setUploading(true);
  const audioContext=file.size>videoRenditionLimit?beginVideoAudio():undefined;
  let attemptedLink=false;let retrySource=input;
  try{
   report('prepare',null,'Membaca isi video dari perangkat');
   const original=await snapshotVideoFile(input,type);
   retrySource=new File([original],input.name,{type,lastModified:input.lastModified});
   report('prepare',null,'Memeriksa sesi dan kapasitas penyimpanan');
   const sb=await requireAdmin();const version=requireVersion(p.updated_at);
   // Reserve capacity for both the private master and web derivative.
   await ensureStorageSpace(file.size+Math.min(file.size,videoRenditionLimit));
   report('prepare',0,file.size<=videoRenditionLimit?'Memeriksa video':'Mengompres video etalase');
   const prepared=await prepareUploadVideo(original,async signal=>{
    let elapsed=0;
    const progress=(seconds:number,duration:number|null)=>{elapsed=seconds;if(!signal.aborted)report('prepare',duration?Math.min(99,Math.floor(seconds/duration*100)):null,duration?'Mengompres video · '+Math.floor(seconds)+'/'+Math.ceil(duration)+' detik':'Mengompres video · '+Math.floor(seconds)+' detik');};
    try{return await prepareVideo(original,false,progress,signal,preferWebm,audioContext);}
    catch(error){
     if(signal.aborted||elapsed>1||preferWebm||!globalThis.MediaRecorder?.isTypeSupported('video/webm'))throw error;
     report('prepare',0,'Encoder MP4 gagal, mencoba WebM','retrying');
     return await prepareVideo(original,false,progress,signal,true,audioContext);
    }
   });
   const media=prepared.media;
   report('prepare',100,'Video etalase siap diunggah');
   const path=p.id+'/'+crypto.randomUUID()+(media.type==='video/mp4'?'.mp4':'.webm');
   const bucket=sb.storage.from('product-videos'),master=sb.storage.from(masterBucket),masterPath=videoMasterPath(p.id,path);
   const transfer=async(bucketName:VideoBucket,objectPath:string,blob:Blob,s:VideoUploadState['stage'])=>{
    report(s,0,'Menyiapkan transfer '+(blob.size/1048576).toFixed(2)+' MB');
    const request={project:publicProject.url,key:publicProject.publishableKey,bucket:bucketName,path:objectPath,file:blob,token:async()=>{const session=await sb.auth.getSession();return session.data.session?.access_token??'';}};
    const progress:Parameters<typeof reliableVideoUpload>[0]['progress']=({sent,total,status,detail:note,indeterminate})=>report(s,indeterminate?null:Math.min(99,Math.floor(100*sent/total)),note??((sent/1048576).toFixed(2)+' / '+(total/1048576).toFixed(2)+' MB terkirim'),status==='retrying'?'retrying':'running');
    const confirmed=async()=>{const r=await sb.storage.from(bucketName).info(objectPath);return !r.error&&Number(r.data?.size)===blob.size;};
    await reliableVideoUpload({...request,progress,confirmed,sdkUpload:()=>sdkVideoUpload(request),relayUpload:location.origin==='https://studio.ootd.web.id'?()=>relayVideoUpload({...request,progress,confirmed}):undefined});
    report(s,100,'File diterima storage');
   };
   // Do not link until both complete; retain existing video until replacement is confirmed.
   await transfer('ootd-media-masters',masterPath,original,'master');
   try{await transfer('product-videos',path,media,'web');}catch(e){if(!(e instanceof VideoConfirmationError)){try{await master.remove([masterPath]);}catch{}}throw e;}
   report('save',null,'Menautkan video ke produk');
   const paths=replace?changeVideoPaths(existing,replace,path):[...existing,path];
   attemptedLink=true;
   const result=await sb.from('products').update({video_paths:paths}).eq('id',p.id).eq('updated_at',version).is('deleted_at',null).select('id,updated_at').single();
   let savedVersion=result.data?.updated_at;
   if(result.error||!savedVersion){
    // A response can be lost after the database commits. Read before cleanup or retry.
    const check=await sb.from('products').select('video_path,video_paths,updated_at').eq('id',p.id).is('deleted_at',null).single();
    if(!check.error&&check.data&&JSON.stringify(productVideos(check.data))===JSON.stringify(paths))savedVersion=check.data.updated_at;
    else{
     if(!check.error&&check.data&&result.error?.code==='PGRST116'&&!productVideos(check.data).includes(path)){
      try{await bucket.remove([path]);await master.remove([masterPath]);}catch{}
      throw Error('Produk telah berubah. Muat ulang sebelum mengunggah kembali.');
     }
     throw Error('Penyimpanan belum terkonfirmasi. Muat ulang produk untuk memeriksa video; jangan unggah duplikat.');
    }
   }
   if(!savedVersion)throw Error('Versi produk belum terkonfirmasi. Muat ulang.');
   onVideoVersion(savedVersion,paths);
   setVideos(old=>paths.map(v=>({path:v,src:old.find(item=>item.path===v)?.src??''})));
   report('save',100,(replace?'Video berhasil diganti.':'Video berhasil tersimpan.'),'success');
   refresh(n=>n+1);
   if(replace){try{const web=await bucket.remove([replace]);if(web.error)setMessage('Video baru tersimpan. File lama belum berhasil dibersihkan.');}catch{setMessage('Video baru tersimpan. File lama belum berhasil dibersihkan.');}}
  }catch(e){
   report(stage,percent,(e instanceof Error?e.message:'Video gagal diunggah.'),'failed');
   if(!attemptedLink&&!(e instanceof VideoConfirmationError))setRetryVideo({file:retrySource,replace});
  }finally{if(audioContext&&audioContext.state!=='closed')void audioContext.close().catch(()=>{});videoLock.current=false;setUploading(false);}
 }
 async function deleteVideo(path:string){
  if(!p||uploading||galleryBusy||pending||!validOwnedVideo(p.id,path))return;
  setUploading(true);setRemoveVideo(null);setMessage('');
  try{const paths=changeVideoPaths(productVideos(p),path);const sb=await requireAdmin();const r=await sb.from('products').update({video_paths:paths}).eq('id',p.id).eq('updated_at',requireVersion(p.updated_at)).is('deleted_at',null).select('updated_at').single();if(r.error||!r.data)throw Error('Video berubah atau gagal dihapus. Muat ulang.');onVideoVersion(r.data.updated_at,paths);let cleanupFailed=false;try{const web=await sb.storage.from('product-videos').remove([path]);cleanupFailed=!!web.error;/* Preserve master until archive verification. */}catch{cleanupFailed=true;}setMessage('Video dihapus.'+(cleanupFailed?' File storage belum berhasil dibersihkan.':''));refresh(n=>n+1);}catch(e){setMessage(e instanceof Error?e.message:'Video gagal dihapus.');}finally{setUploading(false);}
 }
 async function downloadVideos(paths:string[]){if(contributor||!p||uploading||!paths.length)return;setUploading(true);setMessage('Menyiapkan video kualitas tinggi…');try{const sb=await requireAdmin();const files=[];let legacy=0,drive=0,staging=0,converted=0,mp4Fallback=0;for(const path of paths){const original=await downloadProductMaster(sb,p.id,path.split('/')[1].replace(/\.(mp4|webm)$/,''),'video',videoMasterPath(p.id,path));let blob=original.blob;if(original.source==='drive')drive++;else if(original.source==='staging')staging++;if(!blob||!mediaExtension(blob.type)){const r=await sb.storage.from('product-videos').download(path);if(r.error||!r.data)throw Error('Video tidak dapat diunduh.');blob=r.data;legacy++;}const mp4=await mp4Download(blob,source=>prepareVideo(source,true),path.endsWith('.mp4')?async()=>{const r=await sb.storage.from('product-videos').download(path);return r.error?null:r.data;}:undefined);blob=mp4.blob;if(mp4.converted)converted++;if(mp4.fallback)mp4Fallback++;const name=path.split('/').pop()!.replace(/\.(mp4|webm)$/,'')+'.mp4';files.push({name,data:new Uint8Array(await blob.arrayBuffer()),blob});}if(files.length===1)saveFile(files[0].blob,files[0].name);else saveFile(zipFiles(files),'ootd-video.zip');setMessage('Video siap diunduh. '+masterDownloadSummary(drive,staging,legacy)+(converted?' '+converted+' video dikonversi ke MP4.':'')+(mp4Fallback?' '+mp4Fallback+' video menggunakan MP4 versi etalase.':''));}catch(e){setMessage(e instanceof Error?e.message:'Unduhan gagal.');}finally{setUploading(false);}}
 async function reorderVideos(from:number,to:number){if(!p||uploading||galleryBusy||pending)return;const paths=productVideos(p);if(to<0||to>=paths.length)return;[paths[from],paths[to]]=[paths[to],paths[from]];setUploading(true);try{const sb=await requireAdmin();const r=await sb.from('products').update({video_paths:paths}).eq('id',p.id).eq('updated_at',requireVersion(p.updated_at)).is('deleted_at',null).select('updated_at').single();if(r.error)throw Error('Urutan berubah. Muat ulang.');onVideoVersion(r.data.updated_at,paths);refresh(n=>n+1);}catch(e){setMessage(e instanceof Error?e.message:'Urutan gagal.');}finally{setUploading(false);}}
 return <div className="studio">
 <div className="studio-fields">
 <form id="studio-product" className="product-form studio-form" onChangeCapture={onDirty} onSubmit={e=>{
  e.preventDefault();if(conflict||descriptionBusy||importBusy||uploading||galleryBusy)return;const form=new FormData(e.currentTarget,e.nativeEvent instanceof SubmitEvent?e.nativeEvent.submitter:null);
  if(form.has('publish'))form.set('status','active');else if(form.has('draft'))form.set('status','draft');void save(form);
 }}>
 {conflict&&<div role="alert">Produk di server sudah berubah. <button type="button" className="chip" onClick={()=>restore(true)}>Pulihkan draf lama</button><button type="button" className="chip" onClick={()=>{try{localStorage.removeItem(draftKey);}catch{}setConflict(false);}}>Buang draf lama</button></div>}
 <section className="studio-panel"><h3>Info produk</h3><div className="studio-inputs"><label className="studio-wide">Tempel info dari Shopee atau tulis manual<textarea aria-label="Info produk" rows={5} maxLength={6000} placeholder="Tempel judul, deskripsi, harga dan link produk di sini" value={rawInfo} onChange={e=>{setRawInfo(e.target.value);setImportMessage('');}}/></label><div className="studio-wide"><button type="button" className="btn" disabled={pending||importBusy||descriptionBusy||rawInfo.trim().length<5} onClick={()=>void generateInfo()}>{importBusy?'Mengolah info…':'Generate'}</button>{importMessage&&<p role="status">{importMessage}</p>}{importCategory&&<small>Rekomendasi kategori: {importCategory}</small>}</div></div></section>
 <section className="studio-panel"><h3>Detail produk</h3><div className="studio-inputs">
 <label>Nama produk<input name="name" required maxLength={200} value={name} onChange={e=>setName(e.target.value)}/></label>
 <label>Harga (Rp)<input name="price" type="number" required min={1} max={2147483647} value={price||''} onChange={e=>setPrice(Number(e.target.value))}/></label>
 <label className="studio-wide">Deskripsi produk<textarea aria-label="Deskripsi produk" name="note" maxLength={3000} value={note} onChange={e=>setNote(e.target.value)}/></label>
 <ProductResearchPanel fields={{name,note,link,price,sizes,colors}} photos={photos} productId={p?.id} disabled={pending||importBusy||galleryBusy||uploading} busyChanged={setDescriptionBusy} apply={v=>{if(v.name!==undefined)setName(v.name);if(v.note!==undefined)setNote(v.note);if(v.price!==undefined)setPrice(v.price);if(v.sizes!==undefined)setSizes(v.sizes);if(v.colors!==undefined)setColors(v.colors);onDirty();}}/>
 <details className="studio-wide studio-advanced"><summary>Optimasi judul dan kategori</summary><label><span><input type="checkbox" name="optimize_title" checked={optimize} onChange={e=>setOptimize(e.target.checked)}/> Optimalkan judul SEO otomatis saat disimpan</span><small>Judul dioptimalkan dari tautan marketplace atau data produk jika tautan tidak dapat dibaca.</small></label>
 <div className="auto-category-note"><small>Kategori otomatis</small><strong>{categories.find(c=>c.id===p?.category_id)?.name??'Ditentukan otomatis saat disimpan'}</strong></div>
 </details>{contributor?<><input type="hidden" name="status" value="draft"/><div className="studio-help-label">Draf <StudioHelp title="Status draf">Owner meninjau draf sebelum produk tayang.</StudioHelp></div></>:<label>Status<select name="status" value={statusValue} onChange={e=>setStatusValue(e.target.value)}>{Object.entries(statuses).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>}
 <details className="studio-wide studio-advanced"><summary>Varian ukuran dan warna</summary><div className="studio-inputs"><label>Ukuran (pisahkan koma)<input name="sizes" maxLength={500} value={sizes} onChange={e=>setSizes(e.target.value)}/></label><label>Warna (pisahkan koma)<input name="colors" maxLength={500} value={colors} onChange={e=>setColors(e.target.value)}/></label>
 </div></details></div></section>
 <section className="studio-panel"><h3>Marketplace</h3><div className="studio-inputs"><label>Marketplace utama<select name="marketplace" value={market} onChange={e=>switchMarket(e.target.value)}>{Object.entries(marketplaceNames).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
 <label>Tautan afiliasi<input type="url" name="affiliate_url" onPaste={e=>{const value=pastedMarketplaceLink(e.clipboardData.getData('text/plain'));if(affiliateMarketplace(value)==='tiktok_shop'){e.preventDefault();switchMarket('tiktok_shop',value);onDirty();}}} value={link} required maxLength={4096} onChange={e=>{const value=pastedMarketplaceLink(e.target.value),m=affiliateMarketplace(value);if(m&&m!==market)switchMarket(m,value);else {setLink(value);onDirty();}}}/></label>
 <div className="studio-wide"><p className="muted">Tautan utama tetap digunakan untuk penerbitan otomatis. Isi marketplace lain bila tersedia.</p></div>
 {marketplaces.filter(m=>m!==market).map(m=><label key={m}>Tautan {marketplaceLabels[m]} (opsional)<input type="url" name={'marketplace_link_'+m} onPaste={e=>{if(m!=='tiktok_shop')return;const value=pastedMarketplaceLink(e.clipboardData.getData('text/plain'));if(affiliateMarketplace(value)===m){e.preventDefault();setOtherLinks(old=>({...old,[m]:value}));onDirty();}}} value={otherLinks[m]??''} maxLength={4096} placeholder={'https://…'} onChange={e=>{const value=pastedMarketplaceLink(e.target.value);setOtherLinks(old=>({...old,[m]:value}));onDirty();}}/></label>)}
 </div></section>
 </form>
 <section className="studio-panel"><h3>Foto &amp; video</h3>
 {p?<><Gallery id={p.id} allowDownload={!contributor} disabled={pending||uploading||descriptionBusy} onBusy={setGalleryBusy} onPhotos={setPhotos} onChange={()=>refresh(n=>n+1)}/>
 <section className="panel"><div className="section-head"><h2>Video produk</h2><span>{videos.length}/{maxProductVideos}</span></div><VideoUploadProgress value={videoProgress} retry={retryVideo?()=>void upload(retryVideo.file,retryVideo.replace,true):undefined} disabled={uploading||pending||galleryBusy}/>{removeVideo&&<div className="media-confirm" role="group" aria-label="Konfirmasi hapus video"><strong>Hapus video ini?</strong><p>Video akan dihapus dari galeri dan storage. Jadwal konten terkait mungkin perlu ditinjau.</p><div className="chips"><button type="button" className="btn media-danger" disabled={uploading||galleryBusy||pending} onClick={()=>void deleteVideo(removeVideo)}>Ya, hapus video</button><button type="button" className="btn alt" onClick={()=>setRemoveVideo(null)}>Batal</button></div></div>}{videos.map((v,i)=><div className="studio-video-row" key={v.path}><strong>Video {i+1}</strong><div className="chips"><button type="button" className="btn alt" disabled={uploading||pending||galleryBusy||i===0} onClick={()=>void reorderVideos(i,i-1)}>←</button><button type="button" className="btn alt" disabled={uploading||pending||galleryBusy||i===videos.length-1} onClick={()=>void reorderVideos(i,i+1)}>→</button>{!contributor&&<button type="button" className="btn alt" disabled={uploading} onClick={()=>void downloadVideos([v.path])}>Unduh</button>}<label className="btn alt media-replace"><Icon name="edit"/>Ganti<input type="file" aria-label={'Ganti video '+(i+1)} accept="video/mp4,video/webm" disabled={uploading||pending||galleryBusy} onChange={e=>{const picker=e.currentTarget,file=picker.files?.[0];if(file)void upload(file,v.path).finally(()=>{if(picker.files?.[0]===file)picker.value='';});}}/></label><button type="button" className="studio-icon media-delete" aria-label={'Hapus video '+(i+1)} title="Hapus video" disabled={uploading||pending||galleryBusy} onClick={()=>setRemoveVideo(v.path)}><Icon name="trash"/></button></div></div>)}{!contributor&&videos.length>1&&<button type="button" className="btn alt" disabled={uploading} onClick={()=>void downloadVideos(videos.map(v=>v.path))}>Unduh semua video</button>}{videos.length<maxProductVideos&&<label className="studio-video">Unggah video (MP4/WebM)<input type="file" aria-label="Unggah video (MP4/WebM)" accept="video/mp4,video/webm" disabled={uploading||pending||galleryBusy} onChange={e=>{const picker=e.currentTarget,file=picker.files?.[0];if(file)void upload(file).finally(()=>{if(picker.files?.[0]===file)picker.value='';});}}/></label>}</section>{storage!==null&&<p className="muted" role="status">Storage: {(storage/1e6).toFixed(1)} MB / 1.000 MB{storage>=950e6?' · hampir penuh':storage>=850e6?' · kapasitas tinggi':storage>=700e6?' · peringatan kapasitas':''}</p>}
 <VisualAnalysis id={p.id} revision={revision}/>{message&&<p role="status">{message}</p>}</>:<p>Simpan draf untuk mulai mengunggah foto dan video.</p>}
 </section>
 {p&&<details className="studio-panel"><summary>Riwayat produk dan unggahan</summary>{activity.length?<ul>{activity.map((event,index)=><li key={index}>{activityLabels[event.action]??event.action} · {event.actor_email??'Akun tidak tercatat'} · {new Date(event.created_at).toLocaleString('id-ID')}</li>)}</ul>:<p>Belum ada riwayat yang tercatat.</p>}</details>}
 </div>
 <aside id="buyer-preview" className="studio-panel studio-preview" tabIndex={-1}><h3>Pratinjau pembeli</h3><div className="studio-preview-content">
 {photos[selected]?.src?<img className="studio-cover" src={photos[selected].src} alt={photos[selected].alt}/>:<div className="studio-cover studio-placeholder">Foto produk</div>}
 <div className="chips">{photos.map((photo,i)=><button className="studio-thumb" key={i} aria-label={'Lihat foto '+(i+1)} aria-pressed={selected===i} onClick={()=>select(i)}>{photo.src&&<img src={photo.src} alt="" loading="lazy" decoding="async"/>}</button>)}</div>
 {videos.map((v,i)=><video key={v.path} aria-label={'Video '+(i+1)} controls playsInline preload="none" src={v.src||undefined}/>)}
 <h4>{name||'Nama produk'}</h4><strong>{price?format(price):'Harga produk'}</strong>
 <p>{note}</p>
 {affiliateMarketplace(link)===market&&<a className="btn" href={link} target="_blank" rel="sponsored noopener noreferrer">Beli di {marketplaceNames[market]} ↗</a>}<small>Tautan afiliasi</small>
 </div></aside></div>;
}
