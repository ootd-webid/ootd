import test from 'node:test';import assert from 'node:assert/strict';
import {marketplaceSearchPayload,verifiedSearchValue,openaiMarketplace,resolveShopeeProduct} from '../supabase/functions/ootd-caption/market-web';
const link='https://shopee.co.id/product/123/456?utm_source=affiliate';
const canonical='https://shopee.co.id/gamis-i.123.456';
const review={stars:3,visible:true,summary:'Jahitan kurang rapi menurut pembeli',evidence:'jahitan kurang rapi',source_url:canonical};
const response=(url=canonical,opened=true,cited=true,source=canonical)=>({status:'completed',output:[{type:'web_search_call',status:'completed',action:{type:opened?'open_page':'search',url}},{type:'message',content:[{type:'output_text',text:JSON.stringify({same_product:true,source_url:source,market_data:{reviews:[review]}}),annotations:cited?[{type:'url_citation',url}]:[]}]}]});
test('market search requires exact marketplace and bounded tools',()=>{
 const p=marketplaceSearchPayload(link,'Read the product')!;
 assert.equal(p.model,'gpt-6-luna');assert.equal(p.max_tool_calls,2);assert.equal(p.store,false);assert.equal(p.tools[0].search_context_size,'low');assert.deepEqual(p.tools[0].filters.allowed_domains,['shopee.co.id','shope.ee']);assert.equal(marketplaceSearchPayload('https://shopee.co.id.evil.invalid/x','x'),null);
});
test('reject wrong product, missing page open or missing citation',()=>{
 assert.equal(verifiedSearchValue(response('https://shopee.co.id/product/123/999'),link),null);
 assert.equal(verifiedSearchValue(response(canonical,false),link),null);
 assert.equal(verifiedSearchValue(response(canonical,true,false),link),null);
 assert.equal(verifiedSearchValue(response(),'https://s.shopee.co.id/abc'),null);
 assert.equal(verifiedSearchValue(response(),link)?.market_data.reviews.length,1);
});
test('invalid review evidence is excluded, not manufactured',()=>{
 const r=response();
 const v=JSON.parse(r.output[1].content![0].text);
 v.market_data.reviews=[review,{...review,stars:0},{...review,source_url:'https://shopee.co.id/product/123/999'},{...review,evidence:''}];
 r.output[1].content![0].text=JSON.stringify(v);
 assert.equal(verifiedSearchValue(r,link)?.market_data.reviews.length,1);
});
test('OpenAI provider failure is returned for existing Gemini fallback',async()=>{
 const v=await openaiMarketplace(link,'test','fake',async()=>new Response(null,{status:503}),()=>{});
 assert.equal(v,null);
 const ok=await openaiMarketplace(link,'test','fake',async()=>new Response(JSON.stringify(response())),()=>{});
 assert.equal(ok?.provider,'openai');
});

test('short links resolve only through allowlisted explicit redirects',async()=>{
 const short='https://s.shopee.co.id/abc';let calls=0;
 const safe=await resolveShopeeProduct(short,async(url,init)=>{calls++;assert.equal(url,short);assert.equal(init?.method,'HEAD');assert.equal(init?.redirect,'manual');return new Response(null,{status:302,headers:{location:canonical}});});
 assert.equal(safe,canonical);assert.equal(calls,1);
 const rejected=await resolveShopeeProduct(short,async()=>new Response(null,{status:302,headers:{location:'https://evil.invalid/product/123/456'}}));
 assert.equal(rejected,short);
 const found=await openaiMarketplace(short,'test','fake',async(url)=>String(url)===short?new Response(null,{status:302,headers:{location:canonical}}):new Response(JSON.stringify(response())),()=>{});
 assert.equal(found?.source_url,canonical);
});
