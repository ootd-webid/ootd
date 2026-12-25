import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';

export const monthlyBudget=1500;
const repository='ootd-webid/ootd';
type Job={id:number;status:string;conclusion:string|null;started_at:string|null;completed_at:string|null;runner_name:string|null;labels:string[]};
type Run={id:number;name:string;event:string;status:string};
type RunPage={total_count:number;workflow_runs:Run[]};
type JobPage={total_count:number;jobs:Job[]};
export function summarizeJobs(jobs:Job[]){
 let minutes=0,count=0,skipped=0,incomplete=0,otherRunner=0;
 const seen=new Set<number>();
 for(const job of jobs){
  if(seen.has(job.id))continue;
  seen.add(job.id);
  if(job.conclusion==='skipped'){skipped++;continue;}
  if(job.status!=='completed'){incomplete++;continue;}
  if(!job.runner_name){
   // Unassigned/cancelled before runner acquisition has no measured runner time.
   if(job.conclusion==='cancelled'){skipped++;continue;}
   incomplete++;continue;
  }
  // This is an estimate for standard GitHub-hosted Linux only, not a billing API.
  if(!job.runner_name.startsWith('GitHub Actions ')||!job.labels.some(x=>/^ubuntu-(?:latest|\d+\.\d+)$/.test(x))){otherRunner++;continue;}
  const start=job.started_at?Date.parse(job.started_at):NaN,end=job.completed_at?Date.parse(job.completed_at):NaN;
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<start){incomplete++;continue;}
  count++;minutes+=Math.max(1,Math.ceil((end-start)/60000));
 }
 return {minutes,count,skipped,incomplete,otherRunner};
}
export function auditDays(month:string,now=new Date()){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error('Use YYYY-MM (UTC).');
 const start=new Date(month+'-01T00:00:00Z');
 if(!Number.isFinite(start.getTime())||start>now)throw Error('Month is invalid or in the future.');
 const days:string[]=[];
 for(let d=new Date(start);d.toISOString().startsWith(month)&&d<=now;d.setUTCDate(d.getUTCDate()+1))days.push(d.toISOString().slice(0,10));
 return days;
}
function pages<T>(endpoint:string):T[]{
 const raw=execFileSync('gh',['api','--method','GET','--paginate','--slurp',endpoint],{encoding:'utf8',maxBuffer:32*1024*1024,stdio:['ignore','pipe','pipe']});
 return JSON.parse(raw) as T[];
}
function unique<T extends {id:number}>(rows:T[]){return [...new Map(rows.map(row=>[row.id,row])).values()];}
export function audit(month:string){
 const runs=new Map<number,Run>();
 let failedDays=0,failedRuns=0,truncated=0;
 for(const day of auditDays(month)){
  try{
   const result=pages<RunPage>('repos/'+repository+'/actions/runs?per_page=100&created='+day);
   const rows=unique(result.flatMap(p=>p.workflow_runs));
   if(rows.length!==(result[0]?.total_count??-1))truncated++;
   for(const run of rows)runs.set(run.id,run);
  }catch{failedDays++;console.error('Run list unavailable: '+day);}
 }
 const groups:Record<string,{runs:number;minutes:number;jobs:number;incomplete:number;otherRunner:number}>={};
 let skipped=0;
 for(const run of runs.values()){
  const key=run.name+' / '+run.event;
  const group=groups[key]??={runs:0,minutes:0,jobs:0,incomplete:0,otherRunner:0};
  group.runs++;
  try{
   // filter=all includes previous attempts, not just the latest rerun.
   const result=pages<JobPage>('repos/'+repository+'/actions/runs/'+run.id+'/jobs?filter=all&per_page=100');
   const rows=unique(result.flatMap(p=>p.jobs));
   if(rows.length!==(result[0]?.total_count??-1))truncated++;
   const s=summarizeJobs(rows);
   group.minutes+=s.minutes;group.jobs+=s.count;group.incomplete+=s.incomplete+(run.status!=='completed'&&s.incomplete===0?1:0);group.otherRunner+=s.otherRunner;skipped+=s.skipped;
  }catch{failedRuns++;console.error('Job list unavailable: '+run.id);}
 }
 const totals=Object.values(groups).reduce((s,g)=>({minutes:s.minutes+g.minutes,jobs:s.jobs+g.jobs,incomplete:s.incomplete+g.incomplete,otherRunner:s.otherRunner+g.otherRunner}),{minutes:0,jobs:0,incomplete:0,otherRunner:0});
 const complete=!(failedDays||failedRuns||truncated||totals.incomplete||totals.otherRunner);
 return {repository,month,scope:'Runs created within the UTC month; all visible attempts, including reruns. Excludes runs created before this month even if rerun this month.',kind:'Estimated standard Linux runner minutes, not actual billed minutes or account quota.',budget:monthlyBudget,complete,remainingEstimate:complete?Math.max(0,monthlyBudget-totals.minutes):null,overBudget:totals.minutes>monthlyBudget,warning:totals.minutes>=monthlyBudget*.8,runs:runs.size,skipped,failedDays,failedRuns,truncated,...totals,groups};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const result=audit(process.argv[2]??new Date().toISOString().slice(0,7));
  console.log(JSON.stringify(result,null,2));
  if(!result.complete)process.exitCode=2;
  else if(result.overBudget)process.exitCode=3;
 }catch(e){console.error(e instanceof Error?e.message:'Audit unavailable');process.exitCode=1;}
}
