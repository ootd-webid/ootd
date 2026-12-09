import test from 'node:test';
import assert from 'node:assert/strict';
import {targetProblem,mixFor,mixShare,isFunnelReport,funnelChannels} from '../lib/studio-funnel';
test('target settings require a feasible total and a nonzero MOFU option',()=>{
 assert.equal(targetProblem('facebook',{tofu:25,mofu:40,bofu:35}),'');
 assert.notEqual(targetProblem('facebook',{tofu:50,mofu:0,bofu:50}),'');
 assert.notEqual(targetProblem('journal',{tofu:50,mofu:40,bofu:10}),'');
 assert.notEqual(targetProblem('threads',{tofu:NaN,mofu:40,bofu:60}),'');
 assert.notEqual(targetProblem('instagram',{tofu:50.5,mofu:29.5,bofu:20}),'');
 assert.notEqual(targetProblem('threads',{tofu:40,mofu:30,bofu:20}),'');
});
test('empty plan distributions are not presented as percentages',()=>{
 const m=mixFor([], 'facebook');assert.equal(mixShare(m,'tofu'),null);
 const mix=mixFor([{channel:'facebook',stage:'mofu',planned:2},{channel:'facebook',stage:'tofu',planned:3},{channel:'threads',stage:'bofu',planned:9}], 'facebook');
 assert.equal(mixShare(mix,'tofu'),60);
});
test('reports reject wrong periods and impossible receipt counts',()=>{
 const report={as_of:'2026-12-10T00:00:00Z',start_on:'2026-12-01',end_on:'2026-12-10',targets:funnelChannels.map(channel=>({channel,tofu:60,mofu:40,bofu:0,revision:1,updated_at:'2026-12-10T00:00:00Z'})),stages:[],upcoming:[],refresh:[]};
 assert.ok(isFunnelReport(report,report.start_on,report.end_on));
 assert.equal(isFunnelReport(report,'2026-12-02',report.end_on),false);
 assert.equal(isFunnelReport({...report,stages:[{channel:'facebook',stage:'tofu',planned:1,confirmed_slots:2,future_slots:0}]},report.start_on,report.end_on),false);
});
