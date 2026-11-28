import Link from 'next/link';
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
    <nav className="admin-nav" aria-label="Navigasi admin"><Link href="/admin/ringkasan">Ringkasan</Link><Link href="/admin/produk">Produk</Link><Link href="/admin/kategori">Kategori</Link><Link href="/">Lihat situs</Link></nav>
    <div className="admin-controls"><ThemeToggle/><form action={logout}><button className="btn alt">Keluar</button></form></div>
  </aside><main id="main-content">{children}</main></div>;
}
