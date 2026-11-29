import {PublicPage} from '../../components/public-page';
import {ContactContent} from '../../components/site-information';
import {pageMeta} from '../../lib/seo';
export const metadata=pageMeta('/kontak','Kontak','Cara melaporkan kendala situs OOTD dan mendapatkan bantuan pesanan.');
export default function Page(){return <PublicPage><ContactContent/></PublicPage>;}
