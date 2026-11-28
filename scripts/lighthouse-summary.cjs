const fs=require('node:fs');
const path=process.argv[2];
if(!path)throw Error('Usage: node scripts/lighthouse-summary.cjs report.json');
const r=JSON.parse(fs.readFileSync(path,'utf8'));
if(r.runtimeError)throw Error(r.runtimeError.message);
const targets={performance:90,accessibility:95,seo:95,'best-practices':90};
const scores=Object.entries(targets).map(([key,target])=>{
 const raw=r.categories[key]?.score;
 if(typeof raw!=='number')throw Error('Missing score: '+key);
 const score=Math.round(raw*100);
 return {key,score,target,pass:score>=target};
});
const metrics=Object.fromEntries(['first-contentful-paint','largest-contentful-paint','total-blocking-time','cumulative-layout-shift','speed-index'].map(key=>[key,r.audits[key]?.displayValue??'n/a']));
const report={url:r.finalDisplayedUrl||r.finalUrl,scores,metrics,scope:'Local production build; no Supabase data or credentials'};
console.log('LIGHTHOUSE_SUMMARY '+JSON.stringify(report));
const md=['### Lighthouse mobile baseline','Local production build; empty catalogue, not a production acceptance test.','','| Category | Score | Target | Result |','|---|---:|---:|---|',...scores.map(s=>'| '+s.key+' | '+s.score+' | '+s.target+' | '+(s.pass?'PASS':'BELOW TARGET')+' |'),'','| Metric | Value |','|---|---|',...Object.entries(metrics).map(([k,v])=>'| '+k+' | '+v+' |')].join('\n')+'\n';
if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,md);
fs.writeFileSync('browser-evidence/lighthouse-summary.json',JSON.stringify(report,null,2));
