import {brandMark,brandTagline} from '../lib/brand-mark';
export function Brand({href='/'}:{href?:string}){
 return <a href={href} className="brand" aria-label={`OOTD — ${brandTagline}`} dangerouslySetInnerHTML={{__html:brandMark}}/>;
}
