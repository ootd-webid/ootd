// Shared fixed public projection: never include affiliate URLs or unpublished/private fields.
export const productFields='id,slug,name,price,category_id,audience,marketplace,additional_marketplaces,note,sizes,colors,status,price_checked_at,created_at,video_path,video_paths,product_images(id,alt,position)';
export const categoryParams={select:'id,name,slug',is_visible:'eq.true',order:'position.asc,id.asc'};
export const settingParams={select:'key,value',key:'in.(hero_title,hero_description,affiliate_disclosure,quick_filters)'};
export const publicCatalogFreshnessMs=30_000;
export const firstCatalogSize=12;
export function productParams(offset=0,limit=firstCatalogSize,slug?:string):Record<string,string>{
 return {select:productFields,status:'in.(active,soldout)',order:'created_at.desc,id.asc',offset:String(offset),limit:String(limit),...(slug?{slug:'eq.'+slug}:{})};
}
