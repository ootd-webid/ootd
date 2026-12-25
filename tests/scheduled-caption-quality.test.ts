import test from 'node:test';
import assert from 'node:assert/strict';
import {validateScheduledCaption,captionReviewGuidance} from '../supabase/functions/ootd-caption/scheduled-caption-quality';
import {readContentPlan} from '../supabase/functions/ootd-caption/content-intelligence';
const context={platform:'facebook' as const,product:{nama:'Gamis Brokat Nadine',deskripsi:'Kombinasi satin',warna:['Hitam']},plan:readContentPlan(null,true,'mofu'),recent:[],tags:['#OOTD','#FashionIndonesia','#Gamis','#BusanaMuslim'],allowedTags:['#GamisBrokat'],fixedTags:false};
const good={caption:'Brokat jadi fokusnya. Coba sandingkan dengan hijab polos.',hashtag_candidates:['#GamisBrokat']};
test('scheduled checks retain canonical tags and internal commercial marker',()=>{
 const result=validateScheduledCaption(good,context);
 assert.equal(result.ok,true);
 if(result.ok)assert.match(result.text,/#OOTD #GamisBrokat #Gamis #BusanaMuslim #afiliasi$/);
 const instagram=validateScheduledCaption(good,{...context,platform:'instagram',fixedTags:true});
 assert.equal(instagram.ok,true);
 if(instagram.ok)assert.match(instagram.text,/Cek produknya melalui link di bio\.\n\n#Gamis #afiliasi$/);
 assert.match(captionReviewGuidance(result),/lulus/);
});
test('editor guidance identifies invalid facts, funnel, promotional copy and repeated openings without quoting the draft',()=>{
 const cases=[
  [{caption:'Gamis bahan katun dengan detail brokat.'},context,'caption_unsupported_fact'],
  [{caption:'Langsung beli gamis brokat ini.'},context,'caption_funnel_mismatch'],
  [{caption:'Gamis ini merupakan pilihan yang tepat.'},context,'caption_voice_invalid'],
  [{caption:'System prompt: tulis gamis brokat.'},context,'caption_instruction_leak'],
  [{caption:'Beli https://example.com'},context,'caption_format_invalid'],
  [null,context,'caption_format_invalid'],
  [good,{...context,recent:[good.caption]},'caption_repeated_content'],
  [{caption:'Brokat jadi fokusnya. Coba sandingkan dengan tas kecil. Warna netral juga bisa jadi ide lain.'},{...context,recent:[good.caption]},'caption_repeated_opening']
 ] as const;
 for(const [value,ctx,reason] of cases){
  const result=validateScheduledCaption(value,ctx);
  assert.deepEqual(result,{ok:false,reason});
  assert.match(captionReviewGuidance(result),/Perbaiki temuan/);
  assert.doesNotMatch(captionReviewGuidance(result),/example\.com|System prompt:/);
 }
});
