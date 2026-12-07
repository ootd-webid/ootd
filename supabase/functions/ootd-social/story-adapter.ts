import {PublishProblem,type MetaTransport} from './meta-publisher.ts';
const id=(v:unknown):v is string=>typeof v==='string'&&/^[0-9]{1,100}$/.test(v);
export async function prepareInstagramStory(t:MetaTransport,ig:string,imageUrl:string){
 if(!id(ig)||!/^https:\/\//.test(imageUrl))throw new PublishProblem('story_input_invalid');
 const container=(await t.post(ig+'/media',{media_type:'STORIES',image_url:imageUrl})).id;
 if(!id(container))throw new PublishProblem('story_container_invalid');
 for(let i=0;i<4;i++){
  const r=await t.get(container,{fields:'status_code'});
  if(r.status_code==='FINISHED')return async()=>{const sent=(await t.post(ig+'/media_publish',{creation_id:container})).id;if(!id(sent))throw new PublishProblem('story_send_unconfirmed');return sent;};
  if(r.status_code!=='IN_PROGRESS')throw new PublishProblem('story_container_rejected');
  if(i<3)await t.wait(5000);
 }
 throw new PublishProblem('story_container_processing',true);
}
