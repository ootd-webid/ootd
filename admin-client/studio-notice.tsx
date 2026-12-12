import {useEffect,useState} from 'react';
import {Icon} from './studio-icons';

type Tone='success'|'error';
export function StudioNotice({message,tone='success',title}:{message?:string;tone?:Tone;title?:string}){
 const text=message?.trim();
 return text?<Notice key={tone+text} message={text} tone={tone} title={title}/>:null;
}

function Notice({message,tone,title}:{message:string;tone:Tone;title?:string}){
 const [dismissed,setDismissed]=useState(false);
 const [hovered,setHovered]=useState(false);
 const [focused,setFocused]=useState(false);
 const failed=tone==='error';
 useEffect(()=>{
  if(failed||dismissed||hovered||focused)return;
  const timer=window.setTimeout(()=>setDismissed(true),6500);
  return()=>window.clearTimeout(timer);
 },[failed,dismissed,hovered,focused]);
 if(dismissed)return null;
 return <div className="studio-notification" data-tone={tone} onMouseEnter={()=>setHovered(true)} onMouseLeave={()=>setHovered(false)} onFocus={()=>setFocused(true)} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setFocused(false);}}>
  <span className="studio-notification-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{failed?<><path d="M12 7v6"/><path d="M12 17h.01"/><circle cx="12" cy="12" r="9"/></>:<path d="m5 12 4 4L19 6"/>}</svg></span>
  <div role={failed?'alert':'status'} aria-atomic="true"><strong>{title??(failed?'Perlu ditinjau':'Selesai')}</strong><span>{message.replace(/\b(?:OpenAI|GPT-6 Luna|Gemini|Groq|AI)\b/gi,'layanan otomatis')}</span></div>
  <button type="button" className="studio-notification-close" aria-label="Tutup notifikasi" onClick={()=>setDismissed(true)}><Icon name="close"/></button>
 </div>;
}
