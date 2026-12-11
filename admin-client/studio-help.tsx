import {useState,type ReactNode} from 'react';
import {StudioModal} from './studio-modal';
import './studio-help.css';

export function StudioHelp({title,children}:{title:string;children:ReactNode}){
 const [open,setOpen]=useState(false);
 return <span className="studio-help">
  <button type="button" className="studio-help-trigger" aria-label={'Bantuan: '+title} aria-haspopup="dialog" onClick={event=>{event.stopPropagation();setOpen(true);}}><span aria-hidden="true">?</span></button>
  {open&&<StudioModal title={title} compact close={()=>setOpen(false)}><div className="studio-help-copy">{children}</div></StudioModal>}
 </span>;
}
