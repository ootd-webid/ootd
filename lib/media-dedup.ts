// Hash selected source bytes only, without a network request or persistent history.
export async function mediaFingerprint(file:Blob,maxBytes:number){
 if(file.size<=0||file.size>maxBytes)throw Error('Ukuran file tidak sesuai batas.');
 const bytes=await file.arrayBuffer();
 const hash=await crypto.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
}
