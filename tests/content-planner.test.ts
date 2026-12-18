import test from 'node:test';
import assert from 'node:assert/strict';
import {createContentPlan,plannerDurations,plannerConcepts,plannerEmotions,plannerWordRange,validatePlannerOptions,wordCount,validNarration,type PlannerOptions} from '../supabase/functions/ootd-caption/content-planner';
test('all options produce silent ten-second video, storyboard and duration-bound voice over',()=>{
 for(const duration of plannerDurations)for(const concept of Object.keys(plannerConcepts) as PlannerOptions['concept'][])for(const emotion of Object.keys(plannerEmotions) as PlannerOptions['emotion'][])for(const variant of [0,1,4]){
  const plan=createContentPlan({id:'p',name:'Afada Aghna Abaya Soft Pad Set'}, {duration,concept,emotion,variant});
  assert.equal(plan.duration,duration);const [min,max]=plannerWordRange(duration);
  assert.ok(wordCount(plan.narration)>=min&&wordCount(plan.narration)<=max,JSON.stringify({duration,concept,emotion,variant,n:wordCount(plan.narration)}));
  assert.match(plan.storyboard,/6 panel/);assert.match(plan.video,/exactly 10 seconds/);assert.match(plan.video,/EVERY visible face in EVERY frame/);assert.match(plan.video,/No text.*music or audio/);assert.ok(plan.video.includes(plan.narration));assert.ok(plan.storyboard.includes(plan.narration));assert.match(plan.emotionPrompt,new RegExp(duration+' detik'));
 }
});
test('invalid options and invented claims are rejected; provider failure falls back',()=>{
 const options:PlannerOptions={duration:15,concept:'story',emotion:'casual',variant:0};
 assert.equal(validatePlannerOptions({...options,duration:10}),null);
 assert.equal(validatePlannerOptions({...options,emotion:'__proto__'}),null);
 assert.deepEqual(validatePlannerOptions(options),options);
 assert.equal(validNarration(['Aku sudah pakai dan nyaman.','Ini bahan premium.','Stok terbatas!'],options),false);
 assert.equal(createContentPlan({id:'p',name:'Peci polos'},options,[]).provider,'template');
});
