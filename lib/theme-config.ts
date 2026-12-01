export { themeKey, themeInit } from './theme-bootstrap.mjs';
export const themeEvent = 'ootd-theme-change';
export type Theme = 'light' | 'dark';
export function parseTheme(value: unknown): Theme { return value === 'dark' ? 'dark' : 'light'; }
