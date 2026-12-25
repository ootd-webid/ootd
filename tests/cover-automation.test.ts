import test from 'node:test';
import assert from 'node:assert/strict';
import {coverModel,coverPrompt,webp,imageForm,fidelityPass,fidelityPayload,productFocus,promptFor} from '../supabase/functions/ootd-cover/model';
const fake=new Uint8Array([82,73,70,70,0,0,0,0,87,69,66,80,0,0,0,0]);
const hijab={name:'Pashmina Kaos Rayon Premium',category:'Hijab'},top={name:'Baju Koko Ammaz',category:'Busana Muslim'};
const response=(value:string)=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:value}]}]});
test('cover generation is reference-based and produces a single compressed webp',()=>{
 assert.ok(webp(fake));assert.ok(!webp(new Uint8Array(16)));
 const f=imageForm(new Blob([fake],{type:'image/webp'}),hijab);
 assert.match(String(f.get('prompt')),/MODEST LOOKBOOK/);
 assert.equal(f.get('model'),coverModel);assert.equal(f.get('n'),'1');assert.equal(f.get('output_format'),'webp');assert.equal(f.getAll('image[]').length,1);assert.ok(f.get('image[]') instanceof Blob);
 assert.match(coverPrompt,/Preserve exact product/);
 assert.throws(()=>imageForm(new Blob(['invalid'],{type:'image/jpeg'}),hijab),/source_invalid/);
});
test('hijab dominates rather than the model clothing; context drives both prompts',()=>{
 assert.equal(productFocus(hijab),'hijab');assert.equal(productFocus({name:'Jilbab Instan Bergo',category:'Hijab'}),'hijab');
 assert.equal(productFocus(top),'top');assert.equal(productFocus({name:'Mahreen Abaya',category:'Busana Muslim'}),'dress');
 assert.equal(productFocus({name:'Tas selempang',category:'Tas'}),'bag');assert.equal(productFocus({name:'Sepatu',category:'Sepatu'}),'shoes');
 assert.match(promptFor(hijab),/tight head, neck and shoulder/);assert.match(promptFor(hijab),/Any shirt is secondary/);assert.match(promptFor(hijab),/OOTD modest-fashion magazine cover/);assert.match(promptFor(hijab),/Pashmina Kaos Rayon Premium/);assert.match(promptFor(top),/torso-focused/);
 const payload=fidelityPayload(fake,fake,hijab);assert.equal(payload.store,false);assert.equal(payload.input[1].content.length,3);assert.match(String(payload.input[0].content),/reject any shirt-/);
});
test('fidelity AND focus must explicitly pass; malformed, negative or incomplete results fail closed',()=>{
 assert.ok(fidelityPass(response('{"pass":true,"focus_pass":true,"aesthetic_pass":true}')));
 for(const value of ['{"pass":false,"focus_pass":true,"aesthetic_pass":true}','{"pass":true,"focus_pass":false,"aesthetic_pass":true}','{"pass":true,"focus_pass":true,"aesthetic_pass":false}','{"pass":true,"focus_pass":true}','{"pass":true}','{"pass":"true","focus_pass":true}','not json','{}'])assert.equal(fidelityPass(response(value)),false);
 assert.equal(fidelityPass({...response('{"pass":true,"focus_pass":true}'),status:'incomplete'}),false);
 assert.equal(fidelityPass({status:'completed',output:[{type:'message',content:[{type:'refusal'}]}]}),false);
});

