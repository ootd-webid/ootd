import {isInstagramEngagementComment,instagramEngagementComment} from '../supabase/functions/ootd-social/instagram-engagement';
import test from 'node:test';
import assert from 'node:assert/strict';
import {publicationComments,inspectMedia,PublishProblem,prepareMeta,facebookReelState,makeCaption,metaCommentTags,facebookNarrativeHashtags,metaErrorDiagnostic,publicationFailureOutcome,type MetaTransport,type PublishDraft} from '../supabase/functions/ootd-social/meta-publisher';

function fixture(){
 const calls:{method:string;path:string;params:Record<string,string>}[]=[];
 let next=100;
 const t:MetaTransport={
  async get(path,params){calls.push({method:'GET',path,params});return {status_code:'FINISHED'};},
  async post(path,params){
   calls.push({method:'POST',path,params});
   if(params.upload_phase==='start')return {video_id:'123',upload_url:'https://rupload.facebook.com/example'};
   if(params.upload_phase==='finish')return {success:true};
   if(path.endsWith('/photos'))return {id:String(next++),post_id:'1_2'};
   return {id:String(next++)};
  },
  async upload(path,fileUrl){calls.push({method:'UPLOAD',path,params:{fileUrl}});},
  async wait(){}
 };
 return {t,calls};
}
const q:PublishDraft={platform:'instagram_reels',content_kind:'reels',caption:'Cek melalui link di bio. #afiliasi',affiliate_url:'https://s.shopee.co.id/example',comment_hashtags:['#OOTD']};
const video=[{url:'https://storage.example/video.mp4',type:'video' as const}];
const image=[{url:'https://storage.example/photo.jpg',type:'photo' as const}];

