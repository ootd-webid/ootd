import LoginForm from './form';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Masuk admin', robots: { index: false, follow: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ logout?: string }> }) {
  const { logout } = await searchParams;
  return <main className="login"><section className="login-box">
    <a className="logo" href="/">OOTD</a><h1>Masuk admin</h1><p>Khusus pengelola ootd.web.id.</p>
    {logout === 'local' && <p role="status">Sesi browser dihapus. Pencabutan sesi di server belum terkonfirmasi.</p>}
    <LoginForm/>
  </section></main>;
}