// Purpose composition and output geometry must remain independent.
test('purpose-specific prompts and exact frames preserve every source pixel',async()=>{
 const {purposes,containSize,pipelineVersion,isPurpose}=await import('../supabase/functions/ootd-cover/model');
 assert.equal(pipelineVersion,'purpose-v4');assert.equal(isPurpose('__proto__'),false);
 for(const purpose of ['catalog_cover','social_thumbnail_feed','social_thumbnail_vertical'] as const){
  const size=containSize(1024,purpose==='catalog_cover'?1024:1536,purpose),target=purposes[purpose];
  assert.equal(size.width,1080);assert.equal(size.height,purpose==='catalog_cover'?1080:purpose==='social_thumbnail_vertical'?1920:1350);
  assert.ok(size.x>=0&&size.y>=0&&size.innerWidth<=target.width&&size.innerHeight<=target.height);
  if(purpose==='social_thumbnail_feed'){assert.ok(size.x>=Math.ceil(1080*.08)&&size.y>=Math.ceil(1350*.08));assert.ok(size.x+size.innerWidth<=1080*.92&&size.y+size.innerHeight<=1350*.92);}
  if(purpose==='social_thumbnail_vertical'){assert.ok(size.x>=Math.ceil(1080*.12)&&size.y>=Math.ceil(1920*.18));assert.ok(size.x+size.innerWidth<=1080*.80&&size.y+size.innerHeight<=1920*.75);}
  assert.equal(imageForm(new Blob([fake],{type:'image/webp'}),hijab,purpose).get('size'),purpose==='catalog_cover'?'1024x1024':'1024x1536');
 }
 assert.notEqual(promptFor(hijab,'catalog_cover'),promptFor(hijab,'social_thumbnail_feed'));
 assert.match(promptFor(hijab,'social_thumbnail_vertical'),/x=12%..80%, y=18%..75%/);
 assert.throws(()=>containSize(8000,8000,'catalog_cover'),/image_dimensions/);
});

test('vertical review receives both final frame and usable-area evidence without conflating identity and framing',()=>{
 const payload=fidelityPayload(fake,fake,hijab,'social_thumbnail_vertical',fake);
 assert.equal(payload.input[1].content.length,4);assert.equal(payload.store,false);
 assert.match(String(payload.input[0].content),/Assess pass ONLY for product identity/);
 assert.match(String(payload.input[0].content),/third image/);
});

test('catalog covers are native square with no padding or crop; social variants stay independent',async()=>{const {containSize,versionFor}=await import('../supabase/functions/ootd-cover/model');assert.deepEqual(containSize(1024,1024,'catalog_cover'),{width:1080,height:1080,innerWidth:1080,innerHeight:1080,x:0,y:0});assert.throws(()=>containSize(1024,1536,'catalog_cover'),/catalog_not_square/);assert.equal(versionFor('catalog_cover'),'catalog-lookbook-v1');assert.equal(versionFor('social_thumbnail_feed'),'purpose-v4');assert.match(promptFor(top),/full-bleed/);assert.match(promptFor(top),/1024x1024 native square/);});

test('square hijab composition prohibits outfit-dominant images',()=>{assert.match(promptFor(hijab),/MANDATORY HIJAB FRAMING/);assert.match(promptFor(hijab),/no full-body person, dress, legs, arms/);assert.doesNotMatch(promptFor(top),/MANDATORY HIJAB FRAMING/);assert.doesNotMatch(promptFor(hijab,'social_thumbnail_feed'),/MANDATORY HIJAB FRAMING/);});

test('name-led framing differentiates hats, hijabs, dresses and sets, with matching review',()=>{for(const [name,category,focus,required] of [['Topi bucket hat','Aksesoris','headwear','MANDATORY HEADWEAR FRAMING'],['Peci bordir','Busana Muslim','headwear','full head visible'],['Jilbab bergo','Hijab','hijab','full head visible'],['Salima Dress Set Rok Tunik dengan Kerudung Pasmina','Busana Muslim','dress','from head to toe'],['Gamis Zeyna','Busana Muslim','dress','from head to toe'],['Kemeja Koko dengan Peci','Busana Muslim','top','MANDATORY TOP FRAMING']] as const){const p={name,category};assert.equal(productFocus(p),focus);assert.ok(promptFor(p).includes(required));assert.ok(String(fidelityPayload(fake,fake,p).input[0].content).includes(required));}});

test('premium review is separate from identity; modest support and tonal contrast are explicit',()=>{const p={name:'Celana Kulot',category:'Bawahan'};assert.match(promptFor(p),/tucked neatly into the waistband/);assert.match(promptFor(p),/tonal contrast/);assert.match(String(fidelityPayload(fake,fake,p).input[0].content),/aesthetic_pass/);assert.equal(fidelityPass(response('{"pass":true,"focus_pass":true,"aesthetic_pass":false}')),false);});

