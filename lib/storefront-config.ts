export const storefrontDefaults = {
  title: 'Outfit hari ini, sudah dipilihkan.',
  description: 'Kurasi fashion pilihan dari berbagai toko online. Temukan, klik, dan beli langsung di marketplace favoritmu.',
  disclosure: true,
};
export function parseStorefrontSettings(rows: { key: string; value: unknown }[]) {
  const result = { ...storefrontDefaults };
  for (const { key, value } of rows) {
    if (key === 'hero_title' && typeof value === 'string' && value.trim()) result.title = value;
    if (key === 'hero_description' && typeof value === 'string' && value.trim()) result.description = value;
    if (key === 'affiliate_disclosure' && typeof value === 'boolean') result.disclosure = value;
  }
  return result;
}
