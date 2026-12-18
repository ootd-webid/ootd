// Gemini unary speech returns RIFF PCM16 WAV. Parse chunk offsets rather than
// assuming a 44-byte header (metadata and padding chunks may be present).
export function readSpeechPcm(wav:Uint8Array){
 const view=new DataView(wav.buffer,wav.byteOffset,wav.byteLength);
 const word=(at:number)=>String.fromCharCode(...wav.subarray(at,at+4));
 if(wav.length<44||word(0)!=='RIFF'||word(8)!=='WAVE')throw Error('Audio WAV tidak valid.');
 let channels=0,sampleRate=0,bits=0,format=0,dataOffset=0,dataLength=0;
 for(let p=12;p+8<=wav.length;){
  const size=view.getUint32(p+4,true),start=p+8,end=start+size;
  if(end>wav.length)throw Error('Audio WAV terpotong.');
  if(word(p)==='fmt '&&size>=16){format=view.getUint16(start,true);channels=view.getUint16(start+2,true);sampleRate=view.getUint32(start+4,true);bits=view.getUint16(start+14,true);}
  if(word(p)==='data'&&!dataLength){dataOffset=start;dataLength=size;}
  p=end+(size%2);
 }
 if(format!==1||bits!==16||channels!==1||![8000,16000,22050,24000,32000,44100,48000].includes(sampleRate)||!dataLength||dataLength%2!==0||dataLength>3_000_000)throw Error('Format audio Gemini tidak didukung.');
 const samples=new Int16Array(dataLength/2);
 for(let i=0;i<samples.length;i++)samples[i]=view.getInt16(dataOffset+i*2,true);
 return {samples,sampleRate,duration:samples.length/sampleRate};
}
export async function speechWavToMp3(wav:Uint8Array,onProgress:(fraction:number)=>void=()=>{},cancelled:()=>boolean=()=>false){
 const {samples,sampleRate,duration}=readSpeechPcm(wav);
 const {Mp3Encoder}=await import('@breezystack/lamejs');
 if(cancelled())throw Error('Konversi audio dibatalkan.');
 const encoder=new Mp3Encoder(1,sampleRate,sampleRate<16000?32:64),chunks:Uint8Array[]=[];
 const block=1152;
 for(let offset=0;offset<samples.length;offset+=block){
  if(cancelled())throw Error('Konversi audio dibatalkan.');
  const part=encoder.encodeBuffer(samples.subarray(offset,offset+block));
  if(part.length)chunks.push(Uint8Array.from(part));
  if(offset%(block*8)===0){onProgress(Math.min(0.99,(offset+block)/samples.length));await new Promise<void>(resolve=>setTimeout(resolve,0));}
 }
 const tail=encoder.flush();if(tail.length)chunks.push(Uint8Array.from(tail));
 const total=chunks.reduce((n,b)=>n+b.length,0),mp3=new Uint8Array(total);
 let pos=0;for(const chunk of chunks){mp3.set(chunk,pos);pos+=chunk.length;}
 if(mp3.length<4||mp3[0]!==0xff||(mp3[1]&0xe0)!==0xe0)throw Error('Konversi MP3 belum berhasil.');
 onProgress(1);
 return {mp3,duration};
}