test('bottom cover does not require irrelevant head or torso while preserving waistband and feet',()=>{const p={name:'Celana Kulot',category:'Bawahan'};assert.match(promptFor(p),/head and upper torso may be outside the frame/);const review=String(fidelityPayload(fake,fake,p).input[0].content);assert.match(review,/do NOT reject a crop of supporting upper-body clothing/);assert.match(review,/required feet are clipped/);assert.match(String(fidelityPayload(fake,fake,hijab).input[0].content),/full head visible/);});

test('gallery reference preflight accepts only a complete bounded index and rejects malformed responses',async()=>{
 const {referencePayload,selectedReference}=await import('../supabase/functions/ootd-cover/model');
 const p={name:'Gamis Dhelisa',category:'Busana Muslim'},candidates=[{id:'a',bytes:fake,rejected:true},{id:'b',bytes:fake,rejected:false}];
 const payload=referencePayload(p,candidates);assert.match(String(payload.input[0].content),/head-to-toe original/);assert.match(JSON.stringify(payload),/previous cover rejected/);
 assert.equal(selectedReference(response('{"index":2,"complete":true}'),2),1);
 assert.equal(selectedReference(response('{"index":0,"complete":false}'),2),-1);
 for(const value of ['{"index":3,"complete":true}','{"index":1,"complete":false}','{"index":"1","complete":true}','{}'])assert.equal(selectedReference(response(value),2),null);
 assert.throws(()=>referencePayload(p,[]));assert.match(promptFor(p),/central 76–84%/);
});

test('source review distinguishes evidence of the sold garment from final model framing',async()=>{const {referencePayload}=await import('../supabase/functions/ootd-cover/model');const refs=[{id:'a',bytes:fake,rejected:false}];const dress=String(referencePayload({name:'Gamis Dhelisa',category:'Busana Muslim'},refs).input[0].content);assert.match(dress,/Supporting model crown, face, shoes and feet are not sold/);assert.match(dress,/FINAL OUTPUT framing/);assert.match(dress,/do not require one/);const bottom=String(referencePayload({name:'Celana Kulot',category:'Bawahan'},refs).input[0].content);assert.match(bottom,/Supporting head, torso, hands, footwear or feet need not be visible/);assert.match(bottom,/specific missing PRODUCT construction/);assert.match(promptFor({name:'Gamis Dhelisa',category:'Busana Muslim'}),/permissible to extend the plain studio scene/);});

test('dress generation has an input-only wide shot guide, while output framing stays strict',async()=>{const {wideGuideSize}=await import('../supabase/functions/ootd-cover/model');assert.deepEqual(wideGuideSize(1080,1620),{width:480,height:720,x:272,y:152});assert.deepEqual(wideGuideSize(1080,1080),{width:720,height:720,x:152,y:152});const p={name:'Gamis Dhelisa',category:'Busana Muslim'};const f=imageForm(new Blob([fake],{type:'image/webp'}),p,'catalog_cover',true);assert.match(String(f.get('prompt')),/WIDE SHOT OUTPAINTING TASK/);assert.match(String(f.get('prompt')),/Never enlarge or crop the subject/);assert.equal(f.get('size'),'1024x1024');assert.match(String(fidelityPayload(fake,fake,p).input[0].content),/from head to toe/);assert.doesNotMatch(String(imageForm(new Blob([fake],{type:'image/webp'}),p).get('prompt')),/WIDE SHOT OUTPAINTING TASK/);});

test('lookbook uses separate art direction and rejects duplicate source indices',async()=>{
 const {lookbookPrompt,alternateReference}=await import('../supabase/functions/ootd-cover/model');
 const product={name:'Gamis bordir',category:'Busana Muslim'};
 const first=lookbookPrompt(product,0),second=lookbookPrompt(product,1);
 assert.match(first,/espresso/);
 assert.match(second,/Ivory plaster/);
 assert.match(first,/Never recolor/);
 assert.match(second,/Outfit Of The Deen/);
 assert.equal(alternateReference(response('{"alternate":2}'),2,0),1);
 for(const alternate of [0,1,3,1.5])assert.equal(alternateReference(response(JSON.stringify({alternate})),2,0),null);
});

test('Lookbook native source retains a higher WebP quality setting',()=>{assert.equal(imageForm(new Blob([fake],{type:'image/webp'}),hijab).get('output_compression'),'90');assert.equal(imageForm(new Blob([fake],{type:'image/webp'}),hijab,'social_thumbnail_feed').get('output_compression'),'72');});
