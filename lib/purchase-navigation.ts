import {affiliateMarketplace,marketplaces,type Marketplace} from './affiliate-marketplace';
export type PurchaseFailure='unavailable'|'temporary'|'invalid'|'cancelled';
export class PurchaseError extends Error{
 constructor(readonly kind:PurchaseFailure){super(kind);this.name='PurchaseError';}
}
type Reply={status:number;url?:unknown};
export async function purchaseDestination(slug:string,marketplace:string|undefined,load:(path:string,signal?:AbortSignal)=>Promise<Reply>,signal?:AbortSignal){
 if(!/^[a-z0-9][a-z0-9-]{0,240}$/.test(slug)||(marketplace!==undefined&&!marketplaces.includes(marketplace as Marketplace)))throw new PurchaseError('invalid');
 const path='/go/'+encodeURIComponent(slug)+(marketplace?'?marketplace='+encodeURIComponent(marketplace):'');
 for(let attempt=0;attempt<2;attempt++){
  if(signal?.aborted)throw new PurchaseError('cancelled');
  let reply:Reply;
  try{reply=await load(path,signal);}catch{
   if(signal?.aborted)throw new PurchaseError('cancelled');
   if(attempt===0)continue;
   throw new PurchaseError('temporary');
  }
  if(signal?.aborted)throw new PurchaseError('cancelled');
  if([502,503,504].includes(reply.status)&&attempt===0)continue;
  if(reply.status===404)throw new PurchaseError('unavailable');
  if(reply.status!==200)throw new PurchaseError(reply.status===429||reply.status>=500?'temporary':'invalid');
  const market=typeof reply.url==='string'?affiliateMarketplace(reply.url):undefined;
  if(!market||(marketplace&&market!==marketplace))throw new PurchaseError('invalid');
  return reply.url as string;
 }
 throw new PurchaseError('temporary');
}
