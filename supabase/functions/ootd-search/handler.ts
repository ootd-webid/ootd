import {readBoundedBody} from '../../../lib/bounded-body.ts';

export const photoBusy='Pencarian foto sedang ramai digunakan. Silakan ketik atau deskripsikan produk yang Anda cari.';
const site='https://ootd.web.id';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const maxBody=1_450_000;

export function maxPrice(query:string){
 const match=query.match(/\b(maks(?:imal)?\.?|di bawah|kurang dari|hingga|sampai)\s*(?:rp\s*)?(\d{1,3}(?:\.\d{3})+|\d{1,9}(?:[.,]\d{1,2})?)\s*(ribu|rb|k|juta|jt)?\b/i);
 if(!match)return null;
 const scale=match[3]&&/^(juta|jt)$/i.test(match[3])?1e6:match[3]?1e3:1;
 const raw=/^\d{1,3}(?:\.\d{3})+$/.test(match[2])?match[2].replace(/\./g,''):match[2].replace(',','.');
 const price=Math.floor(Number(raw)*scale)-(/di bawah|kurang dari/i.test(match[1])?1:0);
 return price>=0&&price<=2147483647?price:null;
}

type Features={text:boolean;photo:boolean};
type IndexSource={id:string;name:string;description:string;photo_id:string|null;photo_path:string|null;fingerprint:string};
type Backend={
 features():Promise<Features>;
 reserve(kind:'text'|'photo'):Promise<boolean>;
 embed(text:string,image?:string):Promise<number[]>;
 matches(embedding:number[],photo:boolean,price:number|null):Promise<string[]>;
 claim(ticket:string):Promise<IndexSource|null>;
 cover(path:string):Promise<string>;
 store(source:IndexSource,text:number[],photo:number[]|null):Promise<void>;
};
export class BusyError extends Error {}

async function searchInput(req:Request){
 const type=req.headers.get('content-type')??'';
 if(!/^application\/json(?:;|$)/i.test(type))return null;
 const bytes=await readBoundedBody(new Response(req.body,{headers:req.headers}),maxBody);
 if(!bytes)return null;
 const value:unknown=JSON.parse(new TextDecoder().decode(bytes));
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const input=value as Record<string,unknown>;
 if(Object.keys(input).some(k=>k!=='query'&&k!=='image'))return null;
 const query=typeof input.query==='string'?input.query.trim():'';
 const image=typeof input.image==='string'?input.image:undefined;
 if(query.length>200||(!image&&query.length<2))return null;
 if(image&&(!image.startsWith('/9j/')||!/^[-A-Za-z0-9+/]+={0,2}$/.test(image)||image.length%4!==0))return null;
 return {query,image};
}

export function searchHandler(key:string,backend:Backend){
 return async(req:Request)=>{
  const path=new URL(req.url).pathname;
  const origin=req.headers.get('origin');
  const headers={'Cache-Control':'no-store','Vary':'Origin','X-Content-Type-Options':'nosniff',
   'Access-Control-Allow-Origin':site,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'apikey, content-type'};
  const json=(status:number,value:unknown)=>Response.json(value,{status,headers});
  if(path.endsWith('/ootd-search/index')){
   const ticket=req.headers.get('x-ootd-search-ticket');
   if(req.method!=='POST'||!ticket||!uuid.test(ticket))return json(403,{error:'denied'});
   try{
    const source=await backend.claim(ticket);
    if(!source)return json(202,{indexed:false});
    const text=await backend.embed('title: '+source.name+' | text: '+source.description);
    let photo:number[]|null=null;
    if(source.photo_id&&source.photo_path===source.id+'/'+source.photo_id+'-1080.webp'){
     try{photo=await backend.embed('',await backend.cover(source.photo_path));}catch{/* Keep text usable and retry the cover later. */}
    }
    await backend.store(source,text,photo);
    return json(200,{indexed:true});
   }catch{return json(503,{indexed:false});}
  }
  if(origin!==site)return json(403,{error:'denied'});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(!key||req.headers.get('apikey')!==key)return json(403,{error:'denied'});
  if(req.method==='GET'&&path.endsWith('/ootd-search/status')){
   try{return json(200,await backend.features());}catch{return json(200,{text:false,photo:false});}
  }
  if(req.method!=='POST'||!path.endsWith('/ootd-search/search'))return json(404,{error:'not_found'});
  let input;
  try{input=await searchInput(req);}catch{return json(400,{error:'invalid'});}
  if(!input)return json(400,{error:'invalid'});
  const kind=input.image?'photo':'text';
  const busy=()=>json(429,{error:'busy',message:kind==='photo'?photoBusy:'Pencarian berdasarkan deskripsi sedang ramai. Pencarian biasa tetap tersedia.'});
  try{
   if(!(await backend.features())[kind]||!(await backend.reserve(kind)))return busy();
   const query=input.image?input.query:'task: search result | query: '+input.query;
   const vector=await backend.embed(query,input.image);
   return json(200,{ids:await backend.matches(vector,kind==='photo',maxPrice(input.query))});
  }catch(error){return error instanceof BusyError?busy():json(503,{error:'unavailable'});}
 };
}
