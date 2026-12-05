import {test} from 'node:test';
import assert from 'node:assert/strict';
import {journalReadiness,type JournalArticleState} from '../lib/journal-readiness';
const article:JournalArticleState={id:'a',title:'Artikel',status:'draft',revision:4,narration_revision:2};
test('publication readiness requires matching article and narration revisions',()=>{
 const job={state:'ready',article_revision:4};
 assert.equal(journalReadiness(job,article,{article_id:'a',article_revision:1,state:'ready',error_code:null}),'Menunggu narasi revisi terbaru');
 assert.equal(journalReadiness({...job,article_revision:3},article),'Draf berubah · perlu ditinjau');
 assert.equal(journalReadiness(job,article,{article_id:'a',article_revision:2,state:'ready',error_code:null}),'Artikel dan narasi siap');
 assert.equal(journalReadiness(job,article,{article_id:'a',article_revision:2,state:'failed',error_code:'tts_failed'}),'Narasi gagal · coba lagi');
});
