import {PublicPage} from '../../components/public-page';
import {TermsContent} from '../../components/site-information';
import {pageMeta} from '../../lib/seo';
export const metadata=pageMeta('/syarat-penggunaan','Syarat Penggunaan','Ketentuan penggunaan OOTD sebagai situs rekomendasi dan tautan afiliasi.');
export default function Page(){return <PublicPage><TermsContent/></PublicPage>;}
