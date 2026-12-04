export const trafficSources=['direct','facebook','instagram','threads','pinterest','whatsapp','google','other'] as const;
export type TrafficSource=typeof trafficSources[number];
export type TrafficKind='view'|'click';
export function normalizeTrafficSource(src:string|null,referrer:string):TrafficSource{
 const aliases:Record<string,TrafficSource>={fb:'facebook',facebook:'facebook',ig:'instagram',instagram:'instagram',threads:'threads',pinterest:'pinterest',pin:'pinterest',wa:'whatsapp',whatsapp:'whatsapp',google:'google'};
 const tag=src?.trim().toLowerCase()??'';
 if(tag&&Object.hasOwn(aliases,tag))return aliases[tag];
 if(tag)return 'other';
 if(!referrer)return 'direct';
 try{const h=new URL(referrer).hostname.toLowerCase(),host=(d:string)=>h===d||h.endsWith('.'+d);
 if(host('facebook.com')||host('fb.com'))return 'facebook';
 if(host('instagram.com'))return 'instagram';
 if(host('threads.net')||host('threads.com'))return 'threads';
 if(host('pinterest.com')||host('pinterest.id')||host('pin.it'))return 'pinterest';
 if(host('whatsapp.com')||host('wa.me'))return 'whatsapp';
 if(/^([a-z0-9-]+\.)*google\.(com|co\.id|com\.sg|co\.uk|id)$/.test(h))return 'google';
 }catch{}
 return 'other';
}
export function trafficDisabled(dnt:unknown,gpc:unknown,optOut:unknown){return dnt==='1'||dnt==='yes'||gpc===true||optOut==='1';}
export function trafficAdvice(products:{name:string;views:number;clicks:number}[]){
 const eligible=products.filter(p=>p.views>=50&&p.clicks>=5&&p.clicks<=p.views).sort((a,b)=>b.clicks/b.views-a.clicks/a.views||b.views-a.views||a.name.localeCompare(b.name));
 return eligible[0]??null;
}
