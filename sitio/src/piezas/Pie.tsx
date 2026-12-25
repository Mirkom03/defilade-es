import Image from 'next/image';
import Link from 'next/link';
import { PIE, SITIO } from '@/contenido';

export function Pie() {
  return (
    <footer className="pie">
      <div className="pie-caja">
        <p className="pie-nombre">{SITIO.nombre}</p>
        {PIE.columnas.map(({ titulo, enlaces }) => (
          <nav key={titulo} aria-label={titulo}>
            <h2>{titulo}</h2>
            <ul>
              {enlaces.map(({ texto, url }) => (
                <li key={url}>{url.startsWith('/') ? <Link href={url}>{texto}</Link> : <a href={url}>{texto}</a>}</li>
              ))}
            </ul>
          </nav>
        ))}
        <div className="pie-letra">
          <p>{PIE.nota}</p>
          <p>{PIE.legal}</p>
        </div>
      </div>
      <div className="pie-mapa fundida">
        <Image
          src="/juego/10-snow-village.jpg"
          alt="Un pueblo nevado visto desde arriba, con casas, árboles y cobertizos"
          width={2560}
          height={1432}
          sizes="(max-width: 860px) 130vw, 106vw"
          quality={85}
        />
      </div>
    </footer>
  );
}
