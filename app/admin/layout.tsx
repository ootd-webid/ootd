import { requireAdmin } from '../../lib/admin-auth';
import { logout } from '../adminlogin/actions';
export const dynamic = 'force-dynamic';
export const metadata = { robots: { index: false, follow: false } };
export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return <div className="admin"><aside>
    <a className="logo" href="/admin/ringkasan">OOTD</a>
    <a href="/admin/ringkasan">Ringkasan</a><a href="/">Lihat situs</a>
    <form action={logout}><button className="btn alt">Keluar</button></form>
  </aside><main>{children}</main></div>;
}
