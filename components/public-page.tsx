import {StoreHeader,StoreFooter} from './storefront';
import {getStorefront} from '../lib/storefront';
export async function PublicPage({children}:{children:React.ReactNode}){
  const data=await getStorefront();
  return <><StoreHeader/><main id="main-content" className="wrap inner-page"><a className="back" href="/#etalase">← Etalase</a>{children}</main><StoreFooter disclosure={data.disclosure}/></>;
}
