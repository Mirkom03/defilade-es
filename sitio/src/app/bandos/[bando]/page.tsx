import { notFound } from 'next/navigation';
import { FICHAS_BANDO } from '@/contenido';
import { GUIAS_BANDO, leer } from '@/lib/guias';
import { BASE, JUEGO, meta, migas, ORGANIZACION } from '@/lib/sitio';
import { Bloques } from '@/piezas/Bloques';
import { Datos, Fuentes, LlamadaDiscord, Marco, Seguir, Titular } from '@/piezas/Pagina';

type Props = { params: Promise<{ bando: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => GUIAS_BANDO.map((b) => ({ bando: b.slug }));
const busca = async (p: Props['params']) => { const { bando } = await p; return GUIAS_BANDO.find((b) => b.slug === bando) ?? notFound(); };
const ALT = {
  BLUFOR: 'Blindados de BLUFOR disparando en la arena', REDFOR: 'Dos helicópteros de REDFOR sobre unas ruinas', REBELS: 'Una red de tunnels de REBELS a medio cavar',
};

export async function generateMetadata({ params }: Props) {
  const b = await busca(params);
  return meta(`/bandos/${b.slug}`, b.titulo, b.descripcion, 'article');
}

export default async function PaginaBando({ params }: Props) {
  const b = await busca(params);
  const f = FICHAS_BANDO[b.nombre];
  return (
    <Marco>
      <Datos de={[
        { '@type': 'Article', headline: b.titulo, description: b.descripcion, inLanguage: 'es', image: `${BASE}${f.foto}`, mainEntityOfPage: `${BASE}${f.url}`,
          datePublished: '2026-12-25', author: ORGANIZACION, publisher: { '@id': ORGANIZACION['@id'] }, about: JUEGO },
        migas([['Bandos', '/bandos'], [b.nombre, f.url]]),
      ]} />
      <Titular h1={`${b.nombre} en Defilade`} de={b.nombre} foto={{ src: f.foto, alt: ALT[b.nombre] }}><p>{f.resumen}</p></Titular>
      <div className="articulo articulo-solo"><article className="articulo-texto"><Bloques de={leer(b.slug)} /><Fuentes /></article></div>
      <LlamadaDiscord />
      <Seguir enlaces={[...GUIAS_BANDO.filter((o) => o !== b).map((o) => ({ texto: `Todo sobre ${o.nombre}`, url: `/bandos/${o.slug}` })), { texto: `Con qué se para cada cosa jugando con ${b.nombre}`, url: '/contra' }]} />
    </Marco>
  );
}
