// Only local database receipt writes/readbacks may be retried here.
// Never pass a public provider POST as the write callback.
export async function persistAcknowledgedReceipt(
 writeReceipt:()=>Promise<boolean>,readExactReceipt:()=>Promise<boolean>,
 pause:(ms:number)=>Promise<void>=ms=>new Promise(resolve=>setTimeout(resolve,ms))
):Promise<boolean>{
 for(let attempt=0;attempt<2;attempt++){
  try{if(await writeReceipt())return true;}catch{/* The DB response may have been lost after commit. */}
  try{if(await readExactReceipt())return true;}catch{/* No confirmation yet. */}
  if(attempt===0)await pause(500);
 }
 return false;
}

// Instagram's final publish call can return after the normal 12-second API
// timeout. Only the scheduled worker (120s dispatch budget) opts in.
// Story and other routes keep the existing shorter timeout.
export function metaRequestTimeout(method:string,path:string,allowLongPublish=false){
 return allowLongPublish&&method==='POST'&&/^[0-9]+\/media_publish$/.test(path)?25000:12000;
}
