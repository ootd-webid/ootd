'use client';
import { Children, useState, useTransition, type ReactNode } from 'react';
import { moveCategory } from './actions';
import {moveItem} from '../../../lib/admin-ui';
export function CategoryOrder({ids,children}:{ids:string[];children:ReactNode}) {
  const [drag,setDrag]=useState('');
  const [message,setMessage]=useState('');
  const [busy,start]=useTransition();
  function move(from:number,to:number){
    if(busy)return;
    const next=moveItem(ids,from,to);if(next===ids)return;
    start(async()=>setMessage(await moveCategory(ids,next)));
  }
  return <><div className="category-order" aria-busy={busy}>{Children.map(children,(child,index)=><div className="category-order-row" draggable={!busy}
    onDragStart={()=>setDrag(ids[index])} onDragEnd={()=>setDrag('')} onDragOver={e=>e.preventDefault()}
    onDrop={()=>{if(drag)move(ids.indexOf(drag),index);setDrag('');}}>
    <span className="category-index" aria-hidden="true">{index+1}</span><div>{child}</div><div className="category-move"><button type="button" className="btn alt" aria-label={'Naikkan kategori urutan '+(index+1)} disabled={busy||index===0} onClick={()=>move(index,index-1)}>↑</button><button type="button" className="btn alt" aria-label={'Turunkan kategori urutan '+(index+1)} disabled={busy||index===ids.length-1} onClick={()=>move(index,index+1)}>↓</button></div></div>)}</div>{message&&<p role="status">{message}</p>}</>;
}
