'use client';
import {useEffect,useState} from 'react';
import {infoHref} from '../lib/site-paths';
import ThemeToggle from './theme-toggle';
import {SavedNav} from './shopping';
import {CatalogSearch} from './catalog-search';
import { Brand } from './brand';
export function StoreHeader({home=false}:{home?:boolean}={}) {
  const [query,setQuery]=useState('');
  useEffect(()=>{const sync=()=>setQuery(new URL(location.href).searchParams.get('q')??'');sync();window.addEventListener('popstate',sync);window.addEventListener('ootd-catalog-filters',sync);return()=>{window.removeEventListener('popstate',sync);window.removeEventListener('ootd-catalog-filters',sync);};},[]);
  function search(value:string){const q=value.slice(0,200);setQuery(q);if(!document.querySelector('[data-catalog-home]')){const url=new URL(location.href);if(q)url.searchParams.set('q',q);else url.searchParams.delete('q');history.replaceState(null,'',url);}window.dispatchEvent(new CustomEvent('ootd-header-search',{detail:q}));}
  return <header className={'site-header'+(home?' site-header-home':'')}><div className="wrap nav">
    <Brand/>
    {home&&<div className="catalog-search-row"><CatalogSearch query={query} change={search}/><div className="catalog-header-tools" id="catalog-header-tools"/></div>}
    <nav aria-label="Navigasi utama">
      <a className="nav-catalog-link" href="/#etalase">Etalase</a><a href="/journal">Journal</a><SavedNav/><ThemeToggle iconOnly/>
    </nav>
  </div></header>;
}
export function StoreFooter() {
  return <footer id="tentang" className="site-footer"><div className="wrap footer-inner">
    <div className="footer-brand"><b>OOTD</b></div><nav className="chips" aria-label="Informasi"><a href="/journal">Journal</a><a href={infoHref("tentang")}>Tentang Kami</a><a href={infoHref("kebijakan-privasi")}>Kebijakan Privasi</a><a href={infoHref("syarat-penggunaan")}>Syarat Penggunaan</a><a href={infoHref("kontak")}>Kontak</a><a className="footer-email-link" href="mailto:ootd.web.id@gmail.com">Email</a></nav><span className="footer-contact"><a href="mailto:ootd.web.id@gmail.com">ootd.web.id@gmail.com</a><small>© {new Date().getFullYear()} ootd.web.id</small></span>
  </div></footer>;
}
