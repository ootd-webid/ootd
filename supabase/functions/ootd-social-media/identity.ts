export function trustedWorkflow(p:Record<string,unknown>){
 const workflow='ootd-webid/ootd/.github/workflows/social-media.yml@refs/heads/main';
 return p.repository_id==='1474764182'&&p.repository==='ootd-webid/ootd'&&p.ref==='refs/heads/main'&&p.workflow_ref===workflow&&
  (p.job_workflow_ref===undefined||p.job_workflow_ref===workflow)&&['schedule','workflow_dispatch','push'].includes(String(p.event_name));
}
