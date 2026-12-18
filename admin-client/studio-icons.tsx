import type {ReactNode} from 'react';
export type Platform='facebook'|'instagram'|'tiktok'|'shopee'|'comment'|'threads';
export const channels:[Platform,string][]=[['shopee','Shopee Video'],['comment','Komentar'],['threads','Threads'],['tiktok','TikTok'],['facebook','Facebook'],['instagram','Instagram']];
export type IconName='filter'|Platform|'link'|'download'|'more'|'edit'|'image'|'status'|'archive'|'external'|'search'|'home'|'plus'|'layers'|'chart'|'settings'|'category'|'close'|'copy'|'refresh'|'hanger'|'menu'|'user'|'trash'|'pinterest';
export function Icon({name}:{name:IconName}){
 const paths:Partial<Record<IconName,ReactNode>>={
 filter:<path d="M4 6h16M7 12h10m-7 6h4"/>,
 link:<><path d="m10 13 4-4M8 15l-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0M13 8l1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0" transform="translate(1 1)"/></>,
 download:<><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></>,
 more:<><circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/></>,
 edit:<><path d="m15 5 4 4M4 20l4-1 12-12-4-4L4 15z"/></>,
 image:<><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="2"/><path d="m3 18 6-6 4 4 3-3 5 5"/></>,
 status:<><rect x="3" y="7" width="18" height="10" rx="5"/><circle cx="8" cy="12" r="2.5"/></>,
 trash:<><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></>,
 archive:<><rect x="4" y="7" width="16" height="14" rx="2"/><path d="M3 3h18v4H3zm7 9h4"/></>,
 external:<><path d="M13 4h7v7m0-7-9 9M10 4H4v16h16v-6"/></>,
 search:<><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></>,
 home:<><path d="m3 11 9-8 9 8M5 10v10h14V10M10 20v-6h4v6"/></>,
 plus:<path d="M12 4v16M4 12h16"/>,
 layers:<path d="m12 3 10 6-10 6L2 9zm-10 9 10 6 10-6m-20 4 10 6 10-6"/>,
 chart:<path d="M4 20V4m0 16h17M8 16v-4m5 4V7m5 9V4"/>,
 settings:<><path d="m9 3-1 3-3 1-2 4 2 4 3 1 1 4h6l1-4 3-1 2-4-2-4-3-1-1-3z"/><circle cx="12" cy="12" r="3"/></>,
 category:<><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
 close:<path d="m6 6 12 12M18 6 6 18"/>,
 copy:<><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/></>,
 refresh:<><path d="M20 10a8 8 0 1 0-2 8m2-14v6h-6"/></>,
 hanger:<path d="M10 7a2 2 0 1 1 4 0c0 2-2 2-2 4L3 17c-1 1 0 2 1 2h16c1 0 2-1 1-2l-9-6"/>,
 menu:<path d="M4 6h16M4 12h16M4 18h16"/>,
 user:<><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></>,
 comment:<><path d="M4 4h16v12H9l-5 4z"/><path d="M8 10h8"/></>,
 };
 if(name==='facebook')return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#1877f2"/><path fill="#fff" d="M14 22v-9h3l.5-3H14V8c0-1 .5-2 2-2h2V3h-3c-3 0-5 2-5 5v2H7v3h3v9z"/></svg>;
 if(name==='instagram')return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="6" fill="none" stroke="#d62976" strokeWidth="2.6"/><circle cx="12" cy="12" r="4.5" fill="none" stroke="#ef7639" strokeWidth="2.2"/><circle cx="17.5" cy="6.5" r="1.4" fill="#7b36ae"/></svg>;
 if(name==='pinterest')return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#bd081c"/><path d="M12 4a8 8 0 0 0-2.9 15.5c0-.7 0-1.6.2-2.3l1.1-4.5s-.3-.6-.3-1.5c0-1.4.8-2.4 1.8-2.4.8 0 1.2.6 1.2 1.4 0 .8-.5 2-.8 3.1-.2.9.4 1.6 1.2 1.6 1.4 0 2.4-1.8 2.4-3.9 0-1.6-1.1-2.8-3.1-2.8-2.3 0-3.8 1.7-3.8 3.6 0 .7.2 1.4.6 1.8.2.2.2.3.1.6l-.2.7c-.1.2-.2.3-.5.2-1-.4-1.5-1.6-1.5-2.9 0-2.2 1.9-4.9 5.8-4.9 3.1 0 5.1 2.2 5.1 4.6 0 3.2-1.8 5.6-4.5 5.6-.9 0-1.7-.5-2-1.1l-.6 2.3c-.2.8-.7 1.6-1.1 2.2A8 8 0 1 0 12 4z" fill="#fff"/></svg>;
 if(name==='threads')return <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M17.2 11.1c-.3-.2-.6-.3-.9-.4-.2-3.5-2-5.5-5-5.5-2 0-3.6.9-4.5 2.4l1.8 1.2c.6-1 1.6-1.5 2.7-1.5 1.5 0 2.5.8 2.8 2.7-.9-.1-1.8-.1-2.7 0-3.2.2-5.1 2-5 4.5.1 2.6 2.3 4 4.6 4 2.6 0 4.5-1.8 5.1-5.4 1.5.8 2.4 2.3 2.4 4 0 3.1-2.5 5-6.5 5-5.4 0-8.3-3.5-8.3-10.1S6.6 2 12 2c4.6 0 7.4 2.6 8.2 7.1l2.1-.5C21.3 3 17.7 0 12 0 5.3 0 1.5 4.4 1.5 12S5.3 24 12 24c5.3 0 8.7-2.8 8.7-6.9 0-2.7-1.3-4.8-3.5-6zm-6.1 5.2c-1.3 0-2.4-.6-2.4-1.9 0-1.4 1.2-2.2 3-2.3.8 0 1.6 0 2.4.2-.3 2.6-1.3 4-3 4z"/></svg>;
 if(name==='tiktok')return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="1" y="1" width="22" height="22" rx="5" fill="#161616"/><path d="M13 5v10a4 4 0 1 1-4-4m4-6c0 3 2 5 5 5" fill="none" stroke="#25f4ee" strokeWidth="3" transform="translate(-.7 .6)"/><path d="M13 5v10a4 4 0 1 1-4-4m4-6c0 3 2 5 5 5" fill="none" stroke="white" strokeWidth="2.6"/></svg>;
 if(name==='shopee')return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5" fill="#ee4d2d"/><path d="m9 6 10 6-10 6z" fill="white"/><path d="M5 8v8" stroke="white" strokeWidth="1.6"/></svg>;
 return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}
