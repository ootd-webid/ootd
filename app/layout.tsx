import type { Metadata } from 'next';
import { Bodoni_Moda, Montserrat } from 'next/font/google';
import { themeInit } from '../lib/theme-config';
import './globals.css';
const bodoni = Bodoni_Moda({ subsets: ['latin'], weight: ['500','700'], display: 'swap', variable: '--font-heading' });
const montserrat = Montserrat({ subsets: ['latin'], weight: ['400','500','600'], display: 'swap', variable: '--font-body' });
export const metadata: Metadata = {
  metadataBase: new URL('https://ootd.web.id'),
  title: { default: 'OOTD – Fashion Recommendation', template: '%s | OOTD' },
  description: 'Kurasi fashion pilihan dari berbagai toko online.',
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="id" data-theme="light" suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{ __html: themeInit }}/></head>
    <body className={bodoni.variable + ' ' + montserrat.variable}>
      <a href="#main-content" className="skip-link">Lewati ke konten utama</a>
      {children}
    </body>
  </html>;
}
