import type {Marketplace} from '../lib/affiliate-marketplace';

// Compact, monochrome brand-inspired marks; visible labels identify the destination.
export function MarketplaceIcon({marketplace}:{marketplace:Marketplace}){
 const marks={
  shopee:<><path d="M4.5 7h15l1 14h-17l1-14Z" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round"/><path d="M8.5 7V5a3.5 3.5 0 0 1 7 0v2M15.3 11.4c-1.5-1.4-5.4-1.3-5.4 1.2 0 2.4 5.4 1 5.4 3.6 0 2.5-4 2.6-5.8 1.1" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></>,
  tokopedia:<><path d="M5 8V5.5L9 8h6l4-2.5V8l1.5 3v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-8L5 8Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/><circle cx="8.4" cy="12.5" r="3.1" fill="currentColor"/><circle cx="15.6" cy="12.5" r="3.1" fill="currentColor"/><circle cx="8.4" cy="12.5" r="1.2" fill="#167137"/><circle cx="15.6" cy="12.5" r="1.2" fill="#167137"/><path d="m10.3 16 1.7 2 1.7-2" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" fill="none"/></>,
  tiktok_shop:<path d="M14 2h3.3c.4 3 2.1 4.8 4.7 5.2v3.3a9 9 0 0 1-4.7-1.7v7.1a6.1 6.1 0 1 1-6.1-6.1v3.3a2.8 2.8 0 1 0 2.8 2.8V2Z" fill="currentColor"/>,
  lazada:<><path d="M3 7.4 8.3 4 12 6.6 15.7 4 21 7.4V16l-9 5.3L3 16V7.4Z" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round"/><path d="m3 7.4 9 5.2 9-5.2M12 12.6v8.7" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round"/></>
 };
 return <svg className="marketplace-brand-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">{marks[marketplace]}</svg>;
}
