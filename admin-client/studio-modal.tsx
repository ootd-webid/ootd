import {useEffect,useId,useRef,type ReactNode} from 'react';
import {Icon} from './studio-icons';
export function StudioModal({title,subtitle,image,close,children,sheet=false,compact=false}:{title:string;subtitle?:string;image?:string;close:()=>void;children:ReactNode;sheet?:boolean;compact?:boolean}){
 const titleId=useId();
 const subtitleId=useId();
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const el=ref.current;if(!el)return;const previous=document.activeElement as HTMLElement|null;el.showModal();return()=>{if(el.open)el.close();previous?.focus();};},[]);
 return <dialog ref={ref} className={sheet?"studio-modal studio-sheet":compact?"studio-modal studio-help-modal":"studio-modal"} aria-labelledby={titleId} aria-describedby={subtitle?subtitleId:undefined} onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===e.currentTarget)close();}}><div className="studio-modal-inner"><header>{image&&<img className="modal-thumb" src={image} alt=""/>}<div><h2 id={titleId}>{title}</h2>{subtitle&&<p id={subtitleId}>{subtitle}</p>}</div><button type="button" className="studio-icon" aria-label="Tutup" onClick={close}><Icon name="close"/></button></header>{children}</div></dialog>;
}
