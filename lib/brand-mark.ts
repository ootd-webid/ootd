// Canonical geometry from the owner-supplied ootd-brand-kit (December 2026).
export const brandSiteName='Outfit Of The Deen';
export const brandName='OOTD — '+brandSiteName;
export const brandTagline='Wear Your Values.';
export const brandDescription='Outfit Of The Deen — Wear Your Values. Kurasi fashion muslim dan muslimah, hijab, busana modest, serta aksesori pilihan untuk gaya sehari-hari.';
export const brandSeoTitle='Outfit Of The Deen | Fashion Muslim & Muslimah';
const mono='<g fill="none" stroke="currentColor" stroke-width="7"><circle cx="14" cy="14" r="10.5"/><circle cx="50" cy="14" r="10.5"/><path d="M2 39.5H26M14 39.5V64"/><path d="M40 39.5H50A10.5 10.5 0 0 1 50 60.5H40Z"/></g><circle cx="50" cy="14" r="3.5" fill="#C4A26B"/>';
const word='<g fill="none" stroke="currentColor" stroke-width="7"><circle cx="106" cy="32" r="10.5"/><circle cx="140" cy="32" r="10.5"/><path d="M172 12V46M160 21.5H184"/><circle cx="204" cy="32" r="10.5"/><path d="M214.5 4V46"/></g><circle cx="204" cy="32" r="3.5" fill="#C4A26B"/>';
// Expand the monogram viewport slightly: the source T extends beyond the 64px canvas by half a stroke.
export const brandSymbol='<svg viewBox="-4 -4 72 72" width="32" height="32" aria-hidden="true">'+mono+'</svg>';
// The stacked OO/TD monogram is the primary mark. The lowercase wordmark is secondary only.
export const brandMark=brandSymbol+'<span class="brand-lockup"><span class="brand-subtitle">OUTFIT OF THE DEEN</span><span class="brand-slogan">'+brandTagline+'</span></span>';
export const brandWordmark='<svg viewBox="84 -4 142 58" width="78" height="32" aria-hidden="true">'+word+'</svg>';
