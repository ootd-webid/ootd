import {writeFile} from 'node:fs/promises';import {sitemap} from '../cloudflare/seo';
async function main(){const r=await sitemap();if(!r.ok)throw Error('Public catalog unavailable for SEO snapshot');const xml=await r.text();await writeFile(process.argv[2]+'/seo-snapshot.json',JSON.stringify({generated_at:Date.now(),xml}));console.log('Public sitemap snapshot generated');}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
