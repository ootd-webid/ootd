import test from 'node:test';
import assert from 'node:assert/strict';
import {actionText,isOpsReport,isTeamActivity,type OpsRow} from '../lib/studio-operations';
const row:OpsRow={id:'q',channel:'instagram',kind:'reels',slot:'2026-12-10T00:00:00Z',title:'Rok',stage:'mofu',angle:'detail_nyata',delivery:'scheduled',story:'ready',comment_status:'not_recorded',audio:'not_applicable'};
test('unknown outcomes never recommend resend',()=>{assert.match(actionText({...row,delivery:'uncertain'}),/Jangan kirim ulang/);assert.match(actionText({...row,story:'uncertain'}),/Jangan kirim ulang/);assert.match(actionText({...row,story:'missing_asset'}),/revisi/);});
test('operational report validates dates and counts',()=>{const r={day:'2026-12-10',as_of:'2026-12-10T00:00:00Z',rows:[row],attention:[],totals:{total:1,published:0,attention:0,cancelled:0}};assert.ok(isOpsReport(r,r.day));assert.equal(isOpsReport(r,'2026-12-11'),false);assert.equal(isOpsReport({...r,totals:{...r.totals,published:2}},r.day),false);});
test('team activity does not count events twice',()=>{const a={as_of:'2026-12-10T00:00:00Z',days:30,rows:[{actor_id:'x',events:4,created:1,updated:1,media:1,copies:1,last_activity:'2026-12-10T00:00:00Z'}]};assert.ok(isTeamActivity(a));assert.equal(isTeamActivity({...a,rows:[{...a.rows[0],copies:9}]}),false);});
