// This module is bundled ONLY in the separate demo entry, never used by real auth.
import {storefrontDefaults} from '../lib/storefront-config';
export const owner='demo@example.invalid',localOrigin='',onlineMode=true,sb=null;
export async function checkAdmin(){return 'login';}
export async function signIn(){throw Error('Demo tidak menerima kredensial.');}
type Row=Record<string,any>;
const id=(n:number)=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
const cats=[{id:id(1),name:'Atasan',position:1,is_visible:true},{id:id(2),name:'Bawahan',position:2,is_visible:true},{id:id(3),name:'Aksesori',position:3,is_visible:true}];
const products=['Kemeja linen krem','Celana wide leg','Tas bahu mini','Blazer klasik'].map((name,i)=>({id:id(10+i),name,category_id:cats[i%3].id,price:129000+i*35000,affiliate_url:'https://shopee.co.id/demo',marketplace:'shopee',note:'Contoh produk untuk audit tampilan.',sizes:['S','M','L'],colors:['Krem','Hitam'],status:i===3?'draft':'active',price_checked_at:null,deleted_at:null,created_at:'2026-01-0'+(i+1)}));
const photos=products.map((p,i)=>({id:id(30+i),product_id:p.id,url:p.id+'/'+id(30+i)+'-1080.webp',position:0,alt:p.name}));
const tables:Record<string,Row[]>={categories:cats,products,product_images:photos,outfit_sets:[{id:id(20),title:'Everyday minimal',description:'Contoh set untuk melihat tata letak.',status:'active',position:0,cover_url:'/foto/'+photos[0].id,outfit_set_items:products.slice(0,2).map((p,i)=>({product_id:p.id,position:i,hotspot_x:35+i*25,hotspot_y:45+i*15}))}],settings:[{key:'hero_title',value:storefrontDefaults.title},{key:'hero_description',value:storefrontDefaults.description},{key:'affiliate_disclosure',value:true}]};
tables.catalog_activity=products.slice(0,3).map((product,index)=>({product_id:product.id,action:['create','photo','create'][index],actor_email:['nadia','rafi','alya'][index]+'@example.invalid',created_at:product.created_at,products:{name:product.name}}));
const ok=(data:unknown=null,count?:number)=>({data,error:null,count});
const fail=()=>({data:null,error:{message:'Operasi demo tidak tersedia.'}});
class Query {
 private filters:((r:Row)=>boolean)[]=[];private sorts:{key:string;ascending:boolean}[]=[];private start=0;private end=Infinity;private action='select';private values:Row[]=[];private singleMode=false;
 constructor(private table:string){}
 select(_columns?:string,_options?:unknown){return this;}
 eq(k:string,v:unknown){this.filters.push(r=>r[k]===v);return this;}
 is(k:string,v:unknown){if(this.table==='products'&&k==='product_images'&&v===null){this.filters.push(r=>!tables.product_images.some(p=>p.product_id===r.id));return this;}return this.eq(k,v);}
 or(value:string){const before=value.split('price_checked_at.lt.')[1];this.filters.push(r=>r.price_checked_at==null||String(r.price_checked_at)<before);return this;}
 in(k:string,v:unknown[]){this.filters.push(r=>v.includes(r[k]));return this;}
 gte(k:string,v:string){this.filters.push(r=>r[k]!=null&&String(r[k])>=v);return this;}
 ilike(k:string,v:string){const needle=v.slice(1,-1).replace(/\\([\\%_])/g,'$1').toLowerCase();this.filters.push(r=>String(r[k]).toLowerCase().includes(needle));return this;}
 order(key:string,options?:{ascending?:boolean}){this.sorts.push({key,ascending:options?.ascending!==false});return this;}
 range(a:number,b:number){this.start=a;this.end=b+1;return this;}
 limit(n:number){this.end=n;return this;}
 single(){this.singleMode=true;return this;}
 maybeSingle(){return this.single();}
 insert(v:Row|Row[]){this.action='insert';this.values=Array.isArray(v)?v:[v];return this;}
 update(v:Row){this.action='update';this.values=[v];return this;}
 upsert(v:Row|Row[],_options?:unknown){this.action='upsert';this.values=Array.isArray(v)?v:[v];return this;}
 private execute(){
  const table=tables[this.table];if(!table)return fail();
  let rows=table.filter(r=>this.filters.every(f=>f(r)));
  if(this.action==='insert'){rows=this.values.map(v=>({id:crypto.randomUUID(),deleted_at:null,created_at:new Date().toISOString(),...v}));table.push(...rows);}
  if(this.action==='update')rows.forEach(r=>Object.assign(r,this.values[0]));
  if(this.action==='upsert'){rows=this.values.map(v=>{const existing=table.find(r=>r.key===v.key);if(existing){Object.assign(existing,v);return existing;}table.push(v);return v;});}
  rows=rows.map(r=>this.table==='products'?{...r,product_images:tables.product_images.filter(p=>p.product_id===r.id)}:{...r});
  rows.sort((a,b)=>{for(const {key,ascending} of this.sorts){const x=a[key],y=b[key],d=typeof x==='number'&&typeof y==='number'?x-y:String(x??'').localeCompare(String(y??''));if(d)return ascending?d:-d;}return 0;});
  const count=rows.length;rows=rows.slice(this.start,this.end);
  return ok(structuredClone(this.singleMode?rows[0]??null:rows),count);
 }
 then(resolve:(v:unknown)=>unknown,reject?:(e:unknown)=>unknown){return Promise.resolve().then(()=>this.execute()).then(resolve,reject);}
}
const files=new Map<string,Blob>();
const demoImage=()=>new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="480" height="600" viewBox="0 0 480 600"><rect width="480" height="600" fill="#e7dfd0"/><path d="M160 110 L205 85 Q240 120 275 85 L320 110 390 195 330 240 305 205 305 485 175 485 175 205 150 240 90 195Z" fill="#a99b86"/><text x="240" y="550" text-anchor="middle" fill="#54483c" font-size="22">OOTD DEMO</text></svg>'],{type:'image/svg+xml'});
const client={from:(table:string)=>new Query(table),storage:{from:(_bucket:string)=>({
 download:async(path:string)=>ok(files.get(path)??demoImage()),
 upload:async(path:string,blob:Blob)=>{files.set(path,blob);return ok({path});},
 remove:async(paths:string[])=>{paths.forEach(p=>files.delete(p));return ok([]);}
 })},rpc:async(name:string,args:Row)=>{
 if(name==='ootd_admin_metrics'){const days=Number(args.days)||30;const daily=Array.from({length:days},(_,i)=>{const d=new Date();d.setUTCDate(d.getUTCDate()-days+1+i);return {event_date:d.toISOString().slice(0,10),total:(i*7+3)%19};});return ok({clicks:daily.reduce((a,d)=>a+d.total,0),visits:days*43,daily,top:[{name:products[0].name,total:24},{name:products[1].name,total:16}],sources:[]});}
 if(name==='reorder_product_images'){(args.ordered_ids as string[]).forEach((p,i)=>{const row=tables.product_images.find(r=>r.id===p);if(row)row.position=i;});return ok();}
 if(name==='save_outfit_editor'){const row={id:args.set_id??crypto.randomUUID(),title:args.set_title,description:args.set_description,status:args.set_status,cover_url:args.custom_cover?'/sampul/'+args.custom_cover:'/foto/'+args.image_id,outfit_set_items:(args.items as Row[]).map((item,i)=>({product_id:item.product_id,position:i,hotspot_x:item.x,hotspot_y:item.y})),position:0};const old=tables.outfit_sets.find(r=>r.id===row.id);if(old)Object.assign(old,row);else tables.outfit_sets.push(row);return ok(row.id);}
 return fail();
}};
export async function requireAdmin(){return client;}
