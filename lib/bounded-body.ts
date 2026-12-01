// Read untrusted media without allocating an unbounded response body.
export async function readBoundedBody(response:Response,limit:number):Promise<Uint8Array<ArrayBuffer>|null>{
 const declared=response.headers.get('content-length');
 if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>limit)){await response.body?.cancel().catch(()=>{});return null;}
 if(!response.body)return null;
 const reader=response.body.getReader(),chunks:Uint8Array[]=[];let size=0,complete=false;
 try{
  for(;;){const {done,value}=await reader.read();if(done){complete=true;break;}size+=value.byteLength;if(size>limit)return null;chunks.push(value);}
  if(!size)return null;
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}return bytes;
 }finally{if(!complete)await reader.cancel().catch(()=>{});reader.releaseLock();}
}
