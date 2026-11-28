import ThemeToggle from '../app/theme';
import { Brand } from './brand';
import { Hanger } from './hanger';
export function StoreHeader() {
  return <header className="site-header"><div className="wrap nav">
    <Brand/>
    <nav aria-label="Navigasi utama">
      <a href="/#etalase">Etalase</a><a href="/#looks">Outfit set</a><a href="/#tentang">Tentang</a><ThemeToggle/>
    </nav>
  </div></header>;
}
export function Hero({ title, description }: { title: string; description: string }) {
  return <section className="hero"><div className="wrap hero-inner"><div>
    <h1>{title}</h1><p>{description}</p>
    <div className="hero-actions"><a className="btn" href="#etalase">Lihat etalase</a><a className="btn alt" href="#looks">Outfit set</a></div>
  </div><Hanger/></div></section>;
}
export function CatalogFoundation({ categories, failed }: { categories: {id:string;name:string}[]; failed:boolean }) {
  return <section id="etalase" className="wrap catalog" aria-labelledby="catalog-heading">
    <h2 id="catalog-heading">Etalase</h2>
    {categories.length > 0 && <ul className="category-list" aria-label="Kategori tersedia">{categories.map(c=><li className="chip" key={c.id}>{c.name}</li>)}</ul>}
    <p className="empty">{failed?'Etalase belum dapat dimuat.':'Belum ada produk di sini.'}</p>
  </section>;
}
export function StoreFooter({ disclosure }: { disclosure: boolean }) {
  return <footer id="tentang" className="site-footer"><div className="wrap footer-inner">
    <p><strong>Tentang OOTD.</strong> {disclosure?'Tautan di situs ini adalah tautan afiliasi. Kami bisa menerima komisi kecil dari pembelianmu, tanpa biaya tambahan untukmu.':'Kurasi fashion pilihan dari berbagai toko online.'}</p>
    <span>© {new Date().getFullYear()} ootd.web.id</span>
  </div></footer>;
}
