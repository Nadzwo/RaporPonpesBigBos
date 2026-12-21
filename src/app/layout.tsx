import type { Metadata, Viewport } from 'next';
import { Lora, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';

const lora = Lora({
  subsets: ['latin'],
  weight: ['600', '700'],
  variable: '--font-serif',
  display: 'swap'
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap'
});

export const metadata: Metadata = {
  title: 'Monitoring Pengajian & Rapot Ponpes BIG',
  description:
    'Sistem terpadu absensi pengajian, laporan WhatsApp, pantau makna kitab, dan cetak rapot PDF Pondok Pesantren Bina Indonesia Gemilang.'
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={`${lora.variable} ${plusJakarta.variable}`}>
      <body>{children}</body>
    </html>
  );
}
