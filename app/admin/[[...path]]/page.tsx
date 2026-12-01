import {redirect} from 'next/navigation';
// Retired server-side admin: never render a login form or accept credentials here.
export const dynamic='force-dynamic';
export const metadata={robots:{index:false,follow:false}};
export default function RetiredAdmin(){redirect('https://studio.ootd.web.id/');}
