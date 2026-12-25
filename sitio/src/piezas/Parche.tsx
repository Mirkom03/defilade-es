import Link from 'next/link';
import type { Parche as Datos } from '@/lib/parches';
import { Juntos } from './Juntos';

type Props = { ultimo: Datos; cambios: string[]; antes: Datos[] };

export function Parche({ ultimo, cambios, antes }: Props) {
  return (
    <section className="parche" aria-labelledby="parche-titulo">
      <div className="parche-cabeza">
        <h2 id="parche-titulo">Último parche</h2>
        <p className="cifra">{ultimo.version ?? ultimo.corta}</p>
        <p className="parche-que">{ultimo.nombre}</p>
        <p className="parche-fecha">{ultimo.fecha}</p>
        <Link className="enlace" href={`/parches/${ultimo.slug}`}>El parche entero en español</Link>
      </div>
      <ul className="parche-cambios">
        {cambios.map((c) => <li key={c}><Juntos>{c}</Juntos></li>)}
      </ul>
      <div className="anteriores">
        <h3>Antes de este</h3>
        <ol>
          {antes.map(({ slug, version, corta, nombre }) => (
            <li key={slug}>
              <span className="anteriores-fecha">{corta}</span>
              <span className="cifra">{version ?? ''}</span>
              <Link href={`/parches/${slug}`}>{nombre}</Link>
            </li>
          ))}
        </ol>
        <Link className="enlace" href="/parches">Todos los parches en español</Link>
      </div>
    </section>
  );
}
