import {useEffect,useRef,type ReactNode} from 'react';
import {Icon} from './studio-icons';
export function StudioModal({title,subtitle,image,close,children}:{title:string;subtitle?:string;image?:string;close:()=>void;children:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const el=ref.current;if(!el)return;const previous=document.activeElement as HTMLElement|null;el.showModal();return()=>{if(el.open)el.close();previous?.focus();};},[]);
 return <dialog ref={ref} className="studio-modal" aria-labelledby="studio-modal-title" onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===e.currentTarget)close();}}><div className="studio-modal-inner"><header>{image&&<img className="modal-thumb" src={image} alt=""/>}<div><h2 id="studio-modal-title">{title}</h2>{subtitle&&<p>{subtitle}</p>}</div><button type="button" className="studio-icon" aria-label="Tutup" onClick={close}><Icon name="close"/></button></header>{children}</div></dialog>;
}