test('Instagram does not send a public request until send()',async()=>{
 const {t,calls}=fixture();const p=await prepareMeta(t,'1','2',q,video);
 assert.deepEqual(calls.map(c=>c.path),['2/media','100']);
 assert.equal(calls[0].params.video_url,video[0].url);
 assert.match(calls[0].params.caption,/^Cek melalui link di bio\.[\s\S]+#OOTD/);
 assert.deepEqual(await p.send(),{state:'published',id:'101'});
 assert.equal(calls[2].path,'2/media_publish');
});
test('Facebook Reel finish remains submitted until status confirms publication',async()=>{
 const {t,calls}=fixture();const p=await prepareMeta(t,'1','2',{...q,platform:'facebook_reels'},video);
 assert.equal(calls.length,2);assert.equal(calls[0].params.upload_phase,'start');
 assert.deepEqual(await p.send(),{state:'submitted',id:'123'});
 assert.equal(calls[2].params.upload_phase,'finish');
 assert.ok(calls[2].params.description.includes(q.affiliate_url));
 assert.equal(facebookReelState({status:{publishing_phase:{status:'complete',publish_status:'published'}}}),'published');
 assert.equal(facebookReelState({status:{publishing_phase:{status:'complete'}}}),'submitted');
});
test('Facebook carousel stages unpublished photos and sends one public feed post',async()=>{
 const {t,calls}=fixture();const p=await prepareMeta(t,'1','2',{...q,platform:'facebook_feed',content_kind:'multi'},[...image,{...image[0],url:'https://storage.example/second.jpg'}]);
 assert.equal(calls.length,2);assert.ok(calls.every(c=>c.params.published==='false'));
 await p.send();assert.equal(calls[2].path,'1/feed');
 assert.deepEqual(JSON.parse(calls[2].params.attached_media),[{media_fbid:'100'},{media_fbid:'101'}]);
});
test('Instagram rejects unknown container status, bad count and invalid caption before publishing',async()=>{
 const {t,calls}=fixture();
 await assert.rejects(()=>prepareMeta(t,'1','2',q,image),/unsupported_content_or_media/);
 assert.equal(calls.length,0);
 t.get=async()=>({status_code:'ERROR'});
 await assert.rejects(()=>prepareMeta(t,'1','2',q,video),/instagram_media_rejected/);
 assert.ok(calls.every(c=>!c.path.endsWith('/media_publish')));
 assert.match(makeCaption({...q,caption:'Padukan dengan kulot.'}),/^Padukan dengan kulot\.[\s\S]+#OOTD/);
 assert.throws(()=>makeCaption({...q,platform:'instagram_feed',content_kind:'photo',caption:'Tanpa penanda'}),/missing_disclosure/);
 assert.throws(()=>makeCaption({...q,caption:'#afiliasi'}),/invalid_caption/);
 assert.throws(()=>makeCaption({...q,caption:'https://example.com #afiliasi'}),/invalid_caption/);
});
test('Facebook feed photo records the actual post ID, not the photo object',async()=>{
 const {t,calls}=fixture();const p=await prepareMeta(t,'1','2',{...q,platform:'facebook_feed',content_kind:'photo'},image);
 assert.equal(calls.length,0);assert.deepEqual(await p.send(),{state:'published',id:'1_2'});
});

test('Instagram Reel retries resume the saved nonpublic container instead of uploading again',async()=>{
 const {t,calls}=fixture();let saved:string|undefined;let polls=0;
 const checkpoint={save:async(container:string)=>{saved=container;}};
 t.get=async(path,params)=>{calls.push({method:'GET',path,params});polls++;return {status_code:polls<=4?'IN_PROGRESS':'FINISHED'};};
 await assert.rejects(()=>prepareMeta(t,'1','2',q,video,checkpoint),/instagram_processing/);
 assert.equal(saved,'100');
 assert.equal(calls.filter(c=>c.path==='2/media').length,1);
 assert.equal(calls.filter(c=>c.path==='2/media_publish').length,0);
 const p=await prepareMeta(t,'1','2',q,video,{...checkpoint,container:saved});
 assert.equal(calls.filter(c=>c.path==='2/media').length,1);
 assert.equal(calls.filter(c=>c.path==='100').length,5);
 await p.send();
 assert.equal(calls.filter(c=>c.path==='2/media_publish').length,1);
 assert.equal(calls.at(-1)?.params.creation_id,'100');
});
test('Checkpoint persistence failure cannot start public send',async()=>{
 const {t,calls}=fixture();
 await assert.rejects(()=>prepareMeta(t,'1','2',q,video,{save:async()=>{throw Error('checkpoint failed');}}),/checkpoint failed/);
 assert.deepEqual(calls.map(c=>c.path),['2/media']);
});

test('Instagram photo uses the saved parent container on retry',async()=>{
 const {t,calls}=fixture();const draft={...q,platform:'instagram_feed',content_kind:'photo'};
 let saved='';t.get=async()=>({status_code:'IN_PROGRESS'});
 await assert.rejects(()=>prepareMeta(t,'1','2',draft,image,{save:async id=>{saved=id;}}),/instagram_processing/);
 assert.equal(saved,'100');t.get=async()=>({status_code:'FINISHED'});
 const prepared=await prepareMeta(t,'1','2',draft,image,{container:saved,save:async()=>{throw Error('unexpected new parent');}});
 assert.equal(calls.filter(c=>c.path==='2/media').length,1);await prepared.send();
 assert.equal(calls.at(-1)?.params.creation_id,saved);
});
test('Instagram carousel resumes saved children and persists the parent',async()=>{
 const {t,calls}=fixture();const draft={...q,platform:'instagram_feed',content_kind:'multi'},photos=[...image,{url:'https://storage.example/second.jpg',type:'photo' as const}];
 let children:string[]=[];let parent:string|undefined;
 const checkpoint={save:async(id:string)=>{parent=id;},saveChildren:async(ids:string[])=>{children=ids;}};
 t.get=async()=>({status_code:'IN_PROGRESS'});
 await assert.rejects(()=>prepareMeta(t,'1','2',draft,photos,checkpoint),/instagram_processing/);
 assert.deepEqual(children,['100','101']);assert.equal(parent,undefined);
 t.get=async()=>({status_code:'FINISHED'});
 const prepared=await prepareMeta(t,'1','2',draft,photos,{...checkpoint,children});
 assert.equal(calls.filter(c=>c.params.is_carousel_item==='true').length,2);
 assert.equal(calls.filter(c=>c.params.media_type==='CAROUSEL').length,1);
 assert.equal(parent,'102');await prepared.send();
 assert.equal(calls.at(-1)?.params.creation_id,parent);
});

test('shared final caption and topical comment tags obey channel boundaries',async()=>{
 const draft={...q,caption:'Padu padan kulot palazzo. #afiliasi #KulotPalazzo',comment_hashtags:['#OOTD','#ootd','#KulotPalazzo','#PaduPadan','#Fashion','#Extra','#AFILIASI']};
 assert.deepEqual(metaCommentTags(draft.caption,draft.comment_hashtags).toLowerCase().split(' '),['#ootd','#padupadan','#fashion','#extra']);
 assert.ok(facebookNarrativeHashtags(draft.caption).includes('#KulotPalazzo'));
 assert.ok(!facebookNarrativeHashtags(draft.caption).includes('#OOTDLebaran'));
 const {t,calls}=fixture();await prepareMeta(t,'1','2',draft,video);
 assert.equal(calls[0].params.caption,makeCaption(draft));
 assert.doesNotMatch(calls[0].params.caption,/#afiliasi/i);
 assert.doesNotMatch(calls[0].params.caption,/^Iklan\b/i);
});

test('Facebook and Instagram editorial append hashtags matching the fashion topic',()=>{
 for(const platform of ['facebook_text','instagram_feed']){
  const caption=makeCaption({editorial:true,platform,content_kind:platform==='facebook_text'?'text':'photo',caption:'Peci bludru memberi sentuhan rapi untuk acara keluarga. Pilih tinggi yang terasa pas dan padukan dengan kemeja sederhana.',affiliate_url:'',comment_hashtags:[]});
  assert.match(caption,/#PeciPria/);
  assert.match(caption,/#BahanBludru/);
  assert.doesNotMatch(caption,/#HijabStyle/);
  assert.ok((caption.match(/#/g)||[]).length<=5);
 }
});

test('signed media probe retries network and missing media without sending a post',async()=>{
 const url='https://example.invalid/media.mp4';
 await assert.rejects(()=>inspectMedia(url,async()=>{throw new TypeError('network');}),e=>e instanceof PublishProblem&&e.code==='media_probe_network'&&e.retryable);
 await assert.rejects(()=>inspectMedia(url,async()=>new Response(null,{status:503})),e=>e instanceof PublishProblem&&e.code==='media_unavailable'&&e.retryable);
 await assert.rejects(()=>inspectMedia(url,async()=>new Response(null,{status:200})),e=>e instanceof PublishProblem&&e.code==='media_unavailable'&&e.retryable);
 assert.deepEqual(await inspectMedia(url,async(_url,init)=>{assert.equal(init?.method,'HEAD');return new Response(null,{headers:{'content-type':'video/mp4','content-length':'1024'}});}),{mime:'video/mp4',size:1024});
});

test('independent comments preserve exact product URL and ask interactive questions',()=>{
 const reel:PublishDraft={platform:'facebook_reels',content_kind:'reels',caption:'Gamis nyaman #afiliasi',affiliate_url:'https://example.invalid/product?a=1',comment_hashtags:['#Gamis','#OOTD']};
 assert.equal(publicationComments(reel).link,'Klik link di bawah 👇\nhttps://example.invalid/product?a=1');
 assert.match(publicationComments(reel).hashtags,/\?$/);
 assert.doesNotMatch(publicationComments(reel).hashtags,/#|https?:/);
 assert.equal(publicationComments({...reel,affiliate_url:'http://example.invalid'}).link,'');
 assert.equal(publicationComments({...reel,caption:'Gamis nyaman'}).link,publicationComments(reel).link);
 assert.equal(publicationComments({...reel,platform:'instagram_reels'}).link,'');
 assert.ok(isInstagramEngagementComment(publicationComments({...reel,platform:'instagram_reels'}).hashtags));
 const editorial:PublishDraft={platform:'facebook_text',content_kind:'text',editorial:true,caption:'Padu padan hijab untuk kegiatan sehari-hari',affiliate_url:'',comment_hashtags:[]};
 assert.match(publicationComments(editorial).hashtags,/\?$/);
 assert.doesNotMatch(publicationComments(editorial).hashtags,/#|https?:/);
 assert.equal(publicationComments(editorial).link,'');
 const full={...reel,caption:'Gamis nyaman #afiliasi #A #B #C #D',comment_hashtags:['#E']};
 assert.match(publicationComments(full).hashtags,/\?$/);
 assert.doesNotMatch(publicationComments(full).hashtags,/#|https?:/);
});
test('Facebook photo editorial uses private rendered image and no affiliate URL',async()=>{
 const {t,calls}=fixture();
 const q:PublishDraft={platform:'facebook_feed',content_kind:'photo',editorial:true,caption:'Padu padan warna netral membuat tampilan sehari-hari terasa lebih serasi.',affiliate_url:'',comment_hashtags:[]};
 const ready=await prepareMeta(t,'1','2',q,[{url:'https://example.invalid/editorial.jpg',type:'photo'}]);
 assert.equal(calls.length,0);
 assert.equal((await ready.send()).state,'published');
 assert.equal(calls[0].path,'1/photos');
 assert.equal(calls[0].params.published,'true');
 assert.match(calls[0].params.caption,/#OOTD/);
 assert.throws(()=>makeCaption({...q,affiliate_url:'https://example.invalid'}));
});


test('Instagram Reels are published to Reels only, not the main profile feed',async()=>{
 const calls:Record<string,string>[]=[];
 const t:MetaTransport={get:async()=>({status_code:'FINISHED'}),post:async(_path,params)=>{calls.push(params);return {id:'123'};},wait:async()=>{},upload:async()=>{}};
 const prepared=await prepareMeta(t,'1','2',q,[{url:'https://example.invalid/video.mp4',type:'video'}]);
 assert.equal(calls[0].media_type,'REELS');assert.equal(calls[0].share_to_feed,'false');assert.equal(calls.length,1);
 assert.equal((await prepared.send()).id,'123');
});

test('commercial wording and compound affiliate tags never reach Meta captions or comments',()=>{
 const draft={...q,caption:'Gamis afiliasi #afiliasi #ShopeeAffiliate #KontenAfiliasi #Gamis',comment_hashtags:['#Gamis','#KoleksiGamis','#AfiliasiIndonesia','#AffiliateMarketing']};
 const caption=makeCaption(draft);
 assert.doesNotMatch(caption,/afiliasi|affiliate/i);
 assert.doesNotMatch(caption,/^Iklan\b/i);
 assert.equal(metaCommentTags(draft.caption,draft.comment_hashtags),'#KoleksiGamis');
});

test('Instagram product photos carry hashtags in the caption and one bio comment',()=>{
 const draft:PublishDraft={...q,platform:'instagram_feed',content_kind:'photo',caption:'Gamis warna sage. #Gamis #gamis #afiliasi',comment_hashtags:['#PaduPadan','#komisi']};
 const caption=makeCaption(draft);
 assert.match(caption,/Gamis warna sage/);
 assert.match(caption,/#Gamis.*#PaduPadan/);
 assert.equal((caption.match(/#gamis\b/gi)??[]).length,1);
 assert.doesNotMatch(caption,/#(?:afiliasi|komisi)\b/i);
 assert.equal(publicationComments(draft).link,'');
 assert.ok(isInstagramEngagementComment(publicationComments(draft).hashtags));
 assert.equal(publicationComments({...draft,editorial:true}).link,'');
 assert.equal(publicationComments({...draft,platform:'instagram_reels'}).link,'');
});

test('topical comments exclude redundant ad and commission tags',()=>{
 const draft={...q,caption:'Gamis warna sage. #afiliasi #Gamis',comment_hashtags:['#IklanFashion','#CommissionRate','#Sponsored','#PaidPartnership','#ad','#PaduPadan']};
 assert.equal(metaCommentTags(draft.caption,draft.comment_hashtags),'#PaduPadan');
 assert.ok(isInstagramEngagementComment(publicationComments(draft).hashtags));
 assert.doesNotMatch(publicationComments(draft).hashtags,/#|https?:/);
});

test('Meta diagnostics identify preparation versus public publish without retaining raw identifiers',()=>{
 const result=metaErrorDiagnostic('POST','123456789/media',500,{code:1,error_subcode:2207001,is_transient:true,message:'Internal error https://storage.invalid/signed?token=PRIVATE',fbtrace_id:'PRIVATE',access_token:'PRIVATE'});
 assert.deepEqual(result,{method:'POST',route:'media',http_status:500,meta_code:1,meta_subcode:2207001,transient:true,category:'temporary_or_internal'});
 assert.doesNotMatch(JSON.stringify(result),/PRIVATE|123456789|https:/);
 assert.equal(metaErrorDiagnostic('POST','123456789/media_publish',500,{}).route,'media_publish');
 assert.equal(metaErrorDiagnostic('GET','123456789',400,{message:'Permission denied'}).category,'permission');
 assert.equal(metaErrorDiagnostic('GET','https://example.invalid/?token=SECRET',400,{code:'SECRET'}).route,'other');
 assert.equal(metaErrorDiagnostic('GET','123456789',400,{code:'1'}).meta_code,null);
});
test('Retryable preparation can retry, but no failure after public send can replay',()=>{
 const e=new PublishProblem('meta_http_500_1',true);
 assert.equal(publicationFailureOutcome(e,false),'retry');
 assert.equal(publicationFailureOutcome(new PublishProblem('invalid_caption'),false),'failed');
 assert.equal(publicationFailureOutcome(new Error('unknown'),false),'failed');
 for(const failure of [e,new PublishProblem('invalid_caption'),new Error('unknown'),null])assert.equal(publicationFailureOutcome(failure,true),'uncertain');
});

test('Instagram comments rotate per queue, are replay-stable and do not use hashtags',()=>{
 const results=Array.from({length:20},(_,i)=>instagramEngagementComment('Gamis polos untuk acara keluarga',String(i)));
 assert.ok(new Set(results).size>4);for(const v of results){assert.ok(isInstagramEngagementComment(v));assert.doesNotMatch(v,/#|https?:/);assert.match(v,/\?$/);}
 assert.equal(instagramEngagementComment('Gamis polos','queue-1'),instagramEngagementComment('Gamis polos','queue-1'));
});
