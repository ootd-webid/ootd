import LoginForm from './form';
import { Brand } from '../../components/brand';
import ThemeToggle from '../theme';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Masuk admin', robots: { index: false, follow: false } };
export default async function Page({ searchParams }: { searchParams: Promise<{ logout?: string }> }) {
  const { logout } = await searchParams;
  return <main className="login" id="main-content"><section className="login-box" aria-labelledby="login-heading">
    <div className="login-heading"><Brand/><ThemeToggle/></div>
    <h1 id="login-heading">Masuk admin</h1><p>Khusus pengelola ootd.web.id.</p>
    {logout === 'local' && <p role="status">Sesi browser dihapus. Pencabutan sesi di server belum terkonfirmasi.</p>}
    <LoginForm/>
  </section></main>;
}
