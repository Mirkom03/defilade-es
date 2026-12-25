import { notFound } from 'next/navigation';
import { parches } from '@/lib/parches';
import { BASE, JUEGO, meta, migas, ORGANIZACION } from '@/lib/sitio';
import { Bloques } from '@/piezas/Bloques';
import { Datos, LlamadaDiscord, Marco, Seguir, Titular } from '@/piezas/Pagina';

type Props = { params: Promise<{ parche: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => parches().map((p) => ({ parche: p.slug }));
const busca = async (params: Props['params']) => {
  const { parche } = await params;
  const todos = parches();
  const i = todos.findIndex((p) => p.slug === parche);
  if (i < 0) notFound();
  return { p: todos[i], nuevo: todos[i - 1], viejo: todos[i + 1] };
};
const titular = (p: { version: string | null; nombre: string }) => (p.version ? `Parche ${p.version} de Defilade` : p.nombre.split(' · ')[0]);

export async function generateMetadata({ params }: Props) {
  const { p } = await busca(params);
  const titulo = p.version ? `Parche ${p.version} de Defilade en español: ${p.nombre}` : `${titular(p)} de Defilade, en español`;
  return meta(`/parches/${p.slug}`, titulo, `Qué cambia en Defilade: ${p.nombre}. Las notas del ${p.fecha}, traducidas al español.`, 'article');
}

export default async function PaginaParche({ params }: Props) {
  const { p, nuevo, viejo } = await busca(params);
  return (
    <Marco>
      <Datos de={[
        { '@type': 'Article', headline: p.version ? `${titular(p)}: ${p.nombre}` : p.nombre, inLanguage: 'es', datePublished: p.iso, mainEntityOfPage: `${BASE}/parches/${p.slug}`, isBasedOn: p.original,
          author: ORGANIZACION, publisher: { '@id': ORGANIZACION['@id'] }, about: JUEGO },
        migas([['Parches', '/parches'], [p.version ?? p.nombre, `/parches/${p.slug}`]]),
      ]} />
      <Titular h1={titular(p)}>
        {p.version ? <p>{p.nombre}</p> : p.nombre.includes(' · ') && <p>{p.nombre.split(' · ')[1]}</p>}
        <p className="titular-nota"><time dateTime={p.iso}>{p.fecha}</time>. Traducción de la <a href={p.original}>nota original en Steam</a>.</p>
      </Titular>
      <div className="articulo articulo-solo"><article className="articulo-texto"><Bloques de={p.cuerpo} /></article></div>
      <LlamadaDiscord />
      <Seguir enlaces={[nuevo && { texto: titular(nuevo), url: `/parches/${nuevo.slug}`, que: 'El siguiente' }, viejo && { texto: titular(viejo), url: `/parches/${viejo.slug}`, que: 'El anterior' }, { texto: 'Todos los parches en español', url: '/parches' }].filter((x) => !!x)} />
    </Marco>
  );
}
