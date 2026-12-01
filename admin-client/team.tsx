import {useEffect,useState} from 'react';
import {requireAdmin} from './auth';
type Member={id:string;email:string;name:string;owner:boolean;active:boolean;confirmed:boolean};
async function teamRequest(body:Record<string,unknown>){
 const client=await requireAdmin();const session=await client.auth.getSession();if(!session.data.session)throw Error('Sesi berakhir.');
 const r=await fetch(process.env.NEXT_PUBLIC_SUPABASE_URL+'/functions/v1/ootd-team',{method:'POST',headers:{apikey:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'',Authorization:'Bearer '+session.data.session.access_token,'Content-Type':'application/json'},body:JSON.stringify(body)});
 const data=await r.json();if(!r.ok)throw Error(data.error||'Pengelolaan tim gagal.');return data;
}
export function Team(){
 const [members,setMembers]=useState<Member[]>([]),[busy,setBusy]=useState(true),[message,setMessage]=useState(''),[invite,setInvite]=useState(false),[activation,setActivation]=useState(''),[confirm,setConfirm]=useState<Member|null>(null);
 async function load(){const data=await teamRequest({action:'list'});setMembers(data.members);}
 useEffect(()=>{void load().catch(e=>setMessage(e.message)).finally(()=>setBusy(false));},[]);
 async function run(fn:()=>Promise<void>){if(busy)return;setBusy(true);setMessage('');try{await fn();await load();}catch(e){setMessage(e instanceof Error?e.message:'Permintaan gagal.');}finally{setBusy(false);}}
 return <section className="account-team"><div className="section-head"><strong>Anggota tim</strong><button type="button" className="btn" disabled={busy} onClick={()=>{setInvite(v=>!v);setActivation('');}}>＋ Admin</button></div>
 {invite&&<form className="product-form" onSubmit={e=>{e.preventDefault();const form=new FormData(e.currentTarget);void run(async()=>{const data=await teamRequest({action:'invite',name:String(form.get('name')),email:String(form.get('email'))});setActivation(data.activation);setInvite(false);});}}><label>Nama<input name="name" required maxLength={100}/></label><label>Email<input type="email" name="email" required maxLength={254}/></label><button className="btn" disabled={busy}>Buat undangan</button></form>}
 {activation&&<div className="account-invite"><strong>Undangan siap</strong><p>Kirim tautan sekali pakai secara privat kepada admin yang dituju. Jangan bagikan ke grup.</p><input readOnly aria-label="Tautan aktivasi" value={activation}/><button className="btn" onClick={()=>void navigator.clipboard.writeText(activation).then(()=>setMessage('Undangan disalin.')).catch(()=>setMessage('Salin tautan secara manual.'))}>Salin undangan</button><button className="btn alt" onClick={()=>setActivation('')}>Selesai</button></div>}
 {busy&&<p role="status">Memproses…</p>}{message&&<p role="status">{message}</p>}
 {members.map(m=><div className="team-member" key={m.id}><div><strong>{m.name||m.email}</strong><small>{m.email}</small><small>{m.owner?'Owner':!m.active?'Nonaktif':m.confirmed?'Aktif':'Menunggu aktivasi'}</small></div>{!m.owner&&<button type="button" className="btn alt" disabled={busy} onClick={()=>setConfirm(m)}>{m.active?'Nonaktifkan':'Aktifkan'}</button>}</div>)}
 {confirm&&<div className="account-invite"><p>{confirm.active?'Nonaktifkan':'Aktifkan'} {confirm.name||confirm.email}? Riwayat kontribusi tetap tersimpan.</p><button className="btn alt" onClick={()=>setConfirm(null)}>Batal</button><button className="btn" disabled={busy} onClick={()=>{const member=confirm;setConfirm(null);void run(async()=>{await teamRequest({action:member.active?'disable':'enable',id:member.id});setMessage('Status akun diperbarui.');});}}>Konfirmasi</button></div>}</section>;
}
