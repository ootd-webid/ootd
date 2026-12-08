// Core navigation icons: exact owner kit shapes; heart, camera and sun supplement the kit.
export const brandIconPaths={
 search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/><circle cx="10.5" cy="10.5" r="1.8" fill="#C4A26B" stroke="none"/>',
 journal:'<path d="M12 6V20M12 6C10 4.5 7 4 3 4.5V18.5C7 18 10 18.5 12 20C14 18 17 18 21 18.5V4.5C17 4 14 4.5 12 6Z"/><circle cx="16.5" cy="10" r="1.3" fill="#C4A26B" stroke="none"/>',
 moon:'<path d="M20 14.5A8 8 0 1 1 9.5 4A6.5 6.5 0 0 0 20 14.5Z"/><circle cx="18" cy="6.5" r="1.4" fill="#C4A26B" stroke="none"/>',
 home:'<path d="M4 21V10.5L12 3l8 7.5V21Z"/><circle cx="12" cy="15.5" r="2" fill="#C4A26B" stroke="none"/>',
 heart:'<path d="M12 20.5 4.5 13A5.2 5.2 0 0 1 12 5.8 5.2 5.2 0 0 1 19.5 13Z"/>',
 camera:'<path d="M4 6h4l1.5-2h5L16 6h4v14H4Z"/><circle cx="12" cy="13" r="3.5"/>',
 sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'
} as const;
export type BrandIconName=keyof typeof brandIconPaths;
export function brandIcon(name:BrandIconName,active=false,cls=''){return '<svg '+(cls?'class="'+cls+'" ':'')+'viewBox="0 0 24 24" width="22" height="22" fill="'+(active&&name==='heart'?'currentColor':'none')+'" stroke="currentColor" stroke-width="2" stroke-linecap="butt" stroke-linejoin="miter" aria-hidden="true">'+brandIconPaths[name]+'</svg>';}
