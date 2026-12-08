import {test} from 'node:test';
import assert from 'node:assert/strict';
import {BusyError,maxPrice,searchHandler} from '../supabase/functions/ootd-search/handler';

const url='https://fixture.supabase.co/functions/v1/ootd-search';
const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
function fixture(providerBusy=false){
 const calls:string[]=[];
 const handler=searchHandler('pub',{
  async features(){return {text:true};},
  async reserve(kind){calls.push(kind);return true;},
  async embed(text){calls.push('embed-text');if(providerBusy)throw new BusyError();return [1,2];},
  async matches(_,price){calls.push(String(price));return [id];},
  async claim(){return null;},async store(){},
 });
 const invoke=(body:object,origin='https://ootd.web.id')=>handler(new Request(url+'/search',{
  method:'POST',headers:{Origin:origin,apikey:'pub','Content-Type':'application/json'},body:JSON.stringify(body)
 }));
 return {invoke,calls};
}

test('IDR budget is enforced from query text',()=>{
 assert.equal(maxPrice('cari abaya di bawah Rp300 ribu'),299999);
 assert.equal(maxPrice('maksimal Rp250.000'),250000);
 assert.equal(maxPrice('sampai Rp1,2 juta'),1200000);
 assert.equal(maxPrice('model hijab hijau'),null);
});
test('retired image search never invokes provider and text price filtering works',async()=>{
 const {invoke,calls}=fixture();
 assert.equal((await invoke({image:'/9j/AA==',query:'abaya'})).status,400);
 assert.deepEqual(calls,[]);
 const text=await invoke({query:'abaya di bawah Rp300 ribu'});assert.equal(text.status,200);
 assert.deepEqual(await text.json(),{ids:[id]});
 assert.deepEqual(calls,['text','embed-text','299999']);
});
test('Gemini throttling leaves the ordinary search available',async()=>{
 const result=await fixture(true).invoke({query:'warna gelap'});
 assert.equal(result.status,429);assert.match((await result.json()).message,/Pencarian berdasarkan deskripsi/);
});
test('invalid input and foreign origins do not reach the provider',async()=>{
 const {invoke,calls}=fixture();
 assert.equal((await invoke({image:'bad',query:''})).status,400);
 assert.equal((await invoke({query:'a'.repeat(201)})).status,400);
 assert.equal((await invoke({query:'abaya'},'https://elsewhere.example')).status,403);
 assert.deepEqual(calls,[]);
});
