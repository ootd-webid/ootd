import {StoreHeader,StoreFooter} from './storefront';
export function PublicPage({children}:{children:React.ReactNode}){
  return <><StoreHeader/><main id="main-content" className="wrap inner-page"><a className="back" href="/#etalase">← Etalase</a>{children}</main><StoreFooter/></>;
}
