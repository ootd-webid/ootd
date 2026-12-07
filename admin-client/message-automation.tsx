import {useEffect,useRef,useState} from 'react';
type Settings={provider:string;mode:'off'|'review'|'auto';revision:number;verified_at:string|null;last_inbound_at:string|null};
type Message={provider:string;mid:string;received_at:string;body:string|null;kind:string;state:string;reason:string|null};
type Snapshot={settings:Settings[];messages:Message[]};
const names:Record<string,string>={facebook:'Messenger',instagram:'Instagram DM'};
const labels:Record<string,string>={queued:'Menunggu',preparing:'Menyiapkan',sending:'Mengirim',review:'Tinjau di Inbox Meta',replied:'Dibalas',uncertain:'Periksa pengiriman — jangan ulang'};
export function MessageAutomation({request}:{request:<T>(action:string,body?:Record<string,unknown>)=>Promise<T>}){
 const [data,setData]=useState<Snapshot|null>(null),[setup,setSetup]=useState<{callback_url:string;verify_token:string}|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const lock=useRef(false);
 async function run(action='message_status',body:Record<string,unknown>={}){
  if(lock.current)return;lock.current=true;setBusy(true);setError('');
  try{if(action==='message_setup'){const d=await request<{callback_url:string;verify_token:string}>(action);if(typeof d?.callback_url!=='string'||typeof d?.verify_token!=='string'||!d.callback_url||!d.verify_token)throw Error('Konfigurasi Webhook belum tersedia.');setSetup(d);}else{const d=await request<Snapshot>(action,body);if(!Array.isArray(d?.settings)||!Array.isArray(d?.messages))throw Error('Pesan belum tersedia.');setData(d);}}
  catch(e){setError(e instanceof Error?e.message:'Pesan belum tersedia.');}finally{lock.current=false;setBusy(false);}
 }
 useEffect(()=>{void run();},[]);
 return <section className="panel"><div className="section-head"><h2>Balasan pesan</h2><button type="button" className="btn alt" disabled={busy} onClick={()=>void run()}>Muat ulang</button></div>
 <small>Mode tinjau tidak mengirim balasan. Otomatis hanya untuk sapaan, terima kasih, atau permintaan link produk yang cocok secara unik. Pesan lain diteruskan ke Inbox Meta; tanpa promosi proaktif.</small>
 {error&&<p role="alert">{error}</p>}
 {data?.settings.map(s=><div className="automation-event" key={s.provider}><strong>{names[s.provider]}</strong><label>Mode<select aria-label={'Mode pesan '+names[s.provider]} value={s.mode} disabled={busy} onChange={e=>void run('message_save',{provider:s.provider,mode:e.target.value,revision:s.revision})}><option value="off">Nonaktif</option><option value="review">Tinjau tanpa kirim</option><option value="auto" disabled={s.mode!=='auto'&&(s.mode!=='review'||!s.verified_at||!s.last_inbound_at)}>Balas otomatis</option></select></label><small>{s.verified_at?'Callback terverifikasi':'Callback belum terverifikasi'} · {s.last_inbound_at?'Pesan masuk terakhir '+new Date(s.last_inbound_at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB':'Belum menerima pesan'}</small></div>)}
 <details><summary>Konfigurasi Webhook (Owner)</summary><p>Masukkan callback dan verify token di Meta Developers. Subscribe field messages pada Page dan Instagram, lalu kirim pesan uji dari akun yang diizinkan. Jangan bagikan verify token.</p>{setup?<><label>Callback URL<input readOnly value={setup.callback_url} onFocus={e=>e.currentTarget.select()}/></label><label>Verify token<input type="password" readOnly value={setup.verify_token} onFocus={e=>e.currentTarget.select()}/></label><button type="button" className="btn alt" onClick={()=>setSetup(null)}>Sembunyikan konfigurasi</button></>:<button type="button" className="btn alt" disabled={busy} onClick={()=>void run('message_setup')}>Tampilkan konfigurasi</button>}</details>
 <details><summary>Pesan terbaru ({data?.messages.length??0})</summary>{data?.messages.map(m=><div key={m.provider+':'+m.mid} className="automation-event"><strong>{names[m.provider]} · {labels[m.state]??m.state}</strong><small>{m.body??'Konten tidak disimpan; periksa Inbox Meta.'}</small><small>{new Date(m.received_at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})} WIB</small></div>)}</details></section>;
}
