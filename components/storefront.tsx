'use client';
import {useEffect,useState} from 'react';
import {infoHref} from '../lib/site-paths';
import {VisitTracker} from './attribution';
import ThemeToggle from '../app/theme';
import {SavedNav} from './shopping';
import { Brand } from './brand';
export function StoreHeader({home=false}:{home?:boolean}={}) {
  const [query,setQuery]=useState('');
  useEffect(()=>{const sync=()=>setQuery(new URL(location.href).searchParams.get('q')??'');sync();window.addEventListener('popstate',sync);window.addEventListener('ootd-catalog-filters',sync);return()=>{window.removeEventListener('popstate',sync);window.removeEventListener('ootd-catalog-filters',sync);};},[]);
  function search(value:string){setQuery(value);window.dispatchEvent(new CustomEvent('ootd-header-search',{detail:value}));}
  return <header className="site-header"><VisitTracker/><div className="wrap nav">
    <Brand/>
    {home&&<form className="header-search" onSubmit={e=>{e.preventDefault();search(query);}}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/></svg><input type="search" aria-label="Cari produk" placeholder="Cari gamis, abaya, hijab, atau produk favoritmu…" value={query} onChange={e=>search(e.target.value)}/></form>}
    <nav aria-label="Navigasi utama">
      <a className="nav-catalog-link" href="/#etalase">Etalase</a><SavedNav/><ThemeToggle iconOnly/>
    </nav>
  </div></header>;
}
export function StoreFooter() {
  return <footer id="tentang" className="site-footer"><div className="wrap footer-inner">
    <div className="footer-brand"><b>OOTD</b><span>Inspirasi fashion untuk setiap momen.</span></div><nav className="chips" aria-label="Informasi"><a href={infoHref("tentang")}>Tentang Kami</a><a href={infoHref("kebijakan-privasi")}>Kebijakan Privasi</a><a href={infoHref("syarat-penggunaan")}>Syarat Penggunaan</a><a href={infoHref("kontak")}>Kontak</a></nav><span className="footer-contact"><a href="mailto:ootd.web.id@gmail.com">ootd.web.id@gmail.com</a><small>© {new Date().getFullYear()} ootd.web.id</small></span>
  </div></footer>;
}
