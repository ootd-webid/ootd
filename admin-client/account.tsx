import {useEffect,useRef,useState} from 'react';
import {requireAdmin,owner} from './auth';
import {Icon} from './studio-icons';
import {StudioModal} from './studio-modal';
import {activityLabels} from './activity';
import {Team} from './team';
import {OwnerVerification} from './owner-verification';

type Identity={id:string;email:string;name:string;isOwner:boolean};
type Entry={product_ref:string;action:string;actor_email:string|null;created_at:string;product_name:string|null};
export function AccountMenu({logout,security}:{logout:()=>void;security:()=>void}){
 const [identity,setIdentity]=useState<Identity|null>(null),[open,setOpen]=useState(false),[dialog,setDialog]=useState<'profile'|'history'|'team'|null>(null);
 const ref=useRef<HTMLDivElement>(null);
 useEffect(()=>{let alive=true;void (async()=>{const client=await requireAdmin();const r=await client.auth.getUser();if(r.error||!r.data.user)return;const u=r.data.user,email=u.email??'';if(alive)setIdentity({id:u.id,email,name:typeof u.user_metadata?.display_name==='string'?u.user_metadata.display_name:email.toLowerCase()===owner?'OOTD Official':email.split('@')[0],isOwner:email.toLowerCase()===owner});})().catch(()=>{});return()=>{alive=false;};},[]);
 useEffect(()=>{if(!open)return;const close=(e:PointerEvent)=>{if(e.target instanceof Node&&!ref.current?.contains(e.target))setOpen(false);};const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(false);};document.addEventListener('pointerdown',close);document.addEventListener('keydown',escape);return()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',escape);};},[open]);
 return <div className="account-menu" ref={ref}><button className="studio-icon account-trigger" type="button" aria-label="Akun saya" aria-expanded={open} onClick={()=>setOpen(v=>!v)}><Icon name="user"/></button>{open&&<div className="account-popover"><div className="account-identity"><strong>{identity?.name||'Akun Studio'}</strong><small>{identity?.email}</small><small>{identity?.isOwner?'Owner':'Kontributor'}</small></div><button type="button" onClick={()=>{setOpen(false);setDialog('profile');}}><Icon name="user"/>Profil saya</button><button type="button" onClick={()=>{setOpen(false);security();}}><Icon name="settings"/>Keamanan akun</button><button type="button" onClick={()=>{setOpen(false);setDialog('history');}}><Icon name="chart"/>Riwayat aktivitas</button>{identity?.isOwner&&<button type="button" onClick={()=>{setOpen(false);setDialog('team');}}><Icon name="user"/>Kelola akun</button>}<button type="button" onClick={()=>{setOpen(false);logout();}}>Keluar</button></div>}{dialog&&<StudioModal title={dialog==='profile'?'Profil saya':dialog==='team'?'Kelola akun':'Riwayat aktivitas'} close={()=>setDialog(null)}>{dialog==='profile'?<div className="account-profile"><strong>{identity?.name||'Akun Studio'}</strong><p>{identity?.email}</p><p>{identity?.isOwner?'Owner':'Kontributor'}</p><button type="button" className="btn alt" onClick={()=>{setDialog(null);security();}}>Keamanan akun</button></div>:dialog==='team'?<OwnerVerification><Team/></OwnerVerification>:identity?<ActivityHistory identity={identity}/>:<p>Identitas akun belum tersedia.</p>}</StudioModal>}</div>;
}
export function ActivityHistory({identity}:{identity:Pick<Identity,'id'|'isOwner'>}){
 const [rows,setRows]=useState<Entry[]>([]),[status,setStatus]=useState('Memuat riwayat…');
 useEffect(()=>{let alive=true;void (async()=>{const client=await requireAdmin();let q=client.from('catalog_activity').select('product_ref,action,actor_email,created_at,product_name').order('created_at',{ascending:false}).limit(100);if(!identity.isOwner)q=q.eq('actor_id',identity.id);const r=await q;if(r.error)throw r.error;const data=r.data as Entry[];if(alive){setRows(data);setStatus(data.length?'':'Belum ada aktivitas.');}})().catch(()=>{if(alive)setStatus('Riwayat gagal dimuat.');});return()=>{alive=false;};},[identity.id,identity.isOwner]);
 return <div className="account-history">{status&&<p role="status">{status}</p>}{rows.map((r,i)=><div className="account-event" key={r.product_ref+'-'+r.created_at+'-'+i}><strong>{activityLabels[r.action]??r.action}</strong><span>{r.product_name??'Produk'} · {r.actor_email??'Akun tidak tercatat'}</span><small>{new Date(r.created_at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})} WIB</small></div>)}</div>;
}
