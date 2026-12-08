'use client';
import {useEffect,useState} from 'react';
import {infoHref} from '../lib/site-paths';
import ThemeToggle from './theme-toggle';
import {SavedNav} from './shopping';
import {catalogQueryLimit, readCatalogQuery} from '../lib/catalog-ui';
import {CatalogSearch} from './catalog-search';
import {brandSymbol,brandSiteName,brandTagline} from '../lib/brand-mark';
import {BrandIcon} from './brand-icon';
import { Brand } from './brand';
export function StoreHeader({home=false}:{home?:boolean}={}) {
  const readQuery=()=>typeof location==='undefined'?'':readCatalogQuery(new URLSearchParams(location.search));
  const [query,setQuery]=useState(readQuery);
  useEffect(()=>{const sync=()=>setQuery(readQuery());sync();window.addEventListener('popstate',sync);window.addEventListener('ootd-catalog-filters',sync);return()=>{window.removeEventListener('popstate',sync);window.removeEventListener('ootd-catalog-filters',sync);};},[]);
  function search(value:string){const q=value.slice(0,catalogQueryLimit);setQuery(q);if(!document.querySelector('[data-catalog-home]')){const url=new URL(location.href);if(q)url.searchParams.set('q',q);else url.searchParams.delete('q');history.replaceState(null,'',url);}window.dispatchEvent(new CustomEvent('ootd-header-search',{detail:q}));}
  return <header className={'site-header'+(home?' site-header-home':'')}><div className="wrap nav">
    <Brand/>
    {home&&<div className="catalog-search-row"><CatalogSearch query={query} change={search}/><div className="catalog-header-tools" id="catalog-header-tools"/></div>}
    <nav aria-label="Navigasi utama">
      <a className="nav-catalog-link" href="/#etalase">Etalase</a><SavedNav/><ThemeToggle iconOnly/><a className="nav-icon" href="/journal" aria-label="Journal" title="Journal"><BrandIcon name="journal"/></a>
    </nav>
  </div></header>;
}
export function StoreFooter() {
  return <footer id="tentang" className="site-footer"><div className="wrap footer-inner">
    <div className="footer-brand" role="img" aria-label="OOTD" dangerouslySetInnerHTML={{__html:brandSymbol}}/><nav className="chips" aria-label="Informasi"><a href="/journal">Journal</a><a href={infoHref("tentang")} aria-label="Tentang Kami"><span className="footer-label-full">Tentang Kami</span><span className="footer-label-short" aria-hidden="true">Tentang</span></a><a href={infoHref("kebijakan-privasi")} aria-label="Kebijakan Privasi"><span className="footer-label-full">Kebijakan Privasi</span><span className="footer-label-short" aria-hidden="true">Privasi</span></a><a href={infoHref("syarat-penggunaan")} aria-label="Syarat Penggunaan"><span className="footer-label-full">Syarat Penggunaan</span><span className="footer-label-short" aria-hidden="true">Syarat</span></a><a href={infoHref("kontak")}>Kontak</a></nav><span className="footer-contact"><small>{brandSiteName} · {brandTagline}</small><small>© {new Date().getFullYear()} ootd.web.id</small></span>
  </div></footer>;
}
