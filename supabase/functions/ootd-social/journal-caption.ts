export function journalCaption(slug:string,excerpt:string){
 if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))throw Error('invalid_slug');
 const summary=excerpt.replace(/https?:\/\/\S+/gi,'').replace(/\s+/g,' ').trim();
 const ending='\n\nSelengkapnya di https://ootd.web.id/journal/'+slug;
 const limit=500-ending.length;
 if(!summary||limit<40)throw Error('invalid_summary');
 const chars=Array.from(summary);
 return (chars.length>limit?chars.slice(0,limit-1).join('').replace(/\s+\S*$/,'')+'…':summary)+ending;
}
