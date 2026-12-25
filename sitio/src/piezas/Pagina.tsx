import type { ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { DISCORD, PORTADA, SITIO } from '@/contenido';
import { LogoDiscord } from '@/componentes/Logos';
import type { Bloque } from '@/lib/md';
import { Cabecera } from './Cabecera';
import { Pie } from './Pie';
import { Linea } from './Bloques';

export function Datos({ de }: { de: object[] }) {
  const json = JSON.stringify({ '@context': 'https://schema.org', '@graph': de }).replace(/</g, '\\u003c');
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}

type Marco = { children: ReactNode; className?: string };
export function Marco({ children, className }: Marco) {
  return (
    <>
      <a className="salto" href="#contenido">Ir al contenido</a>
      <Cabecera />
      <main id="contenido" className={className}>{children}</main>
      <Pie />
    </>
  );
}

type Titular = { h1: string; children?: ReactNode; foto?: { src: string; alt: string }; de?: string };
/** Cabecera de las páginas de dentro: el título sobre la nieve y la captura deshaciéndose por la derecha. */
export function Titular({ h1, children, foto, de }: Titular) {
  return (
    <header data-hero className="titular" data-foto={foto ? '' : undefined} data-de={de}>
      {foto && (
        <div className={de ? 'titular-foto' : 'titular-foto fundida'}>
          <Image src={foto.src} alt={foto.alt} fill sizes="(max-width: 860px) 130vw, 75vw" quality={85} preload fetchPriority="high" />
        </div>
      )}
      <div className="titular-texto">
        <h1>{h1}</h1>
        {children}
      </div>
    </header>
  );
}

/** Índice de una guía. En el móvil se pliega. */
export function Indice({ de }: { de: Bloque[] }) {
  const lista = (
    <ol>
      {de.flatMap((b) =>
        b.t === 'h2' ? [<li key={b.id}><a href={`#${b.id}`}><Linea>{b.texto}</Linea></a></li>]
        : b.t === 'ficha' ? [<li key={b.id} data-ficha=""><a href={`#${b.id}`}>{b.nombre}</a></li>] : [],
      )}
    </ol>
  );
  return (
    <aside className="indice-lado">
      <nav aria-label="En esta página">
        <details className="indice-pliega"><summary>En esta página</summary>{lista}</details>
        <div className="indice-fijo"><p>En esta página</p>{lista}</div>
      </nav>
    </aside>
  );
}

export function LlamadaDiscord() {
  return (
    <section className="llamada" aria-labelledby="llamada-titulo">
      <h2 id="llamada-titulo">{DISCORD.titulo}</h2>
      <p>Pregunta lo que no te cuadre y encuentra equipo en el Discord de Defilade en español.</p>
      <a className="boton boton-fuego" href={SITIO.invitacion}><LogoDiscord />{PORTADA.cta}</a>
    </section>
  );
}

export function Seguir({ enlaces }: { enlaces: { texto: string; url: string; que?: string }[] }) {
  return (
    <nav className="seguir" aria-label="Seguir leyendo">
      <h2>Seguir leyendo</h2>
      <ul>{enlaces.map(({ texto, url, que }) => <li key={url}><Link className="enlace" href={url}>{texto}</Link>{que && <span>{que}</span>}</li>)}</ul>
    </nav>
  );
}

export const Fuentes = () => (
  <p className="fuentes">
    Versión {SITIO.version} del juego y precios de Skirmish RTS: en otros modos cambian. Los números salen de{' '}
    <a href="https://defilade.wikitactics.com">WikiTactics</a>, <a href="https://allthings.how">AllThingsHow</a> y la guía de Afei, cotejados entre sí.
  </p>
);
