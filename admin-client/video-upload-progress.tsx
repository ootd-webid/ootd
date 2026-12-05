import {Icon} from './studio-icons';
export type VideoUploadState={file:string;fileInfo?:string;stage:'prepare'|'master'|'web'|'save';percent:number|null;detail:string;status:'running'|'retrying'|'success'|'failed'};
const phases=[['prepare','Persiapan'],['master','File asli'],['web','Video etalase'],['save','Simpan produk']] as const;
export function VideoUploadProgress({value,retry,disabled=false}:{value:VideoUploadState|null;retry?:()=>void;disabled?:boolean}){
 if(!value)return null;
 const index=phases.findIndex(([id])=>id===value.stage);
 const heading=value.status==='success'?'Upload berhasil':value.status==='failed'?'Upload gagal':value.status==='retrying'?'Mencoba lagi':'Mengunggah video';
 return <div className={'video-upload-progress is-'+value.status}>
  <div className="video-upload-heading"><strong>{heading}</strong><small>{value.status==='success'?'100%':value.percent===null?'Memproses':value.percent+'%'}</small></div>
  <span className="video-upload-filename" title={value.file}>{value.file}{value.fileInfo&&<small> · {value.fileInfo}</small>}</span>
  <ol className="video-upload-steps" aria-label="Tahapan upload">{phases.map(([id,label],i)=><li key={id} data-state={value.status==='success'||i<index?'done':i===index?value.status==='failed'?'failed':'active':'pending'} aria-current={i===index?'step':undefined}><span aria-hidden="true">{value.status==='success'||i<index?'✓':i===index&&value.status==='failed'?'!':i+1}</span>{label}</li>)}</ol>
  <progress aria-label={'Progress '+phases[index][1]} max={100} value={value.percent===null?undefined:value.percent}/>
  {value.status==='failed'&&<small>Gagal pada tahap: {phases[index][1]}</small>}
  <p role={value.status==='failed'?'alert':'status'} aria-live="polite">{value.detail}</p>
  {value.status==='failed'&&retry&&<button type="button" className="btn alt" disabled={disabled} onClick={retry}><Icon name="refresh"/> Coba lagi</button>}
 </div>;
}
