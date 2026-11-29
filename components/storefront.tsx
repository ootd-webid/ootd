import {infoHref} from '../lib/site-paths';
import {VisitTracker} from './attribution';
import ThemeToggle from '../app/theme';
import {SavedNav} from './shopping';
import { Brand } from './brand';
export function StoreHeader() {
  return <header className="site-header"><VisitTracker/><div className="wrap nav">
    <Brand/>
    <nav aria-label="Navigasi utama">
      <a className="nav-catalog-link" href="/#etalase">Etalase</a><SavedNav/><ThemeToggle iconOnly/>
    </nav>
  </div></header>;
}
export function StoreFooter() {
  return <footer id="tentang" className="site-footer"><div className="wrap footer-inner">
    <nav className="chips" aria-label="Informasi"><a href={infoHref("tentang")}>Tentang Kami</a><a href={infoHref("kebijakan-privasi")}>Kebijakan Privasi</a><a href={infoHref("syarat-penggunaan")}>Syarat Penggunaan</a><a href={infoHref("kontak")}>Kontak</a></nav><span>© {new Date().getFullYear()} ootd.web.id</span>
  </div></footer>;
}
