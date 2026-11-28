import {z} from 'zod';
const schema=z.object({title:z.string().trim().min(1).max(150),description:z.string().trim().max(1500),status:z.enum(['draft','active','hidden']),ids:z.array(z.uuid()).min(2).max(50),cover:z.uuid().nullable(),custom:z.uuid().nullable(),points:z.record(z.string(),z.object({x:z.number().finite().min(0).max(100),y:z.number().finite().min(0).max(100)}))});
export type Point={x:number;y:number};
export function outfitPayload(input:unknown){
 const v=schema.parse(input);
 if(new Set(v.ids).size!==v.ids.length||(!v.cover===!v.custom))throw Error('Pilih produk unik dan satu sumber sampul.');
 return {set_title:v.title,set_description:v.description,set_status:v.status,image_id:v.cover,custom_cover:v.custom,items:v.ids.map(id=>({product_id:id,x:v.points[id]?.x??null,y:v.points[id]?.y??null}))};
}
export function hotspotPoint(x:number,y:number,width:number,height:number):Point{
 if(![x,y,width,height].every(Number.isFinite)||width<=0||height<=0)throw Error('Ukuran foto tidak valid.');
 return {x:Math.round(Math.max(0,Math.min(100,100*x/width))*100)/100,y:Math.round(Math.max(0,Math.min(100,100*y/height))*100)/100};
}
