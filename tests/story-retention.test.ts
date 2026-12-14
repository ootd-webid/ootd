import test from 'node:test';
import assert from 'node:assert/strict';
import {safeStoryCleanup,confirmedStoryCleanup,supersededStoryCleanup} from '../supabase/functions/ootd-social-media/story-retention';
test('story cleanup protects nonterminal and incomplete receipt references',()=>{
 const jobs=[{asset_path:'a',state:'uncertain'},{asset_path:'b',state:'failed'},{asset_path:'c',state:'published',remote_id:'12',published_at:'2026-12-01T00:00:00Z'},{asset_path:'d',state:'published'},{asset_path:'e',state:'cancelled'},{asset_path:'f',state:'ready'},{asset_path:'g',state:'unknown'},{asset_path:'h',state:'published',remote_id:'13',published_at:'2026-12-01T00:00:00Z'},{asset_path:'h',state:'sending'}];
 assert.deepEqual(safeStoryCleanup(['a','b','c','c','d','e','f','g','h','orphan'],jobs),['c','e','orphan']);
});

test('early Story cleanup rechecks all references and never accepts orphans or recent receipts',()=>{
 const now=Date.parse('2026-12-14T00:00:00Z'),old='2026-12-11T00:00:00Z',fresh='2026-12-13T00:00:00Z';
 const base={state:'published',remote_id:'123_456',published_at:old,updated_at:old,render_until:null};
 const row=(id:string,patch:Record<string,unknown>={})=>({...base,asset_path:id+'/file.jpg',queue_id:id,...patch});
 const refs=[row('a'),row('b',{state:'uncertain'}),row('c',{updated_at:fresh}),row('d',{published_at:fresh}),row('e',{remote_id:null}),row('f',{render_until:'2026-12-15T00:00:00Z'}),row('g',{queue_id:'wrong'}),row('h'),row('h',{state:'ready'}),row('i',{render_until:undefined}),row('j',{published_at:'bad'}),row('k',{state:'cancelled'})];
 assert.deepEqual(confirmedStoryCleanup(['a','a','b','c','d','e','f','g','h','i','j','k','orphan'].map(id=>id+'/file.jpg'),refs,now),['a/file.jpg']);
});

test('superseded Story copies require a second positive selection and zero direct references',()=>{
 const refs=[{asset_path:'b/file.jpg',state:'ready'}];
 assert.deepEqual(supersededStoryCleanup(['a/file.jpg','a/file.jpg','b/file.jpg','c/file.jpg'],['a/file.jpg','b/file.jpg','new/file.jpg'],refs),['a/file.jpg']);
 assert.deepEqual(supersededStoryCleanup(['a/file.jpg'],[],[]),[]);
});
