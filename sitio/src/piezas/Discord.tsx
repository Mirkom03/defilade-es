import Image from 'next/image';
import { DISCORD, PORTADA, SITIO } from '@/contenido';
import { LogoDiscord } from '@/componentes/Logos';

export function Discord() {
  return (
    <section className="discord" id="discord" aria-labelledby="discord-titulo">
      <Image
        className="discord-mapa fundida"
        src="/juego/14-snow-battle.jpg"
        alt="Una batalla en la nieve vista desde muy arriba: helicópteros, humo, dos incendios y una columna de tanques"
        width={2560}
        height={1432}
        sizes="(max-width: 860px) 160vw, 100vw"
        quality={85}
      />
      <div className="discord-texto">
        <h2 id="discord-titulo">{DISCORD.titulo}</h2>
        <p>{DISCORD.texto}</p>
        <a className="boton boton-fuego" href={SITIO.invitacion}>
          <LogoDiscord />
          {PORTADA.cta}
        </a>
      </div>
      <dl className="discord-dentro">
        {DISCORD.dentro.map(({ nombre, texto }) => (
          <div key={nombre}>
            <dt>{nombre}</dt>
            <dd>{texto}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
