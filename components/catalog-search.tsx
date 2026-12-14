'use client';
import {BrandIcon} from './brand-icon';
import {parseLocalCatalogQuery,requiresLocalCatalogMatch} from '../lib/contextual-catalog-search';
import {useEffect,useRef,useState} from 'react';

const project=process.env.NEXT_PUBLIC_SUPABASE_URL||'';
const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'';
const clearResults=()=>window.dispatchEvent(new CustomEvent('ootd-ranked-search',{detail:null}));

async function request(path:string,signal:AbortSignal,body?:object){
 return fetch(project+'/functions/v1/ootd-search/'+path,{
  method:body?'POST':'GET',headers:{apikey:key,...(body?{'Content-Type':'application/json'}:{})},
  body:body?JSON.stringify(body):undefined,signal,credentials:'omit',cache:'no-store',redirect:'error',
 });
}

export function CatalogSearch({query,change}:{query:string;change(value:string):void}){
 const [features,setFeatures]=useState({text:false});
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [hasResults,setHasResults]=useState(false);
 const current=useRef<AbortController|null>(null);

 useEffect(()=>{
  if(!project||!key||location.hostname!=='ootd.web.id')return;
  const controller=new AbortController();
  void request('status',AbortSignal.any([controller.signal,AbortSignal.timeout(5000)]))
   .then(r=>r.ok?r.json():null).then(v=>{
    if(!controller.signal.aborted&&v)setFeatures({text:v.text===true});
   }).catch(()=>{});
  return()=>{controller.abort();current.current?.abort();};
 },[]);
 useEffect(()=>{
  function reset(){current.current?.abort();current.current=null;setBusy(false);setHasResults(false);setMessage('');}
  window.addEventListener('popstate',reset);
  window.addEventListener('ootd-search-dismiss',reset);
  return()=>{window.removeEventListener('popstate',reset);window.removeEventListener('ootd-search-dismiss',reset);};
 },[]);

 function reset(){
  current.current?.abort();
  current.current=null;
  setBusy(false);
  setMessage('');
  setHasResults(false);
  clearResults();
 }

 async function run(){
  if(requiresLocalCatalogMatch(parseLocalCatalogQuery(query))){reset();return;}
  if(!features.text||query.trim().length<2)return;
  reset();
  const controller=new AbortController();
  current.current=controller;
  const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(18000)]);
  setBusy(true);
  try{
   const response=await request('search',signal,{query:query.trim()});
   if(controller.signal.aborted)return;
   if(!response.ok){
    setMessage('Pencarian berdasarkan deskripsi belum tersedia. Hasil pencarian biasa tetap ditampilkan.');
    return;
   }
   const data=await response.json();
   if(controller.signal.aborted)return;
   if(!Array.isArray(data.ids))throw Error('Search response invalid');
   const ids=data.ids.filter((id:unknown):id is string=>typeof id==='string').slice(0,48);
   window.dispatchEvent(new CustomEvent('ootd-ranked-search',{detail:{ids,query:query.trim().toLocaleLowerCase('id')}}));
   setHasResults(true);
   if(!ids.length)setMessage('Belum ada produk yang cocok dengan deskripsi tersebut.');
  }catch{
   if(!controller.signal.aborted){
    setMessage('Pencarian berdasarkan deskripsi belum tersedia. Hasil pencarian biasa tetap ditampilkan.');
   }
  }finally{
   if(current.current===controller){current.current=null;setBusy(false);}
  }
 }

 return <><form className="header-search" data-enhanced={features.text} onSubmit={e=>{e.preventDefault();void run();}}>
  <button className="catalog-search-action" type="submit" aria-label="Cari" title="Cari">
   <BrandIcon name="search"/>
  </button>
  <input type="search" maxLength={160} aria-label="Cari produk" placeholder="Temukan gaya pilihanmu" value={query} onChange={e=>{reset();change(e.target.value);}}/>
  {(busy||message||hasResults)&&<div className="catalog-search-notice">
   <span role="status">{busy?'Mencari produk…':message||'Hasil pencarian berdasarkan deskripsi.'}</span>
   {(hasResults||busy)&&<button type="button" className="text-link" onClick={()=>{reset();change('');}}>Kembali ke etalase</button>}
   {!hasResults&&!busy&&message&&<button type="button" aria-label="Tutup pemberitahuan" onClick={()=>setMessage('')}>×</button>}
  </div>}
 </form></>;
}
