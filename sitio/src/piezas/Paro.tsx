'use client';

import { useState } from 'react';
import Image, { type StaticImageData } from 'next/image';
import Link from 'next/link';
import { AMENAZAS, BANDOS, MANUAL, miles, type Bando, type Respuesta } from '@/contenido';
import { Juntos, juntos } from './Juntos';
import tanque from '@/unidades/tanque.webp';
import blindado from '@/unidades/blindado.webp';
import helicoptero from '@/unidades/helicoptero.webp';
import camion from '@/unidades/camion.webp';
import artillery from '@/unidades/artillery.webp';
import trench from '@/unidades/trench.webp';

/** Recortadas de las propias capturas, para que cada amenaza esté sobre la página y no dentro de una foto. */
const UNIDADES: Record<string, { src: StaticImageData; alt: string }> = {
  tanque: { src: tanque, alt: 'Un tanque visto desde arriba con el cañón hacia la izquierda: el frente queda a la izquierda, el lado en el centro y la parte de atrás a la derecha' },
  blindado: { src: blindado, alt: 'Un blindado de orugas con nieve encima y el morro hacia la izquierda' },
  helicoptero: { src: helicoptero, alt: 'Un HIND visto desde arriba, con su sombra en la nieve' },
  dron: { src: camion, alt: 'Un camión con toldo parado en la nieve' },
  artillery: { src: artillery, alt: 'Un camión con un lanzacohetes detrás' },
  trench: { src: trench, alt: 'Un puesto de sacos con nieve y una ametralladora montada' },
};

const LADOS = [['frente', 'de frente'], ['lado', 'de lado'], ['detras', 'por detrás']] as const;
/** `alcance` trae también cosas que no son una distancia: cada una con su rótulo. */
const rotuloAlcance = (t: string) => (t.includes('batería') ? 'Vuelo' : t.startsWith('el segundo') ? 'Condición' : 'Alcance');
const sinAcentosGraves = (t: string) => t.replaceAll('`', '');

/** Lo mismo que se ve, en una frase, para quien lo oye. */
function enVozAlta(nombre: string, bando: Bando, r: Respuesta) {
  const g = r.golpes;
  const cifra = g ? `${g.frente} de frente, ${g.lado} de lado, ${g.detras} por detrás` : `${r.cifra?.valor} ${sinAcentosGraves(r.cifra?.que ?? '')}`;
  return `${nombre}, jugando con ${bando}: páralo con ${r.con}. ${cifra}. ${r.precio === null ? 'No cuesta supply' : `Cuesta ${miles(r.precio)} de supply`}.`;
}

function Cifras({ r, conRotulo }: { r: Respuesta; conRotulo?: boolean }) {
  if (!r.golpes) {
    return (
      <p className="cifras dato">
        <span className="cifra manda">{r.cifra?.valor}</span>{' '}
        <span className="dato-que"><Juntos>{r.cifra?.que ?? ''}</Juntos></span>
      </p>
    );
  }
  const golpes = r.golpes;
  const menos = Math.min(golpes.frente, golpes.lado, golpes.detras);
  return (
    <div className="cifras">
      {conRotulo && <p className="golpes-rotulo">Impactos que hacen falta</p>}
      <dl className="golpes">
        {LADOS.map(([lado, texto]) => (
          <div key={lado}>
            <dt>{texto}</dt>
            <dd className={golpes[lado] === menos ? 'cifra manda' : 'cifra'}>{golpes[lado]}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Datos({ r }: { r: Respuesta }) {
  return (
    <ul className="datos">
      <li>{r.precio === null ? <>No cuesta <b>supply</b></> : <>Cuesta <b>{miles(r.precio)} de supply</b></>}</li>
      {r.alcance && <li>{rotuloAlcance(r.alcance)} <b>{juntos(r.alcance)}</b></li>}
    </ul>
  );
}

export function Paro() {
  const [bando, setBando] = useState<Bando>('BLUFOR');
  const [id, setId] = useState('tanque');
  const [tocado, setTocado] = useState(false);

  const amenaza = AMENAZAS.find((a) => a.id === id) ?? AMENAZAS[0];
  const [primera, ...otras] = amenaza.respuestas[bando];
  const unidad = UNIDADES[amenaza.id];
  const pagina = MANUAL.find((m) => m.url === amenaza.mas);

  return (
    <section className="paro" data-herramienta aria-labelledby="paro-titulo">
      <div className="paro-mandos">
        <h2 id="paro-titulo">¿Qué se te viene encima?</h2>
        <div className="amenazas" role="group" aria-labelledby="paro-titulo">
          {AMENAZAS.map((a) => (
            <button key={a.id} type="button" data-amenaza={a.id} aria-pressed={a.id === id} onClick={() => { setId(a.id); setTocado(true); }}>
              {a.nombre}
            </button>
          ))}
        </div>
        <div className="juegas" role="group" aria-labelledby="juegas-con">
          <span id="juegas-con">Juegas con</span>
          {BANDOS.map((b) => (
            <button key={b} type="button" data-bando={b} aria-pressed={b === bando} onClick={() => { setBando(b); setTocado(true); }}>
              <i className="chapa" data-de={b} />
              {b}
            </button>
          ))}
        </div>
      </div>

      <p className="solo-voz" role="status">{tocado && enVozAlta(amenaza.nombre, bando, primera)}</p>

      <div className="paro-respuesta" data-tocado={tocado || undefined} key={`${bando}-${id}`}>
        <article className="primera">
          <div className="paro-amenaza">
            <p className="paro-titular">{juntos(amenaza.titular)}</p>
            <p className="paro-unidades">
              En el juego:{' '}
              {amenaza.unidades.map((u, i) => (
                <span key={u}>{i > 0 && ', '}<b className="juego">{u}</b></span>
              ))}
            </p>
          </div>
          <Image className="unidad" data-de={amenaza.id} src={unidad.src} alt={unidad.alt} sizes="(max-width: 860px) 200px, 720px" quality={85} />
          <div className="nombre">
            <p className="con">Páralo con</p>
            <h3>{primera.con}</h3>
          </div>
          <Cifras r={primera} conRotulo />
          <Datos r={primera} />
          <p className="nota"><Juntos>{primera.nota}</Juntos></p>
        </article>

        <p className="con" id="o-con">O con</p>
        <ul className="otras" aria-labelledby="o-con">
          {otras.map((r) => (
            <li key={r.con}>
              <h3 className="nombre">{r.con}</h3>
              <Cifras r={r} />
              <Datos r={r} />
              <p className="nota"><Juntos>{r.nota}</Juntos></p>
            </li>
          ))}
        </ul>

        {pagina && (
          <p className="paro-mas">
            Está entero en el manual: <Link className="enlace" href={amenaza.mas}>{pagina.titulo}</Link>
          </p>
        )}
      </div>
    </section>
  );
}
