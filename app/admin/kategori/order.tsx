'use client';
import { Children, useState, useTransition, type ReactNode } from 'react';
import { moveCategory } from './actions';
export function CategoryOrder({ids,children}:{ids:string[];children:ReactNode}) {
  const [drag,setDrag]=useState('');
  const [message,setMessage]=useState('');
  const [busy,start]=useTransition();
  return <><div aria-busy={busy}>{Children.map(children,(child,index)=><div draggable={!busy}
    onDragStart={()=>setDrag(ids[index])} onDragEnd={()=>setDrag('')} onDragOver={e=>e.preventDefault()}
    onDrop={()=>{
      if (!drag || drag===ids[index] || busy) return;
      const next=ids.filter(id=>id!==drag);
      next.splice(index,0,drag);
      start(async()=>setMessage(await moveCategory(ids,next)));
    }}>{child}</div>)}</div><p role="status">{message}</p></>;
}
