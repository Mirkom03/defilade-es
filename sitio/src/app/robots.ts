import type { MetadataRoute } from 'next';
import { BASE } from '@/lib/sitio';

// Se deja pasar a todos, también a los buscadores con IA. Mientras no se publica, quien frena es la cabecera noindex.
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: '*', allow: '/' }, sitemap: `${BASE}/sitemap.xml` };
}
