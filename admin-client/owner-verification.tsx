import {useEffect,useState,type ReactNode} from 'react';
import {requireAdmin} from './auth';
type Gate='loading'|'ready'|'denied'|'error';
// Login is the only MFA gate. The server decides whether this active session
// may perform Owner operations, taking the per-account preference into account.
export function OwnerVerification({children}:{children:ReactNode}){
 const [gate,setGate]=useState<Gate>('loading'),[revision,reload]=useState(0);
 useEffect(()=>{let active=true;setGate('loading');void (async()=>{
  const client=await requireAdmin(),access=await client.rpc('ootd_team_owner');
  if(access.error)throw Error('Akses Owner gagal diperiksa.');
  if(active)setGate(access.data===true?'ready':'denied');
 })().catch(()=>{if(active)setGate('error');});return()=>{active=false;};},[revision]);
 if(gate==='ready')return <>{children}</>;
 return <section className="panel owner-verification">
 {gate==='loading'?<p role="status">Memeriksa akses Owner…</p>:gate==='denied'?<><h2>Akses dibatasi</h2><p>Gunakan akun Owner dengan sesi yang sah dan pengaturan keamanan yang berlaku.</p><button className="btn alt" onClick={()=>reload(v=>v+1)}>Periksa kembali</button></>:<><p role="alert">Akses Owner belum dapat diperiksa.</p><button className="btn alt" onClick={()=>reload(v=>v+1)}>Coba lagi</button></>}
 </section>;
}
