import type { MetadataRoute } from 'next';
import { GUIAS, GUIAS_BANDO } from '@/lib/guias';
import { parches } from '@/lib/parches';
import { BASE } from '@/lib/sitio';

export default function sitemap(): MetadataRoute.Sitemap {
  const todos = parches();
  return [
    ...['', '/contra', '/manual', ...GUIAS.map((g) => `/manual/${g.slug}`), '/bandos', ...GUIAS_BANDO.map((b) => `/bandos/${b.slug}`), '/discord'].map((r) => ({ url: `${BASE}${r}` })),
    { url: `${BASE}/parches`, lastModified: todos[0].iso },
    ...todos.map((p) => ({ url: `${BASE}/parches/${p.slug}`, lastModified: p.iso })),
  ];
}
