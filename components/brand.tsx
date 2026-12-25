import {brandMark,brandName} from '../lib/brand-mark';
export function Brand({href='/'}:{href?:string}){
 return <a href={href} className="brand" aria-label={brandName} dangerouslySetInnerHTML={{__html:brandMark}}/>;
}
