'use client';
import {useEffect,useState} from 'react';
import type {ReactNode} from 'react';
import {purchaseHref,visitHref} from '../lib/site-paths';
import {trafficSource,referrerHost,type TrafficSource} from '../lib/attribution';
const KEY='ootd-traffic-source';
function currentSource():TrafficSource|null{
  const explicit=trafficSource(new URL(location.href).searchParams.get('src'));
  const ref=trafficSource(referrerHost(document.referrer));
  let saved:TrafficSource|null=null;
  try{saved=trafficSource(sessionStorage.getItem(KEY));}catch{}
  const source=explicit||ref||saved;
  if(source)try{sessionStorage.setItem(KEY,source);}catch{}
  return source;
}
export function VisitTracker(){
  useEffect(()=>{const src=currentSource();const href=visitHref(src);if(!href)return;fetch(href,{method:'POST',keepalive:true}).catch(()=>{});},[]);
  return null;
}
export function AffiliateLink({slug,className,children}:{slug:string;className?:string;children:ReactNode}){
  const [source,setSource]=useState<TrafficSource|null>(null);
  useEffect(()=>setSource(currentSource()),[]);
  const href=purchaseHref(slug,source);
  if(!href)return <button className={className} disabled title="Pembelian belum tersedia pada pratinjau">{children}</button>;
  return <a className={className} href={href} target="_blank" rel="sponsored noopener">{children}</a>;
}
