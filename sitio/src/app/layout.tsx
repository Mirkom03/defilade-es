import type { Metadata, Viewport } from 'next';
import { Archivo } from 'next/font/google';
import { BASE, INDEXABLE } from '@/lib/sitio';
import './nieve.css';
import './paginas.css';

const archivo = Archivo({ subsets: ['latin'], axes: ['wdth'], variable: '--archivo' });

export const metadata: Metadata = {
  metadataBase: new URL(BASE),
  title: 'Defilade en español',
  icons: { icon: '/juego/icono.png', apple: '/juego/icono.png' },
  robots: { index: INDEXABLE, follow: true },
};
export const viewport: Viewport = { themeColor: '#F7F8FA' };

export default function Raiz({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={archivo.variable}>
      <body>{children}</body>
    </html>
  );
}
