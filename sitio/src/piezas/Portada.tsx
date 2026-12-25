import Image from 'next/image';
import Link from 'next/link';
import { PORTADA, SITIO } from '@/contenido';
import { LogoDiscord } from '@/componentes/Logos';

const [juego, ...idioma] = PORTADA.h1.split(' ');

export function Portada() {
  return (
    <section data-hero className="portada">
      <Image
        className="portada-mapa fundida"
        src="/juego/cartel-nieve.jpg"
        alt="Un campo nevado visto desde arriba: una trinchera entre árboles, dos columnas de tanques que se encuentran y varios vehículos ardiendo en medio"
        width={2880}
        height={930}
        sizes="(max-width: 860px) 150vw, 118vw"
        quality={85}
        preload
        fetchPriority="high"
      />
      <div className="portada-texto">
        <h1>
          <span>{juego} </span>
          <span>{idioma.join(' ')}</span>
        </h1>
        <div className="portada-pie">
          <p>{PORTADA.entradilla}</p>
          <div className="portada-botones">
            <a className="boton boton-fuego" href={SITIO.invitacion}>
              <LogoDiscord />
              {PORTADA.cta}
            </a>
            <Link className="enlace" href="/manual">{PORTADA.cta2}</Link>
          </div>
        </div>
      </div>
    </section>
  );
}
