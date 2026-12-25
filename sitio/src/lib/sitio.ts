import type { Metadata } from 'next';
import { SITIO } from '@/contenido';

const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
export const BASE = (process.env.SITIO_URL ?? (vercel ? `https://${vercel}` : 'http://localhost:3000')).replace(/\/$/, '');
export const INDEXABLE = process.env.INDEXAR === 'si';

const IMAGEN = { url: '/opengraph-image.jpg', width: 1200, height: 630, alt: 'Defilade en español: guía, parches traducidos y Discord' };

export function meta(ruta: string, title: string, description: string, tipo: 'website' | 'article' = 'website'): Metadata {
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: ruta },
    openGraph: { title, description, url: ruta, type: tipo, locale: 'es_ES', siteName: SITIO.nombre, images: [IMAGEN] },
    twitter: { card: 'summary_large_image', title, description, images: [IMAGEN.url] },
  };
}

export const ORGANIZACION = {
  '@type': 'Organization', '@id': `${BASE}/#nosotros`, name: SITIO.nombre, url: BASE, logo: `${BASE}/juego/icono.png`,
  sameAs: ['https://discord.gg/DKBKcgEMjv', 'https://github.com/Mirkom03/defilade-es'],
};
export const JUEGO = {
  '@type': 'VideoGame', '@id': `${BASE}/#juego`, name: 'Defilade', url: SITIO.steam, gamePlatform: 'PC', operatingSystem: 'Windows',
  applicationCategory: 'Game', genre: ['Estrategia en tiempo real', 'Guerra moderna'], datePublished: '2026-12-15',
  author: { '@type': 'Organization', name: 'RBGames' }, sameAs: [SITIO.webOficial, SITIO.steam],
};
export const migas = (pasos: [string, string][]) => ({
  '@type': 'BreadcrumbList',
  itemListElement: [['Defilade en español', '/'] as [string, string], ...pasos].map(([name, ruta], i) => ({
    '@type': 'ListItem', position: i + 1, name, item: `${BASE}${ruta}`,
  })),
});
