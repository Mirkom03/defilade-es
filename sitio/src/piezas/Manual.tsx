import Image from 'next/image';
import Link from 'next/link';
import { MANUAL } from '@/contenido';
import { Juntos } from './Juntos';

export function Manual() {
  return (
    <section className="manual" aria-labelledby="manual-titulo">
      <div className="manual-foto fundida">
        <Image
          src="/juego/07-snow-trench.jpg"
          alt="Una trench en zigzag cavada en la nieve, vista desde arriba: soldados dentro, un nido de ametralladora con sacos en el borde y otros cruzando el raso a la carrera"
          width={2560}
          height={1432}
          sizes="(max-width: 860px) 120vw, 125vw"
          quality={85}
        />
      </div>
      <div className="manual-caja">
        <h2 id="manual-titulo">El manual</h2>
        <Link className="enlace" href="/manual">Ver el manual entero</Link>
        <ul className="indice">
          {MANUAL.map(({ titulo, url, cifra, que, texto }) => (
            <li key={url}>
              <h3><Link href={url}>{titulo}</Link></h3>
              <p className="indice-cifra">
                <span className="cifra">{cifra}</span> <span className="indice-que"><Juntos>{que}</Juntos></span>
              </p>
              <p className="indice-texto"><Juntos>{texto}</Juntos></p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
