'use client';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
export function AdminNav(){const path=usePathname();return <nav className="admin-nav" aria-label="Navigasi admin">{[['ringkasan','Ringkasan'],['produk','Produk'],['outfit-set','Outfit set'],['kategori','Kategori'],['pengaturan','Pengaturan']].map(([slug,name])=><Link key={slug} aria-current={path.split('/')[2]===slug?'page':undefined} href={'/admin/'+slug}>{name}</Link>)}<Link href="/">Lihat situs</Link></nav>;}
