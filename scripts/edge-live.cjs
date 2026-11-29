const assert=require('node:assert/strict');
// Public client credential only; never use service role here.
const key=require('../config/public-project.json').publishableKey;
const base='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-public/';
(async()=>{
 const check=async(path,status,headers={},method='GET')=>{
  const r=await fetch(base+path,{headers,method,signal:AbortSignal.timeout(20000)});
  assert.equal(r.status,status,'Unexpected status: '+path+' / '+r.status);
  return r;
 };
 await check('foto/invalid',401);
 await check('foto/invalid',403,{apikey:key,origin:'https://invalid.example'});
 const preflight=await check('foto/invalid',204,{origin:'https://ootd.web.id'},'OPTIONS');
 assert.equal(preflight.headers.get('access-control-allow-origin'),'https://ootd.web.id');
 await check('foto/invalid',404,{apikey:key});
 await check('go/invalid%20slug',404,{apikey:key});
 await check('foto/00000000-0000-4000-8000-000000000000',404,{apikey:key});
 const project=require('../config/public-project.json').url;
 for(const route of ['categories?select=id,name,slug&is_visible=eq.true&order=position.asc,id.asc','products?select=id,slug,name,price,category_id,marketplace,note,sizes,colors,status,price_checked_at,created_at,reviews,video_path,product_images(id,alt,position)&status=in.(active,soldout)&order=created_at.desc,id.asc&offset=0&limit=12']){
  const started=Date.now(),res=await fetch(project+'/rest/v1/'+route,{headers:{apikey:key},signal:AbortSignal.timeout(10000)});
  assert.equal(res.status,200,'Public REST catalog');assert.ok(Array.isArray(await res.json()));console.log('PASS live catalog REST:',route.split('?')[0],Date.now()-started,'ms');
 }
 console.log('PASS live Edge Function: API key, origin, method, route validation and missing photo.');
})().catch(e=>{console.error(e.message);process.exitCode=1;});
