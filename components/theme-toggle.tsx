'use client';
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
  }}>{iconOnly?<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{theme==='dark'?<><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></>:<path d="M20.9 13.3A9 9 0 0 1 10.7 3.1 9 9 0 1 0 20.9 13.3Z"/>}</svg>:theme === 'dark' ? 'Terang' : 'Gelap'}</button>;
}
