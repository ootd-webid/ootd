import {test} from 'node:test';
import assert from 'node:assert/strict';
import {adminProductFilters,moveItem,metricsPeriod,dailySeries} from '../lib/admin-ui';
test('invalid filters do not reach database enums or UUID columns',()=>{
  assert.deepEqual(adminProductFilters({status:'bad',kategori:'bad',urut:'bad',halaman:'-2',q:['bad']}),{status:'',urut:'nama',kategori:'',q:'',halaman:'1',hasil:''});
  assert.equal(adminProductFilters({status:'sampah',urut:'harga-tinggi',halaman:'9999999'}).halaman,'100000');
});
test('category reorder works with keyboard buttons and drag',()=>{
  const ids=['a','b','c'];assert.deepEqual(moveItem(ids,0,2),['b','c','a']);assert.deepEqual(moveItem(ids,1,0),['b','a','c']);assert.equal(moveItem(ids,0,-1),ids);
});
test('dashboard fills missing UTC days without inventing clicks',()=>{
  assert.equal(metricsPeriod('90'),90);assert.equal(metricsPeriod('invalid'),30);
  assert.deepEqual(dailySeries([{event_date:'2026-11-27',total:4}],3,new Date('2026-11-28T01:00:00Z')),[{event_date:'2026-11-26',total:0},{event_date:'2026-11-27',total:4},{event_date:'2026-11-28',total:0}]);
});
