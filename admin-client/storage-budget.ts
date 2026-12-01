import {requireAdmin} from './auth';
export const storageLimit=1_000_000_000;
export async function readStorageUsage(){const client=await requireAdmin();const r=await client.rpc('ootd_media_usage');if(r.error||!Number.isFinite(Number(r.data)))throw Error('Kapasitas storage belum dapat diperiksa.');return Number(r.data);}
export async function ensureStorageSpace(bytes:number){const used=await readStorageUsage();if(used+bytes>=storageLimit*0.95)throw Error('Storage mendekati batas gratis (95%). Kurangi ukuran file sebelum mengunggah.');}
