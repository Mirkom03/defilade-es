import Image, { type StaticImageData } from 'next/image';
import Link from 'next/link';
import { BANDOS, FICHAS_BANDO, type Bando } from '@/contenido';
import { Juntos } from './Juntos';
import tunnel from '@/unidades/tunnel.webp';

const FOTOS: Record<Bando, { src?: StaticImageData; ancho: number; alto: number; alt: string }> = {
  BLUFOR: { ancho: 1600, alto: 900, alt: 'Seis blindados de cañón largo apoyados en la arena, disparando hacia arriba' },
  REDFOR: { ancho: 1600, alto: 557, alt: 'Dos helicópteros parados en el aire sobre unas ruinas, con las cuerdas echadas' },
  REBELS: { ancho: 1600, alto: 900, src: tunnel, alt: 'Una red de tunnels a medio cavar vista desde arriba: pasillos de madera que se cruzan, una sala grande y rombos verdes donde falta por cavar' },
};

function Lista({ rotulo, cosas }: { rotulo: string; cosas: string[] }) {
  return (
    <div className="bando-celda">
      <h4>{rotulo}</h4>
      <ul>{cosas.map((c) => <li key={c}><Juntos>{c}</Juntos></li>)}</ul>
    </div>
  );
}

export function Bandos() {
  return (
    <section className="bandos" aria-labelledby="bandos-titulo">
      <div className="bandos-tabla">
        <h2 id="bandos-titulo">Los tres bandos</h2>
        <div className="bandos-rotulos" aria-hidden="true">
          <span>A favor</span>
          <span>En contra</span>
          <span>Cómo se juega</span>
        </div>
        {BANDOS.map((b) => {
          const f = FICHAS_BANDO[b];
          return (
            <article key={b} data-de={b}>
              <div className="bando-foto">
                <Image src={FOTOS[b].src ?? f.foto} alt={FOTOS[b].alt} width={FOTOS[b].ancho} height={FOTOS[b].alto} sizes="(max-width: 860px) 130vw, 100vw" quality={85} />
              </div>
              <h3>{b}</h3>
              <p className="bando-resumen"><Juntos>{f.resumen}</Juntos></p>
              <Lista rotulo="A favor" cosas={f.favor} />
              <Lista rotulo="En contra" cosas={f.contra} />
              <div className="bando-celda">
                <h4>Cómo se juega</h4>
                <p><Juntos>{f.pide}</Juntos></p>
              </div>
              <p className="bando-mas"><Link className="enlace" href={f.url}>Todo sobre {b}</Link></p>
            </article>
          );
        })}
      </div>
    </section>
  );
}
