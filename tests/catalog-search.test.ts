import {test} from 'node:test';
import assert from 'node:assert/strict';
import {BusyError,maxPrice,photoBusy,searchHandler} from '../supabase/functions/ootd-search/handler';

const url='https://fixture.supabase.co/functions/v1/ootd-search';
const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const image='/9j/AA==';
function fixture(blockPhoto=false,providerBusy=false){
 const calls:string[]=[];
 const handler=searchHandler('pub',{
  async features(){return {text:true,photo:true};},
  async reserve(kind){calls.push(kind);return !(blockPhoto&&kind==='photo');},
  async embed(text,photo){calls.push(photo?'embed-photo':'embed-text');if(providerBusy)throw new BusyError();return [1,2];},
  async matches(_,photo,price){calls.push(String(price));return [id];},
  async claim(){return null;},async cover(){return image;},async store(){},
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
test('photo cutoff does not invoke Gemini and leaves text available',async()=>{
 const {invoke,calls}=fixture(true);
 const photo=await invoke({image,query:''});assert.equal(photo.status,429);
 assert.equal((await photo.json()).message,photoBusy);
 assert.deepEqual(calls,['photo']);
 const text=await invoke({query:'abaya di bawah Rp300 ribu'});assert.equal(text.status,200);
 assert.deepEqual(await text.json(),{ids:[id]});
 assert.deepEqual(calls,['photo','text','embed-text','299999']);
});
test('Gemini throttling returns the same photo message',async()=>{
 const result=await fixture(false,true).invoke({image,query:'warna gelap'});
 assert.equal(result.status,429);assert.equal((await result.json()).message,photoBusy);
});
test('invalid input and foreign origins do not reach the provider',async()=>{
 const {invoke,calls}=fixture();
 assert.equal((await invoke({image:'bad',query:''})).status,400);
 assert.equal((await invoke({query:'a'.repeat(201)})).status,400);
 assert.equal((await invoke({query:'abaya'},'https://elsewhere.example')).status,403);
 assert.deepEqual(calls,[]);
});
