// Canonical theme bootstrap shared by both static builds and the legacy layout.
export const themeKey = 'ootd-theme';
export const themeInit = "try{document.documentElement.dataset.theme=localStorage.getItem('ootd-theme')==='dark'?'dark':'light'}catch{}";
