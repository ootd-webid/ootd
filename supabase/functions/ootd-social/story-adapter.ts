import {PublishProblem,type MetaTransport} from './meta-publisher.ts';
const id=(v:unknown):v is string=>typeof v==='string'&&/^[0-9]{1,100}$/.test(v);
export type StoryCheckpoint={container?:string;save:(container:string)=>Promise<void>};
export async function prepareInstagramStory(t:MetaTransport,ig:string,imageUrl:string,kind:'photo'|'video'='photo',checkpoint?:StoryCheckpoint){
 if(!id(ig)||!/^https:\/\//.test(imageUrl))throw new PublishProblem('story_input_invalid');
 const container=checkpoint?.container??(await t.post(ig+'/media',{media_type:'STORIES',[kind==='video'?'video_url':'image_url']:imageUrl})).id;
 if(!id(container))throw new PublishProblem('story_container_invalid');
 if(checkpoint&&!checkpoint.container)await checkpoint.save(container);
 const attempts=kind==='video'?8:4;
 for(let i=0;i<attempts;i++){
  const r=await t.get(container,{fields:'status_code'});
  if(r.status_code==='FINISHED')return async()=>{const sent=(await t.post(ig+'/media_publish',{creation_id:container})).id;if(!id(sent))throw new PublishProblem('story_send_unconfirmed');return sent;};
  if(r.status_code!=='IN_PROGRESS')throw new PublishProblem('story_container_rejected');
  if(i+1<attempts)await t.wait(5000);
 }
 throw new PublishProblem('story_container_processing',true);
}
