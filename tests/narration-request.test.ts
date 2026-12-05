import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('TTS request reads article text without editorial instructions',()=>{
 const source=readFileSync('supabase/functions/ootd-social-media/journal-audio.ts','utf8');
 assert.match(source,/parts:\[\{text\}\]/);
 assert.doesNotMatch(source,/text:prompt|TRANSKRIP:|Bacakan hanya/);
});
