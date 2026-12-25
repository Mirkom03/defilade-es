import Link from 'next/link';
import { parches } from '@/lib/parches';
import { meta, migas } from '@/lib/sitio';
import { Datos, LlamadaDiscord, Marco, Titular } from '@/piezas/Pagina';

export const metadata = meta('/parches', 'Parches de Defilade en español: todas las actualizaciones',
  'Todas las actualizaciones de Defilade traducidas al español, desde el lanzamiento en Steam hasta el último parche. Se añaden solas cuando sale una.');

export default function PaginaParches() {
  return (
    <Marco>
      <Datos de={[migas([['Parches', '/parches']])]} />
      <Titular h1="Parches de Defilade en español"><p>Todas las actualizaciones desde el lanzamiento, traducidas. Cada una enlaza a la nota original de Steam.</p></Titular>
      <ol className="lista-parches">
        {parches().map((p) => (
          <li key={p.slug}>
            <time dateTime={p.iso}>{p.fecha}</time>
            <span className="cifra">{p.version ?? ''}</span>
            <h2><Link href={`/parches/${p.slug}`}>{p.nombre}</Link></h2>
          </li>
        ))}
      </ol>
      <LlamadaDiscord />
    </Marco>
  );
}
