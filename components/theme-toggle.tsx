'use client';
import {BrandIcon} from './brand-icon';
import { useSyncExternalStore } from 'react';
import { parseTheme, themeEvent, themeKey } from '../lib/theme-config';

function read() { return parseTheme(document.documentElement.dataset.theme); }
function subscribe(notify: () => void) {
  function sync(event: Event) {
    if (event.type === 'storage') {
      try { document.documentElement.dataset.theme = parseTheme(localStorage.getItem(themeKey)); } catch {}
    }
    notify();
  }
  window.addEventListener(themeEvent, sync);
  window.addEventListener('storage', sync);
  return () => {
    window.removeEventListener(themeEvent, sync);
    window.removeEventListener('storage', sync);
  };
}
export default function ThemeToggle({iconOnly=false}:{iconOnly?:boolean}={}) {
  const theme = useSyncExternalStore(subscribe, read, () => 'light' as const);
  return <button type="button" className={'chip theme-toggle'+(iconOnly?' nav-icon':'')} aria-label="Ganti tema" title={theme==='dark'?'Mode terang':'Mode gelap'} aria-pressed={theme === 'dark'} onClick={() => {
    const next = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem(themeKey, next); } catch {}
    window.dispatchEvent(new Event(themeEvent));
  }}>{iconOnly?<BrandIcon name={theme==='dark'?'sun':'moon'}/>:theme === 'dark' ? 'Terang' : 'Gelap'}</button>;
}
