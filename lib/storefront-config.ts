export const storefrontDefaults = {
  title: 'Discover Your Everyday Style.',
  description: 'Kurasi fashion wanita, pria, dan aksesori pilihan untuk setiap gaya dan kesempatan.',
  disclosure: true,
};
export function parseStorefrontSettings(rows: { key: string; value: unknown }[]) {
  const result = { ...storefrontDefaults };
  for (const { key, value } of rows) {
    if (key === 'hero_title' && typeof value === 'string' && value.trim()) result.title = ['Outfit hari ini, sudah dipilihkan.','Temukan Gaya Terbaikmu'].includes(value)?storefrontDefaults.title:value.trim().slice(0,120);
    if (key === 'hero_description' && typeof value === 'string' && value.trim()) result.description = value==='Kurasi fashion pilihan dari berbagai toko online. Temukan, klik, dan beli langsung di marketplace favoritmu.'?storefrontDefaults.description:value.trim().slice(0,500);
    if (key === 'affiliate_disclosure' && typeof value === 'boolean') result.disclosure = value;
  }
  return result;
}
