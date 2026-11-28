import {AdminNav} from './nav';
import { requireAdmin } from '../../lib/admin-auth';
import { Brand } from '../../components/brand';
import ThemeToggle from '../theme';
import { logout } from '../adminlogin/actions';
export const dynamic = 'force-dynamic';
export const metadata = { robots: { index: false, follow: false } };
export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return <div className="admin"><aside className="admin-sidebar">
    <Brand href="/admin/ringkasan"/>
    <AdminNav/>
    <div className="admin-controls"><ThemeToggle/><form action={logout}><button className="btn alt">Keluar</button></form></div>
  </aside><main id="main-content">{children}</main></div>;
}
