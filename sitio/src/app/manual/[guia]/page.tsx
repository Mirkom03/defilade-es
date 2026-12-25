import { notFound } from 'next/navigation';
import { SITIO } from '@/contenido';
import { GUIAS, leer } from '@/lib/guias';
import { BASE, JUEGO, meta, migas, ORGANIZACION } from '@/lib/sitio';
import { Bloques } from '@/piezas/Bloques';
import { Datos, Fuentes, Indice, LlamadaDiscord, Marco, Seguir, Titular } from '@/piezas/Pagina';

type Props = { params: Promise<{ guia: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => GUIAS.map((g) => ({ guia: g.slug }));
const busca = async (p: Props['params']) => { const { guia } = await p; return GUIAS.find((g) => g.slug === guia) ?? notFound(); };

export async function generateMetadata({ params }: Props) {
  const g = await busca(params);
  return meta(`/manual/${g.slug}`, g.titulo, g.descripcion, 'article');
}

export default async function PaginaGuia({ params }: Props) {
  const g = await busca(params);
  const cuerpo = leer(g.fichero);
  const i = GUIAS.indexOf(g);
  const otras = [1, 2, 3].map((n) => GUIAS[(i + n) % GUIAS.length]);
  return (
    <Marco>
      <Datos de={[
        { '@type': 'Article', headline: g.titulo, description: g.descripcion, inLanguage: 'es', image: `${BASE}/juego/${g.foto}.jpg`, mainEntityOfPage: `${BASE}/manual/${g.slug}`,
          datePublished: '2026-12-25', dateModified: new Date().toISOString().slice(0, 10), author: ORGANIZACION, publisher: { '@id': ORGANIZACION['@id'] }, about: JUEGO },
        migas([['Manual', '/manual'], [g.corto, `/manual/${g.slug}`]]),
      ]} />
      <Titular h1={g.titulo} foto={{ src: `/juego/${g.foto}.jpg`, alt: g.alt }}>
        <p>{g.descripcion}</p>
        <p className="titular-nota">Con los números de la versión {SITIO.version}</p>
      </Titular>
      <div className="articulo">
        <Indice de={cuerpo} />
        <article className="articulo-texto"><Bloques de={cuerpo} /><Fuentes /></article>
      </div>
      <LlamadaDiscord />
      <Seguir enlaces={otras.map((o) => ({ texto: o.corto, url: `/manual/${o.slug}` }))} />
    </Marco>
  );
}
