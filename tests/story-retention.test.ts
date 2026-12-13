import test from 'node:test';
import assert from 'node:assert/strict';
import {safeStoryCleanup} from '../supabase/functions/ootd-social-media/story-retention';
test('story cleanup protects nonterminal and incomplete receipt references',()=>{
 const jobs=[{asset_path:'a',state:'uncertain'},{asset_path:'b',state:'failed'},{asset_path:'c',state:'published',remote_id:'12',published_at:'2026-12-01T00:00:00Z'},{asset_path:'d',state:'published'},{asset_path:'e',state:'cancelled'},{asset_path:'f',state:'ready'},{asset_path:'g',state:'unknown'},{asset_path:'h',state:'published',remote_id:'13',published_at:'2026-12-01T00:00:00Z'},{asset_path:'h',state:'sending'}];
 assert.deepEqual(safeStoryCleanup(['a','b','c','c','d','e','f','g','h','orphan'],jobs),['c','e','orphan']);
});
