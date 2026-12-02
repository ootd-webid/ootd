type DraftInput={caption:string;affiliate_url:string;platform:string;slot:string;state:string;archived_at?:string|null};
type Asset={path:string;type:'photo'|'video';url:string|null};
export function draftReadiness(draft:DraftInput,kind:string,paths:string[],media:Asset[],loaded:boolean,linkCurrent:boolean,connectionValid:boolean,now:number){
 const issues:string[]=[];
 if(draft.archived_at)issues.push('Draf diarsipkan.');
 else if(draft.state!=='draft')issues.push('Draf dilewati.');
 if(!Number.isFinite(Date.parse(draft.slot))||Date.parse(draft.slot)<=now)issues.push('Jadwal telah lewat.');
 if(!draft.caption.trim())issues.push('Caption belum diisi.');
 else if(draft.caption.trim().length>1800||/https?:\/\//i.test(draft.caption))issues.push('Caption maksimal 1.800 karakter tanpa URL tambahan.');
 if(!/^https:\/\//i.test(draft.affiliate_url))issues.push('Link afiliasi belum valid.');
 if(!loaded)issues.push('Produk dan media belum terverifikasi.');
 else if(!linkCurrent)issues.push('Link produk berubah; periksa kembali produk.');
 if(kind==='auto'||!['photo','multi','reels','stories','text'].includes(kind))issues.push('Jenis konten belum pasti.');
 const count=kind==='text'?paths.length===0:kind==='multi'?paths.length>=2&&paths.length<=10:paths.length===1;
 if(!count||new Set(paths).size!==paths.length)issues.push('Jumlah media tidak sesuai jenis konten.');
 if(loaded&&paths.some(path=>{const m=media.find(m=>m.path===path);return !m?.url||(kind==='reels'&&m.type!=='video')||(['photo','multi'].includes(kind)&&m.type!=='photo');}))issues.push('Media tidak tersedia atau jenisnya tidak sesuai.');
 if(!connectionValid)issues.push('Koneksi Meta perlu diperiksa.');
 return issues;
}
