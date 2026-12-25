import { Fragment, type ReactNode } from 'react';
import Link from 'next/link';
import { GUIAS, GUIAS_BANDO } from '@/lib/guias';
import type { Bloque, Signo } from '@/lib/md';
import { Clip } from './Clip';
import { juntos } from './Juntos';
import { Alcances, Forma, FORMAS, Tipo, TIPOS } from './Dibujos';

const MEDIDAS: Record<string, [number, number]> = { default: [560, 314] };

/** «trenches.md» → «/manual/trenches». Lo de fuera se queda como está. */
function ruta(url: string) {
  const fichero = /([\w-]+)\.md$/.exec(url)?.[1];
  const guia = GUIAS.find((g) => g.fichero === fichero);
  const bando = GUIAS_BANDO.find((b) => b.slug === fichero);
  return guia ? `/manual/${guia.slug}` : bando ? `/bandos/${bando.slug}` : url;
}

/** Negrita, nombres del juego y enlaces, dentro de una línea. */
export function Linea({ children }: { children: string }): ReactNode {
  return juntos(children)
    .split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\)|\n)/)
    .map((x, i) => {
      if (x === '\n') return <br key={i} />;
      if (x.startsWith('**')) return <strong key={i}><Linea>{x.slice(2, -2)}</Linea></strong>;
      if (x.startsWith('`')) return <b key={i} className="juego">{x.slice(1, -1)}</b>;
      const enlace = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(x);
      if (!enlace) return <Fragment key={i}>{x}</Fragment>;
      const url = ruta(enlace[2]);
      return url.startsWith('/') ? <Link key={i} href={url}>{enlace[1]}</Link> : <a key={i} href={url}>{enlace[1]}</a>;
    });
}

const GOLPES = /^(.+?): (\d) \/ (\d) \/ (\d)\.?\s*(.*)$/;

/** Una lista de «cosa: 4 / 3 / 2» se lee mejor en columnas. */
function Golpes({ items }: { items: string[] }) {
  return (
    <table className="golpes-tabla">
      <thead>
        <tr><th scope="col"><span className="solo-voz">Con qué, o contra qué</span></th><th scope="col">Frente</th><th scope="col">Lado</th><th scope="col">Detrás</th></tr>
      </thead>
      <tbody>
        {items.map((x) => {
          const m = GOLPES.exec(x);
          if (!m) {
            const corte = x.indexOf(': ');
            return <tr key={x}><th scope="row"><Linea>{x.slice(0, corte)}</Linea></th><td className="golpes-todo" colSpan={3}><Linea>{x.slice(corte + 2)}</Linea></td></tr>;
          }
          const n = [m[2], m[3], m[4]];
          const menos = Math.min(...n.map(Number));
          return (
            <tr key={x}>
              <th scope="row"><Linea>{m[1]}</Linea>{m[5] && <small><Linea>{m[5]}</Linea></small>}</th>
              {n.map((v, i) => <td key={i}><span className={Number(v) === menos ? 'cifra manda' : 'cifra'}>{v}</span></td>)}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Marca({ de }: { de: Signo }) {
  if (!de) return null;
  return (
    <>
      <svg className="marca-signo" data-de={de} viewBox="0 0 16 16" aria-hidden="true">
        <path d={de === 'si' ? 'M2.5 8.5 6.4 12.4 13.5 4' : 'M3.5 3.5 12.5 12.5M12.5 3.5 3.5 12.5'} />
      </svg>
      <span className="solo-voz">{de === 'si' ? 'A favor: ' : 'En contra: '}</span>
    </>
  );
}

/** «275 / 138» es lo que paga BLUFOR o REDFOR / lo que paga REBELS. */
function Precio({ dato }: { dato: string }) {
  const doble = /^([\d.]+) \/ ([\d.]+)$/.exec(dato);
  const uno = /^([\d.]+)(?=[\s,]|$)(.*)$/.exec(dato);
  if (doble) return <p className="ficha-precio"><span className="cifra">{doble[1]}</span> <span>de supply; REBELS, {doble[2]}</span></p>;
  if (uno) {
    const resto = uno[2].replace(/^,\s*/, '').trim();
    return <p className="ficha-precio"><span className="cifra">{uno[1]}</span> <span>de supply{resto && (/^(por|para)/.test(resto) ? ` ${resto}` : `, ${resto}`)}</span></p>;
  }
  return null;
}

function Ficha({ f }: { f: Extract<Bloque, { t: 'ficha' }> }) {
  const esForma = f.datos[0] === 'forma' && f.nombre in FORMAS;
  const esTipo = f.datos[0] === 'tipo' && f.nombre in TIPOS;
  const resto = f.datos.slice(1);
  return (
    <section className="ficha" id={f.id} data-dibujo={esForma || esTipo || undefined}>
      <div className="ficha-lado">
        <h3>{f.nombre}</h3>
        <Precio dato={f.datos[0] ?? ''} />
        {resto.length > 0 && <p className="ficha-resto">{juntos(resto.join(', '))}</p>}
        {esForma && <Forma de={f.nombre} />}
        {esTipo && <Tipo de={f.nombre} />}
      </div>
      <div className="ficha-texto"><Bloques de={f.dentro} /></div>
    </section>
  );
}

function Imagen({ b }: { b: Extract<Bloque, { t: 'img' }> }) {
  if (b.id === 'alcances') return <Alcances />;
  // El resto de láminas del desierto están hechas aquí con texto y dibujo; las fotos de cabecera las pone la página.
  if (b.ext !== 'gif') return null;
  const [ancho, alto] = MEDIDAS.default;
  return <figure className="articulo-clip"><Clip id={b.id} alt={b.alt} ancho={ancho} alto={alto} /><figcaption>{b.alt}</figcaption></figure>;
}

export function Bloques({ de }: { de: Bloque[] }) {
  return de.map((b, i) => {
    switch (b.t) {
      case 'h2': return <h2 key={i} id={b.id}><Linea>{b.texto}</Linea></h2>;
      case 'ficha': return <Ficha key={i} f={b} />;
      case 'p': return <p key={i}><Linea>{b.texto}</Linea></p>;
      case 'ol': return <ol key={i}>{b.items.map((x) => <li key={x}><Linea>{x}</Linea></li>)}</ol>;
      case 'img': return <Imagen key={i} b={b} />;
      case 'ul':
        if (b.items.filter((x) => GOLPES.test(x.texto)).length >= 3) return <Golpes key={i} items={b.items.map((x) => x.texto)} />;
        return <ul key={i}>{b.items.map((x) => <li key={x.texto} data-signo={x.signo ?? undefined}><Marca de={x.signo} /><span><Linea>{x.texto}</Linea></span></li>)}</ul>;
    }
  });
}
