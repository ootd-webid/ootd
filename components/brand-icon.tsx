import {brandIconPaths,type BrandIconName} from '../lib/brand-icons';
export function BrandIcon({name,active=false,size=22}:{name:BrandIconName;active?:boolean;size?:number}){
 return <svg viewBox="0 0 24 24" width={size} height={size} fill={active&&name==='heart'?'currentColor':'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="butt" strokeLinejoin="miter" aria-hidden="true" dangerouslySetInnerHTML={{__html:brandIconPaths[name]}}/>;
}
