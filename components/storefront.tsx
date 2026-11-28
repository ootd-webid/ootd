import {infoHref} from '../lib/site-paths';
import {VisitTracker} from './attribution';
import ThemeToggle from '../app/theme';
import {SavedNav} from './shopping';
import { Brand } from './brand';
import { Hanger } from './hanger';
export function StoreHeader() {
  return <header className="site-header"><VisitTracker/><div className="wrap nav">
    <Brand/>
    <nav aria-label="Navigasi utama">
      <a className="nav-catalog-link" href="/#etalase">Etalase</a><a href="/#looks">Outfit set</a><a href={infoHref("tentang")}>Tentang</a><SavedNav/><ThemeToggle iconOnly/>
    </nav>
  </div></header>;
}
export function Hero({ title, description }: { title: string; description: string }) {
  return <section className="hero"><div className="wrap hero-inner"><div>
    <h1>{title}</h1><p>{description}</p>
    <div className="hero-actions"><a className="btn" href="#etalase">Lihat etalase</a><a className="btn alt" href="#looks">Outfit set</a></div>
  </div><Hanger/></div></section>;
}
export function StoreFooter({ disclosure }: { disclosure: boolean }) {
  return <footer id="tentang" className="site-footer"><div className="wrap footer-inner">
    <p><strong>Tentang OOTD.</strong> {disclosure?'Tautan di situs ini adalah tautan afiliasi. Kami bisa menerima komisi kecil dari pembelianmu, tanpa biaya tambahan untukmu.':'Kurasi fashion pilihan dari berbagai toko online.'}</p>
    <nav className="chips" aria-label="Informasi"><a href={infoHref("tentang")}>Tentang</a><a href={infoHref("kebijakan-privasi")}>Kebijakan privasi</a></nav><span>© {new Date().getFullYear()} ootd.web.id</span>
  </div></footer>;
}
