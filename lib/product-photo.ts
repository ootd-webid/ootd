import sharp from 'sharp';
export const maxPhotoBytes = 5 * 1024 * 1024;
export async function encodeProductPhoto(file: Buffer) {
  if (!file.length || file.length > maxPhotoBytes) throw new Error('Ukuran foto harus di bawah atau sama dengan 5 MB.');
  const source = sharp(file,{ limitInputPixels: 32_000_000, failOn:'warning' });
  const meta = await source.metadata();
  if (!meta.format || !['jpeg','png','webp'].includes(meta.format) || (meta.pages ?? 1) > 1)
    throw new Error('Gunakan foto JPG, PNG, atau WebP.');
  return Promise.all([360,1080].map(width => source.clone().rotate()
    .resize({ width, height:Math.round(width*1.5), fit:'inside', withoutEnlargement:true })
    .webp({ quality:82 }).toBuffer()));
}
