// Match RFC UUID variants without loading the schema library into the public storefront.
const uuidPattern=/^(?:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/i;
export const MAX_COVER_BYTES = 5 * 1024 * 1024;
export const COVER_TYPES = ['image/jpeg','image/png','image/webp'];
export function customCoverId(url: string | null | undefined) {
  const id = url?.startsWith('/sampul/') ? url.slice(8) : '';
  return uuidPattern.test(id) ? id : null;
}
export function coverPath(id: string) {
  return 'outfit-covers/' + id + '.webp';
}
export function validCoverFile(file: {size:number;type:string}) {
  return file.size > 0 && file.size <= MAX_COVER_BYTES && COVER_TYPES.includes(file.type);
}
