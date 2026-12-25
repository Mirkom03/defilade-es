import Image from 'next/image';
import Link from 'next/link';
import { MENU, SITIO } from '@/contenido';
import { LogoDiscord } from '@/componentes/Logos';

const paginas = MENU.slice(0, -1);
const discord = MENU[MENU.length - 1];

/** El menú del móvil es un popover del navegador: se abre, se cierra con Escape y devuelve el foco sin una línea de JavaScript. */
export function Cabecera() {
  return (
    <header className="cabecera">
      <Link className="marca" href="/">
        <Image src="/juego/icono.png" alt="" width={40} height={40} loading="eager" />
        {SITIO.nombre}
      </Link>

      <nav className="menu" aria-label="Principal">
        {paginas.map(({ texto, url }) => (
          <Link key={url} href={url}>{texto}</Link>
        ))}
        <Link className="boton boton-linea" href={discord.url}>
          <LogoDiscord />
          {discord.texto}
        </Link>
      </nav>

      <button className="menu-abre" type="button" popoverTarget="menu-movil" data-menu>
        Menú
      </button>
      <nav className="menu-movil" id="menu-movil" popover="auto" aria-label="Menú">
        <button className="menu-cierra" type="button" popoverTarget="menu-movil" popoverTargetAction="hide">
          Cerrar
        </button>
        <ul>
          {MENU.map(({ texto, url }) => (
            <li key={url}><Link href={url}>{texto}</Link></li>
          ))}
        </ul>
        <a className="boton boton-fuego" href={SITIO.invitacion}>
          <LogoDiscord />
          Entrar en el Discord
        </a>
      </nav>
    </header>
  );
}
