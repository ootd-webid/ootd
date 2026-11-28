import { z } from 'zod';
export const MAX_COVER_BYTES = 5 * 1024 * 1024;
export const COVER_TYPES = ['image/jpeg','image/png','image/webp'];
export function customCoverId(url: string | null | undefined) {
  const id = url?.startsWith('/sampul/') ? url.slice(8) : '';
  return z.uuid().safeParse(id).success ? id : null;
}
export function coverPath(id: string) {
  return 'outfit-covers/' + id + '.webp';
}
export function validCoverFile(file: {size:number;type:string}) {
  return file.size > 0 && file.size <= MAX_COVER_BYTES && COVER_TYPES.includes(file.type);
}
