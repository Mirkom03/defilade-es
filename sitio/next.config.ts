import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  images: { qualities: [75, 85], formats: ['image/avif', 'image/webp'] },
  devIndicators: false,
  // Hasta que Mirko dé el visto bueno no se indexa: con INDEXAR=si se abre a los buscadores.
  headers: async () =>
    process.env.INDEXAR === 'si' ? [] : [{ source: '/:ruta*', headers: [{ key: 'X-Robots-Tag', value: 'noindex' }] }],
};

export default nextConfig;
