export const storefrontDefaults = {
  title: 'Wear Your Values.',
  description: 'Kurasi fashion muslim dan muslimah, hijab, dan aksesori pilihan untuk gaya sehari-hari.',
  disclosure: true,
};
export function parseStorefrontSettings(rows: { key: string; value: unknown }[]) {
  const result = { ...storefrontDefaults };
  for (const { key, value } of rows) {
    if (key === 'hero_title' && typeof value === 'string' && value.trim()) result.title = ['Outfit hari ini, sudah dipilihkan.','Temukan Gaya Terbaikmu','Discover Your Everyday Style.'].includes(value)?storefrontDefaults.title:value.trim().slice(0,120);
    if (key === 'hero_description' && typeof value === 'string' && value.trim()) result.description = ['Kurasi fashion pilihan dari berbagai toko online. Temukan, klik, dan beli langsung di marketplace favoritmu.','Kurasi fashion wanita, pria, dan aksesori pilihan untuk setiap gaya dan kesempatan.'].includes(value)?storefrontDefaults.description:value.trim().slice(0,500);
    if (key === 'affiliate_disclosure' && typeof value === 'boolean') result.disclosure = value;
  }
  return result;
}
