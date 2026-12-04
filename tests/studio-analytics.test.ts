import test from 'node:test';
import assert from 'node:assert/strict';
import {todayJakarta,shiftDay,rangeProblem,changeLabel,clickRatio,csvCell,analyticsCsv,type AnalyticsReport} from '../lib/studio-analytics';
test('WIB boundary and inclusive date ranges',()=>{
 assert.equal(todayJakarta(new Date('2026-12-04T16:59:59Z')),'2026-12-04');
 assert.equal(todayJakarta(new Date('2026-12-04T17:00:00Z')),'2026-12-05');
 assert.equal(shiftDay('2024-03-01',-1),'2024-02-29');
 assert.equal(rangeProblem('2026-09-07','2026-12-05','2026-12-05'),'');
 for(const [start,end] of [['2026-09-06','2026-12-05'],['2026-12-06','2026-12-06'],['2026-12-05','2026-12-04'],['2026-02-30','2026-03-01'],['2025-01-01','2025-01-02']])assert.notEqual(rangeProblem(start,end,'2026-12-05'),'');
});
test('Ratios distinguish missing denominator, repeated clicks and no comparison',()=>{
 assert.equal(clickRatio(3,0),null);assert.equal(clickRatio(3,2),150);assert.equal(clickRatio(0,4),0);
 assert.equal(changeLabel(10,0),'Baru tercatat');assert.equal(changeLabel(0,0),'Tidak berubah');assert.equal(changeLabel(10,2,false),'Belum ada pembanding');assert.equal(changeLabel(10,5),'+100%');assert.equal(changeLabel(5,10),'−50%');
});
test('CSV escapes product content, formulas and embeds the actual range and data source',()=>{
 assert.equal(csvCell('a,"b"'),'"a,""b"""');assert.equal(csvCell(' =HYPERLINK("x")'),'"\' =HYPERLINK(""x"")"');
 const counts={views:4,catalog_views:1,product_views:3,clicks:0};
 const r={as_of:'2026-12-05T00:00:00Z',timezone:'Asia/Jakarta',start_on:'2026-12-05',end_on:'2026-12-05',source:null,totals:counts,previous:counts,daily:[{day:'2026-12-05',...counts}],sources:[],products:[{name:'=1+1',category:'Pakaian',marketplace:'shopee',views:3,clicks:0}]} as unknown as AnalyticsReport;
 const csv=analyticsCsv(r);assert.ok(csv.startsWith('\uFEFF'));assert.match(csv,/bukan laporan Google Analytics/);assert.match(csv,/'=1\+1/);assert.match(csv,/"2026-12-05","4","1","3","0"/);assert.match(csv,/"0\.00"/);
});
