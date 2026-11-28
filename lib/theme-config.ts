export const themeKey = 'ootd-theme';
export const themeEvent = 'ootd-theme-change';
export type Theme = 'light' | 'dark';
export function parseTheme(value: unknown): Theme { return value === 'dark' ? 'dark' : 'light'; }
// Runs before paint, without consulting the system preference.
export const themeInit = "try{document.documentElement.dataset.theme=localStorage.getItem('ootd-theme')==='dark'?'dark':'light'}catch{}";
