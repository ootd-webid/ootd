import {repetitionCandidates,rotationEvidence,type RotationRow} from '../lib/publication-rotation';
const labels={facebook:'Facebook',instagram:'Instagram'};
export function PublicationRotation({rows,asOf}:{rows:RotationRow[];asOf:number}){
 const candidates=repetitionCandidates(rows,asOf),evidence=rotationEvidence(rows,asOf);
 return <section className="panel" aria-label="Pemerataan promosi"><div className="section-head"><h2>Pemerataan promosi</h2></div>
 <p className="muted">Tinjauan berdasarkan snapshot antrean Meta: maksimal 80 riwayat dan 80 draf mendatang. Bukan seluruh riwayat akun.</p>
 <div className="intelligence-lines">{(['facebook','instagram'] as const).map(channel=>{
 const list=evidence.filter(r=>r.channel===channel);
 return <div key={channel}><strong>{labels[channel]}</strong><small>{list.reduce((n,r)=>n+r.confirmed,0)} terbit terkonfirmasi (14 hari) · {list.reduce((n,r)=>n+r.planned,0)} draf (7 hari ke depan) · {list.length} produk tercatat</small></div>;})}</div>
 {candidates.length?<div className="intelligence-lines">{candidates.map(r=><div key={r.channel+r.id}><strong>{labels[r.channel]} · {r.name}</strong><small>{r.confirmed} terbit · {r.planned} direncanakan</small><small>Tinjau variasi produk atau media sebelum memilih slot baru. Tidak berarti audiens sudah jenuh.</small></div>)}</div>:<p className="muted">Tidak ada pengulangan yang memenuhi ambang tinjauan pada snapshot ini, atau data belum cukup.</p>}
 <small className="muted">Tidak menghitung Story, publikasi belum pasti, atau narasi editorial. Pencerminan Facebook dan Instagram tidak dianggap duplikasi. Draf dan jadwal tidak diubah.</small>
 </section>;
}
