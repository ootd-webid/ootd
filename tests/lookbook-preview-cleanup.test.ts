import test from 'node:test';
import assert from 'node:assert/strict';
import {publishedPreviewCleanup} from '../supabase/functions/ootd-drive-archive/lookbook-preview-cleanup';
const product='12345678-1234-1234-1234-123456789abc',id='22345678-1234-1234-1234-123456789abc',source='32345678-1234-1234-1234-123456789abc',base=product+'/'+id,pre='_preview/cloudflare-lookbook/'+base+'/',hash='a'.repeat(64);
const job={id,product_id:product,source_id:source,state:'published',metrics:{pipeline:'review-v2',master_type:'image/png',master_bytes:100,reference_path:pre+'reference.png',master_path:pre+'master.png',detail_path:pre+'1080.webp',thumbnail_path:pre+'360.webp',master_sha256:hash,source_sha256:hash,detail_sha256:hash,thumbnail_sha256:hash}};
const row={archive_key:'asset:'+product+':photo:'+id,product_id:product,quality:'original',source_bucket:'ootd-media-masters',source_path:base+'-photo-master',verified_at:'2026-12-22',sha256:hash,bytes:100};
test('only exact published, verified-original lookbook preview paths are disposable',()=>{
 const p=publishedPreviewCleanup(job,row);assert.ok(p);assert.deepEqual(p.paths,[pre+'reference.png',pre+'master.png',pre+'1080.webp',pre+'360.webp']);
 assert.equal(p.detail,base+'-1080.webp');assert.equal(p.source,product+'/'+source+'-1080.webp');
 for(const state of ['review','approved','failed','rejected'])assert.equal(publishedPreviewCleanup({...job,state},row),null);
 assert.equal(publishedPreviewCleanup(job,{...row,sha256:'b'.repeat(64)}),null);
 assert.equal(publishedPreviewCleanup(job,{...row,bytes:99}),null);
 assert.equal(publishedPreviewCleanup(job,{...row,quality:'best_available'}),null);
 assert.equal(publishedPreviewCleanup({...job,metrics:{...job.metrics,detail_path:base+'-1080.webp'}},row),null);
 assert.equal(publishedPreviewCleanup(job,null),null);
});
