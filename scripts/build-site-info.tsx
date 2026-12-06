import {mkdir,writeFile} from 'node:fs/promises';
import {renderToStaticMarkup} from 'react-dom/server';
import {AboutContent} from '../components/about';
import {ContactContent,PrivacyContent,TermsContent} from '../components/site-information';
import {parseStorefrontSettings} from '../lib/storefront-config';

async function run(){
 const root=process.argv[2];
 if(!root)throw Error('Missing build output directory');
 const directory=root+'/_site-info';
 await mkdir(directory,{recursive:true});
 const settings=parseStorefrontSettings([]);
 const pages={
  'tentang':<AboutContent description={settings.description} disclosure={settings.disclosure}/>,
  'kontak':<ContactContent/>,
  'kebijakan-privasi':<PrivacyContent/>,
  'syarat-penggunaan':<TermsContent/>,
 };
 await Promise.all(Object.entries(pages).map(([slug,body])=>writeFile(directory+'/'+slug+'.html',renderToStaticMarkup(
  <main id="main-content" className="wrap inner-page" data-ootd-prerender="true">{body}</main>
 ))));
}
void run().catch(error=>{console.error(error);process.exitCode=1;});
