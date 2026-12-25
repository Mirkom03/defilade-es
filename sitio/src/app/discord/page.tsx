import { DISCORD, PORTADA, SITIO } from '@/contenido';
import { LogoDiscord } from '@/componentes/Logos';
import { JUEGO, meta, migas, ORGANIZACION } from '@/lib/sitio';
import { Datos, Marco, Seguir, Titular } from '@/piezas/Pagina';

export const metadata = meta('/discord', 'Discord de Defilade en español: España y Latinoamérica',
  'El Discord de Defilade en español, para gente de España y Latinoamérica: buscar partida, salas de voz, dudas del juego y los parches traducidos.');

const PREGUNTAS = [
  { p: '¿Hay un Discord de Defilade en español?', r: 'Sí: Defilade en Español, para jugadores de España y Latinoamérica. Se entra con el enlace de esta página y es gratis.' },
  { p: '¿Es el Discord oficial del juego?', r: 'No. Lo lleva gente que juega, sin relación con RBGames. El oficial está en inglés.' },
  { p: '¿Cómo se busca partida?', r: 'En el canal buscar-partida eliges a qué quieres jugar y sales en la lista, con el canal de voz en el que estás. Cuando hay gente bastante, el bot abre una sala de voz y os menciona.' },
  { p: '¿Puedo entrar si acabo de empezar?', r: 'Sí. Hay un canal de manual y dudas donde preguntar lo que no entiendas.' },
];

export default function PaginaDiscord() {
  return (
    <Marco>
      <Datos de={[
        ORGANIZACION, JUEGO,
        { '@type': 'FAQPage', mainEntity: PREGUNTAS.map(({ p, r }) => ({ '@type': 'Question', name: p, acceptedAnswer: { '@type': 'Answer', text: r } })) },
        migas([['Discord', '/discord']]),
      ]} />
      <Titular h1="El Discord de Defilade en español" foto={{ src: '/juego/14-snow-battle.jpg', alt: 'Una batalla en la nieve vista desde muy arriba, con helicópteros y una columna de tanques' }}>
        <p>Para jugar con gente de España y Latinoamérica. Acaba de abrir y somos pocos: entra y trae a los tuyos.</p>
        <a className="boton boton-fuego" href={SITIO.invitacion}><LogoDiscord />{PORTADA.cta}</a>
      </Titular>
      <dl className="discord-dentro discord-pagina">
        {DISCORD.dentro.map(({ nombre, texto }) => <div key={nombre}><dt>{nombre}</dt><dd>{texto}</dd></div>)}
      </dl>
      <section className="preguntas" aria-labelledby="preguntas-titulo">
        <h2 id="preguntas-titulo">Antes de entrar</h2>
        {PREGUNTAS.map(({ p, r }) => <div key={p}><h3>{p}</h3><p>{r}</p></div>)}
      </section>
      <Seguir enlaces={[{ texto: 'El manual de Defilade', url: '/manual' }, { texto: 'Parches en español', url: '/parches' }]} />
    </Marco>
  );
}
