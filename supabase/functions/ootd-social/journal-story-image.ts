import face from 'npm:three@0.170.0/examples/fonts/helvetiker_regular.typeface.json' with {type:'json'};
import jpeg from 'npm:jpeg-js@0.4.4';
import {Buffer} from 'node:buffer';
import {renderStory} from './journal-story.ts';

export function storyImage(title:string,excerpt:string){
 const {data,width,height}=renderStory(face,title,excerpt);
 const image=jpeg.encode({width,height,data:Buffer.from(data.buffer as ArrayBuffer)},91).data;
 if(image.length>2*1024*1024)throw Error('story_too_large');
 return new Uint8Array(image);
}
