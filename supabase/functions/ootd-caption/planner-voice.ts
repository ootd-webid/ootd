// Shared client/server voice allowlist (Gemini prebuilt voices).
// https://ai.google.dev/gemini-api/docs/speech-generation#prebuilt-voices
export const plannerVoices={Zephyr:'Cerah',Puck:'Ceria',Charon:'Informatif',Kore:'Tegas',Fenrir:'Antusias',Leda:'Muda',Orus:'Tegas',Aoede:'Santai',Callirrhoe:'Rileks',Autonoe:'Cerah',Enceladus:'Berembus lembut',Iapetus:'Jernih',Umbriel:'Rileks',Algieba:'Halus',Despina:'Halus',Erinome:'Jernih',Algenib:'Serak',Rasalgethi:'Informatif',Laomedeia:'Ceria',Achernar:'Lembut',Alnilam:'Tegas',Schedar:'Stabil',Gacrux:'Dewasa',Pulcherrima:'Lugas',Achird:'Ramah',Zubenelgenubi:'Kasual',Vindemiatrix:'Lembut',Sadachbia:'Hidup',Sadaltager:'Berwawasan',Sulafat:'Hangat'} as const;
export type PlannerVoice=keyof typeof plannerVoices;
export function isPlannerVoice(v:unknown):v is PlannerVoice{return typeof v==='string'&&Object.prototype.hasOwnProperty.call(plannerVoices,v);}
export const plannerSpeechModel='gemini-3.8-flash-lite-tts';
export function plannerSpeechPayload(narration:string,style:string,voice:PlannerVoice){
 return {model:plannerSpeechModel,input:[{type:'user_input',content:[{type:'text',text:narration,annotations:[{type:'speech_metadata',style}]}]}],response_format:{type:'audio'},generation_config:{speech_config:[{voice}]}};
}
export function validSpeechText(value:unknown,duration:number):value is string{
 if(typeof value!=='string'||value.length>800||/[<>\[\]{}]|https?:\/\/|www\.|#/.test(value))return false;
 const words=value.trim().split(/\s+/).filter(Boolean).length;
 return words>=20&&words<=(duration===15?40:duration===20?51:65);
}
export function readPlannerWav(body:unknown):string|null{
 const obj=body as {steps?:{type?:string;content?:{type?:string;data?:string}[]}[]};
 if(!Array.isArray(obj?.steps))return null;
 const blocks=obj.steps.filter(s=>s.type==='model_output'&&Array.isArray(s.content)).flatMap(s=>s.content!).filter(c=>c.type==='audio');
 const data=blocks.at(-1)?.data;
 if(typeof data!=='string'||data.length<60||data.length>4_000_000)return null;
 try{const head=atob(data.slice(0,16));return head.slice(0,4)==='RIFF'&&head.slice(8,12)==='WAVE'?data:null;}catch{return null;}
}
