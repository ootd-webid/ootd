import {PublicPage} from '../../components/public-page';
import {pageMeta} from '../../lib/seo';
import {getStorefront} from '../../lib/storefront';
import {AboutContent} from '../../components/about';
export const metadata=pageMeta('/tentang','Tentang OOTD','Kenali cara OOTD memilih produk fashion dan menghubungkanmu dengan marketplace.');
export default async function Page(){const store=await getStorefront();return <PublicPage><AboutContent description={store.description} disclosure={store.disclosure}/></PublicPage>;}
