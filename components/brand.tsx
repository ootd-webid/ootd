import {brandMark} from '../lib/brand-mark';
export function Brand({href='/'}:{href?:string}){
 return <a href={href} className="brand" aria-label="OOTD – Fashion Recommendation" dangerouslySetInnerHTML={{__html:brandMark}}/>;
}
