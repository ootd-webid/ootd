'use client';
export default function ErrorPage({reset}:{reset:()=>void}){return <main className="wrap inner-page" id="main-content"><h1>Halaman gagal dimuat</h1><p>Coba muat ulang untuk mengambil data terbaru.</p><button className="btn" onClick={reset}>Muat ulang</button></main>;}
