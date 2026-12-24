/** Lo que ve la gente. Funciones sin estado: datos dentro, mensaje fuera. */

import type { Alineado, Equipo, Jugador, Papel, Sala, Soldado } from './base';
import { boton, caja, Color, desplegable, enlace, fila, foto, miniatura, raya, seccion, texto, vista, type Opcion } from './componentes';
import type { Config, Menu, RolElegible } from './config';
import {
  leValeTodo,
  LO_QUE_SALGA,
  MODOS,
  ORDEN,
  ordenarModos,
  pistaDeLoQueSalga,
  pistaDeModo,
  type EnCola,
  type IdModo,
} from './modos';
import { BANDOS, EMOJI_BANDO, PUNTOS_DERROTA, PUNTOS_VICTORIA, rangoDe, type Bando } from './rangos';
import { escapar, lista, recortar } from './textos';
import type { Componente, Persona, Vista } from './tipos';

const EMOJI_EQUIPO: Record<Equipo, string> = { 1: '🔵', 2: '🔴' };
const COLOR_EQUIPO: Record<Equipo, number> = { 1: Color.AZUL, 2: Color.ROJO };

const a = (usuario: string): string => `<@${usuario}>`;
const elCanal = (id: string): string => `<#${id}>`;
const nombres = (gente: readonly { usuario: string }[]): string => lista(gente.map((uno) => a(uno.usuario)));
const hace = (momento: number): string => `<t:${Math.floor(momento / 1000)}:R>`;
const hora = (momento: number): string => `<t:${Math.floor(momento / 1000)}:t>`;

function modosEnTexto(modos: readonly IdModo[]): string {
  return leValeTodo(modos) ? 'lo que salga' : ordenarModos(modos).map((id) => MODOS[id].nombre).join(', ');
}

/** Un mensaje corto que solo ve quien ha tocado algo. */
export function nota(contenido: string): Vista {
  return vista([caja(Color.ARENA, [texto(contenido)])]);
}

// --- Panel de #buscar-partida -----------------------------------------------------------------------

const MAXIMO_EN_PANEL = 8;

export function panel(cfg: Config, cola: readonly EnCola[], salas: readonly { sala: Sala; dentro: number }[]): Vista {
  const renglon = (titulo: string, gente: readonly EnCola[]): string => {
    const visibles = gente.slice(0, MAXIMO_EN_PANEL).map((uno) => `${a(uno.usuario)} ${hace(uno.desde)}`);
    const resto = gente.length - visibles.length;
    return `**${titulo}**: ${visibles.join(', ')}${resto > 0 ? ` y ${resto} más` : ''}`;
  };
  const cualquiera = cola.filter((uno) => leValeTodo(uno.modos));
  const buscando = [
    ...(cualquiera.length ? [renglon('Lo que salga', cualquiera)] : []),
    ...ORDEN.flatMap((id) => {
      const { nombre, min } = MODOS[id];
      const gente = cola.filter((uno) => uno.modos.includes(id));
      const suyos = gente.filter((uno) => !leValeTodo(uno.modos));
      if (!suyos.length) return [];
      // A quien le vale todo también cuenta para completar este modo.
      const faltan = min - gente.length;
      return `${renglon(nombre, suyos)}${min > 2 && faltan > 0 ? ` · ${faltan === 1 ? 'falta 1' : `faltan ${faltan}`}` : ''}`;
    }),
  ];

  const jugando = salas.slice(0, MAXIMO_EN_PANEL).map(({ sala, dentro }) => {
    const canal = `<#${sala.canales[0]}>`;
    if (sala.modo === null) return `${canal} · ${dentro} dentro`;
    const caben = sala.abierta ? MODOS[sala.modo].max - sala.jugadores.length : 0;
    const hueco = caben > 0 ? (caben === 1 ? ', cabe 1 más' : `, caben ${caben} más`) : '';
    return `${canal} · ${sala.jugadores.length} jugando${hueco}`;
  });

  return vista([
    caja(Color.ARENA, [
      foto(cfg.imagenPanel, 'Una batalla de Defilade vista desde arriba'),
      texto(
        '# Buscar partida\nPulsa **Buscar partida** y marca a qué juegas. Cuando haya gente para empezar os abro una sala de voz y os menciono allí.',
      ),
      raya(),
      texto(
        `### Buscando ahora\n${
          buscando.length
            ? `${buscando.join('\n')}\n-# Para jugar con uno de ellos, pulsa **Buscar partida** y el botón **Jugar** que sale a su lado.`
            : 'Ahora mismo no hay nadie. Empieza tú: aviso a los que quieren enterarse.'
        }`,
      ),
      ...(jugando.length ? [texto(`### En partida\n${jugando.join('\n')}`)] : []),
      fila(
        boton('buscar', 'Buscar partida', 'principal', '🎯'),
        boton('sala', 'Abrir sala', 'normal', '🔊'),
        boton('avisos', 'Avisos', 'normal', '🔔'),
        boton('soldado', 'Mi soldado', 'normal', '🎖️'),
      ),
    ]),
  ]);
}

/** Mensaje con mención al rol cuando alguien empieza a buscar y no hay con quién. */
export function avisoDeBusqueda(uno: EnCola, rol: string): Vista {
  return vista(
    [
      caja(Color.ARENA, [
        texto(`<@&${rol}> ${a(uno.usuario)} busca partida: **${modosEnTexto(uno.modos)}**.`),
        fila(boton(`jugar:${uno.usuario}`, `Jugar con ${recortar(uno.nombre, 60)}`, 'principal', '🎯')),
      ]),
    ],
    { roles: [rol] },
  );
}

/** En lo que se queda ese aviso: quien lo vio en el móvil abre Discord y lee qué ha pasado. */
export function avisoTerminado(uno: EnCola, juega: boolean): Vista {
  return vista([
    caja(Color.ARENA, [
      texto(`${a(uno.usuario)} ${juega ? 'ya tiene partida' : 'ya no busca'}. ¿Juegas tú?`),
      fila(boton('buscar', 'Buscar partida', 'normal', '🎯')),
    ]),
  ]);
}

// --- Buscar partida (solo lo ve quien pregunta) ------------------------------------------------------

/** Con más gente que esta, el mensaje no cabe: el resto va en un desplegable. */
const MAXIMO_CON_BOTON = 8;

export function buscar(datos: {
  yo: EnCola | null;
  otros: readonly EnCola[];
  huecos: readonly { modo: IdModo; sala: string }[];
  nota?: string | undefined;
}): Vista {
  const { yo, otros, huecos } = datos;
  const cabecera = yo
    ? `## Buscando: ${modosEnTexto(yo.modos)}\nTe guardo el sitio hasta las ${hora(yo.caduca)}. Cuando haya gente te menciono en la sala, no hace falta que mires esto.`
    : '## ¿A qué juegas?\nMarca todo lo que te valga. En cuanto haya gente os abro sala y te menciono allí.';

  const conBoton = otros.slice(0, MAXIMO_CON_BOTON);
  const resto = otros.slice(MAXIMO_CON_BOTON, MAXIMO_CON_BOTON + 25);
  const nadie = yo ? 'No busca nadie más todavía.' : 'Ahora no busca nadie. Si te apuntas, aviso a los que quieren enterarse.';

  const todo = yo !== null && leValeTodo(yo.modos);
  const opciones: Opcion[] = [
    { valor: LO_QUE_SALGA, nombre: 'Me da igual, lo que salga', detalle: pistaDeLoQueSalga(otros, huecos), marcada: todo },
    ...ORDEN.map((id) => ({
      valor: id,
      nombre: MODOS[id].opcion,
      detalle: pistaDeModo(id, otros, huecos),
      marcada: !todo && (yo?.modos.includes(id) ?? false),
    })),
  ];

  return vista([
    caja(Color.ARENA, [
      ...(datos.nota ? [texto(datos.nota)] : []),
      texto(cabecera),
      fila(desplegable('modos', '¿A qué juegas?', opciones, 1, opciones.length)),
      raya(),
      texto(`### Quién busca ahora\n${otros.length ? '**Jugar** os abre sala ya a los dos, coincidáis en modo o no.' : nadie}`),
      ...conBoton.map((uno) =>
        seccion(`${a(uno.usuario)} · ${modosEnTexto(uno.modos)} · ${hace(uno.desde)}`, boton(`jugar:${uno.usuario}`, 'Jugar', 'verde')),
      ),
      ...(resto.length
        ? [
            fila(
              desplegable(
                'jugar-otro',
                `Jugar con otro (${resto.length} más)`,
                resto.map((uno) => ({ valor: uno.usuario, nombre: uno.nombre, detalle: modosEnTexto(uno.modos) })),
                1,
                1,
              ),
            ),
          ]
        : []),
      ...(yo ? [fila(boton('dejar', 'Dejar de buscar', 'rojo'))] : []),
    ]),
  ]);
}

export function enPartida(cfg: Config, sala: Sala, usuario: string, nueva: boolean, aviso?: string): Vista {
  const modo = sala.modo ? MODOS[sala.modo].nombre : '';
  const companeros = sala.jugadores.filter((uno) => uno.usuario !== usuario);
  const canal = sala.canales[0];
  const donde = canal
    ? `Entra en <#${canal}>: ahí está todo.`
    : 'Discord está tardando en abrir la sala. Lo sigo intentando y te menciono allí.';
  return vista([
    caja(Color.VERDE, [
      ...(aviso ? [texto(aviso)] : []),
      texto(
        `## ${nueva ? '¡Tienes partida!' : 'Ya estás en una partida'}\n**${sala.nombre} · ${modo}**${companeros.length ? ` con ${nombres(companeros)}` : ''}.\n${donde}`,
      ),
      fila(
        ...(canal ? [enlace(`https://discord.com/channels/${cfg.servidor}/${canal}`, 'Ir a la sala')] : []),
        boton(`salir:${sala.id}`, 'Salir de la partida', nueva ? 'normal' : 'rojo'),
      ),
    ]),
  ]);
}

/** Si Discord no deja crear la sala, la gente emparejada tiene que enterarse igual. */
export function sinSala(sala: Sala): Vista {
  const gente = sala.jugadores;
  return vista(
    [
      caja(Color.ROJO, [
        texto(
          `${nombres(gente)}: tenéis partida de **${sala.modo ? MODOS[sala.modo].nombre : ''}**, pero Discord no me ha dejado abrir la sala. Quedad en cualquiera de las fijas.`,
        ),
      ]),
    ],
    { usuarios: gente.map((uno) => uno.usuario) },
  );
}

// --- Mensajes fijos de cada sala ---------------------------------------------------------------------

export function nombreDeCanal(sala: Sala, papel: Papel): string {
  if (papel !== 0) return `${EMOJI_EQUIPO[papel]}┃${recortar(sala.nombre, 70)} · equipo ${papel}`;
  return sala.modo === null ? `🔊┃${recortar(sala.nombre, 90)}` : `🔊┃${sala.nombre} · ${MODOS[sala.modo].nombre}`;
}

export interface EstadoSala {
  sala: Sala;
  /** Quien está en voz en cualquiera de sus salas. */
  dentro: ReadonlySet<string>;
  /** Tiene sentido ofrecer «Separar equipos». */
  separable: boolean;
}

/** Queda abierta alguna sala de equipo: o están separados, o al juntarlos no se pudo traer a todos. */
export function siguenSeparados(sala: Sala): boolean {
  return sala.separada || sala.canales[1] !== undefined || sala.canales[2] !== undefined;
}

/** Cómo se puntúa la sala tal como está: por equipos, todos contra la IA, o de ninguna manera. */
export function tipoDeResultado(sala: Sala): 'equipos' | 'coop' | null {
  if (sala.equipos.length) return 'equipos';
  return sala.modo === 'ia' ? 'coop' : null;
}

export function delEquipo(equipos: readonly Alineado[], equipo: Equipo): Alineado[] {
  return equipos.filter((uno) => uno.equipo === equipo);
}

export function tarjetaComun({ sala, dentro, separable }: EstadoSala): Vista {
  const modo = sala.modo ? MODOS[sala.modo] : null;
  const jugadores = sala.jugadores;
  const separados = siguenSeparados(sala);
  const partes: Componente[] = [texto(`## ${escapar(sala.nombre)}${modo ? ` · ${modo.nombre}` : ''}\n${quienes(sala)}`)];

  // En una sala a mano sin separar, los equipos son los de la última partida: que falte alguien es normal.
  const esperados = modo ? jugadores : sala.separada ? sala.equipos : [];
  const fuera = esperados.filter((uno) => !dentro.has(uno.usuario));
  const huecos = modo && sala.abierta ? modo.max - jugadores.length : 0;
  const estado = [
    fuera.length ? `**Fuera de la sala:** ${nombres(fuera)}` : '',
    modo && huecos > 0
      ? jugadores.length < modo.min
        ? `**${huecos === 1 ? 'Falta 1' : `Faltan ${huecos}`}:** quien busque ${modo.nombre} entra aquí.`
        : `Queda sitio para ${huecos} más: quien busque ${modo.nombre} entra aquí.`
      : '',
    separados
      ? '**Juntar a todos** os trae de vuelta a esta sala.'
      : separable
        ? '**Separar equipos** abre una sala para cada equipo y os lleva a la vuestra.'
        : '',
  ].filter(Boolean);
  if (estado.length) partes.push(texto(estado.join('\n')));

  if (modo && sala.anfitrion && !sala.terminada) {
    partes.push(
      raya(),
      texto(
        `**La monta ${a(sala.anfitrion)}:** ${modo.montar}\nLos demás: MULTIPLAYER y, en el buscador, el nombre de Steam de ${a(sala.anfitrion)}.\n-# Tenéis que llevar todos la misma versión del juego.`,
      ),
    );
  }

  const resultado = textoDeResultado(sala);
  if (resultado) partes.push(raya(), texto(resultado));

  const botones = [
    ...(separados
      ? [boton(`juntar:${sala.id}`, 'Juntar a todos', 'principal', '🔊')]
      : separable
        ? [boton(`separar:${sala.id}`, 'Separar equipos', 'principal', '↔️')]
        : []),
    ...(sala.equipos.length > 2 ? [boton(`equipos:${sala.id}`, 'Cambiar equipos', 'normal', '🎲')] : []),
    ...(modo && !sala.terminada ? [boton(`falta:${sala.id}`, 'Falta alguien', 'normal', '🙋')] : []),
    ...botonesDeResultado(sala),
  ];
  if (sala.propuesta) partes.push(fila(...botonesDeConfirmar(sala)));
  if (botones.length) partes.push(fila(...botones));
  return vista([caja(Color.ARENA, partes)], { usuarios: jugadores.map((uno) => uno.usuario) });
}

function quienes(sala: Sala): string {
  if (sala.equipos.length) {
    const [uno, dos] = [delEquipo(sala.equipos, 1), delEquipo(sala.equipos, 2)];
    if (!siguenSeparados(sala) && uno.length === 1 && dos.length === 1) return `${nombres(uno)} contra ${nombres(dos)}`;
    return ([1, 2] as const)
      .map((equipo) => {
        const canal = sala.canales[equipo];
        const gente = delEquipo(sala.equipos, equipo);
        return `${EMOJI_EQUIPO[equipo]} **Equipo ${equipo}**${canal ? ` en <#${canal}>` : ''}: ${gente.length ? nombres(gente) : 'sin nadie todavía'}`;
      })
      .join('\n');
  }
  if (sala.modo) return `Juntos: ${nombres(sala.jugadores)}`;
  return 'Aquí cabéis todos. **Separar equipos** reparte al azar a los que estéis dentro.';
}

export function tarjetaEquipo({ sala, dentro }: EstadoSala, equipo: Equipo): Vista {
  const gente = delEquipo(sala.equipos, equipo);
  const fuera = gente.filter((uno) => !dentro.has(uno.usuario));
  const comun = sala.canales[0];
  const resultado = textoDeResultado(sala);
  return vista(
    [
      caja(COLOR_EQUIPO[equipo], [
        texto(
          `## ${EMOJI_EQUIPO[equipo]} ${escapar(sala.nombre)} · equipo ${equipo}\n${gente.length ? nombres(gente) : 'Sin nadie todavía.'}${fuera.length ? `\n**Fuera de la sala:** ${nombres(fuera)}` : ''}`,
        ),
        ...(resultado ? [texto(resultado)] : []),
        ...(comun ? [texto(`**Juntar a todos** os devuelve a los dos equipos a <#${comun}>.`)] : []),
        ...(sala.propuesta ? [fila(...botonesDeConfirmar(sala))] : []),
        fila(boton(`juntar:${sala.id}`, 'Juntar a todos', 'principal', '🔊'), ...botonesDeResultado(sala)),
      ]),
    ],
    // A quien ya está en voz lo lleva el bot; el aviso es para los que no.
    { usuarios: fuera.map((uno) => uno.usuario) },
  );
}

/** Quien llega a la sala común cuando los equipos ya están cada uno en la suya. */
export function tuEquipo(uno: Alineado, canal: string): Vista {
  return vista(
    [texto(`${a(uno.usuario)}, los equipos ya están separados. Vas con el **equipo ${uno.equipo}**: <#${canal}>.`)],
    { usuarios: [uno.usuario] },
  );
}

/** Alguien ocupa un hueco de una partida que ya estaba en marcha. */
export function entraEnPartida(sala: Sala, nuevo: Jugador): Vista {
  const equipo = sala.equipos.find((uno) => uno.usuario === nuevo.usuario)?.equipo;
  const canal = equipo && sala.separada ? sala.canales[equipo] : undefined;
  return vista(
    [texto(`${a(nuevo.usuario)} entra en la partida${equipo ? ` con el **equipo ${equipo}**` : ''}${canal ? `: <#${canal}>` : ''}.`)],
    { usuarios: [nuevo.usuario] },
  );
}

export function quienFalta(sala: Sala, ausentes: readonly Jugador[]): Vista {
  return vista([
    caja(Color.ARENA, [
      texto('## ¿Quién no ha venido?\nLibero su hueco y meto a quien esté buscando. Si no hay nadie, la partida se queda abierta.'),
      fila(
        desplegable(
          `falta-quien:${sala.id}`,
          'Elige quién falta',
          ausentes.map((uno) => ({ valor: uno.usuario, nombre: uno.nombre })),
          1,
          1,
        ),
      ),
    ]),
  ]);
}

export function salaPropia(cfg: Config, canal: string, yaEstaba: boolean): Vista {
  return vista([
    caja(Color.VERDE, [
      texto(
        `${yaEstaba ? 'Ya tienes una sala abierta' : 'Tu sala está abierta'}: <#${canal}>\nEntra e invita a quien quieras. Se borra sola cuando os vayáis todos.`,
      ),
      fila(enlace(`https://discord.com/channels/${cfg.servidor}/${canal}`, 'Ir a la sala')),
    ]),
  ]);
}

// --- Resultado -----------------------------------------------------------------------------------------

function botonesDeResultado(sala: Sala): Componente[] {
  if (!tipoDeResultado(sala)) return [];
  if (sala.terminada) return [boton(`revancha:${sala.id}`, 'Revancha', 'verde', '🔁')];
  return [boton(`resultado:${sala.id}`, 'Resultado', 'verde', '🏆')];
}

function botonesDeConfirmar(sala: Sala): Componente[] {
  return [
    boton(`confirma:${sala.id}:${sala.ronda}:si`, 'Sí, es así', 'verde'),
    boton(`confirma:${sala.id}:${sala.ronda}:no`, 'No es así', 'rojo'),
  ];
}

/** «ha ganado el equipo 1», «ha ganado @Fulano» o «habéis ganado», según lo que se juegue. */
function quienHaGanado(coop: boolean, gana: Equipo, equipos: readonly Alineado[]): string {
  if (coop) return gana === 1 ? 'habéis ganado a la IA' : 'ha ganado la IA';
  const ganadores = delEquipo(equipos, gana);
  if (equipos.length === 2 && ganadores.length === 1) return `ha ganado ${nombres(ganadores)}`;
  return `ha ganado el **equipo ${gana}**`;
}

function textoDeResultado(sala: Sala): string | null {
  const coop = tipoDeResultado(sala) === 'coop';
  if (sala.propuesta) {
    const { gana, por, equipos } = sala.propuesta;
    return `${a(por)} dice que ${quienHaGanado(coop, gana, equipos)}. Falta que lo confirme ${quienConfirma(coop, por, equipos)}.`;
  }
  if (sala.resultado) return `🏆 **Resultado:** ${quienHaGanado(coop, sala.resultado.gana, sala.resultado.equipos)}.`;
  return null;
}

/** Los que pueden dar por bueno lo que dice alguien: el otro equipo o, en co-op, cualquier otro. */
export function puedenConfirmar(coop: boolean, por: string, equipos: readonly Alineado[]): Alineado[] {
  const suyo = equipos.find((uno) => uno.usuario === por)?.equipo;
  return equipos.filter((uno) => (coop ? uno.usuario !== por : uno.equipo !== suyo));
}

function quienConfirma(coop: boolean, por: string, equipos: readonly Alineado[]): string {
  if (coop) return 'otro de la partida';
  const otros = puedenConfirmar(false, por, equipos);
  return otros.length === 1 ? nombres(otros) : `alguien del equipo ${otros[0]?.equipo}`;
}

export function quienGana(sala: Sala): Vista {
  const coop = tipoDeResultado(sala) === 'coop';
  const etiqueta = (equipo: Equipo): string => {
    if (coop) return equipo === 1 ? 'Hemos ganado' : 'Hemos perdido';
    const gente = delEquipo(sala.equipos, equipo);
    return sala.equipos.length === 2 && gente[0] ? gente[0].nombre : `Equipo ${equipo}`;
  };
  return vista([
    caja(Color.ARENA, [
      texto(`## ${coop ? '¿Cómo ha ido?' : '¿Quién ha ganado?'}`),
      fila(
        boton(`gana:${sala.id}:1`, etiqueta(1), 'normal', coop ? '🏆' : EMOJI_EQUIPO[1]),
        boton(`gana:${sala.id}:2`, etiqueta(2), 'normal', coop ? '💀' : EMOJI_EQUIPO[2]),
      ),
    ]),
  ]);
}

export function resultadoApuntado(sala: Sala): Vista {
  const coop = tipoDeResultado(sala) === 'coop';
  const { por, equipos } = sala.propuesta ?? { por: '', equipos: [] };
  return nota(`Apuntado. Suma puntos en cuanto lo confirme ${quienConfirma(coop, por, equipos)}.`);
}

export function pideConfirmar(sala: Sala): Vista {
  const coop = tipoDeResultado(sala) === 'coop';
  const { gana, por, equipos } = sala.propuesta ?? { gana: 1 as Equipo, por: '', equipos: [] };
  const otros = puedenConfirmar(coop, por, equipos);
  return vista(
    [
      caja(Color.ARENA, [
        texto(`${nombres(otros)}: ${a(por)} dice que ${quienHaGanado(coop, gana, equipos)}. ¿Es así?`),
        fila(...botonesDeConfirmar(sala)),
      ]),
    ],
    { usuarios: otros.map((uno) => uno.usuario) },
  );
}

export interface Ascenso {
  usuario: string;
  rango: string;
}

export function resultadoConfirmado(coop: boolean, gana: Equipo, equipos: readonly Alineado[], ascensos: readonly Ascenso[]): Vista {
  const ganan = delEquipo(equipos, gana);
  const pierden = equipos.filter((uno) => uno.equipo !== gana);
  const puntos = [
    ganan.length ? `**+${PUNTOS_VICTORIA}** ${nombres(ganan)}` : '',
    pierden.length ? `**+${PUNTOS_DERROTA}** ${nombres(pierden)}` : '',
  ].filter(Boolean);
  return vista([
    caja(Color.VERDE, [
      texto(
        [
          `🏆 Confirmado: ${quienHaGanado(coop, gana, equipos)}.`,
          ...puntos,
          ...ascensos.map((uno) => `⬆️ ${a(uno.usuario)} asciende a **${uno.rango}**`),
        ].join('\n'),
      ),
    ]),
  ]);
}

export function sinAcuerdo(): Vista {
  return nota('No coincidís, así que no cuenta. Cuando lo tengáis claro, pulsad **Resultado** otra vez.');
}

// --- Mi soldado y ranking --------------------------------------------------------------------------------

function avatar(quien: Pick<Persona, 'id' | 'avatar'>): string {
  if (quien.avatar) return `https://cdn.discordapp.com/avatars/${quien.id}/${quien.avatar}.png?size=128`;
  return `https://cdn.discordapp.com/embed/avatars/${(BigInt(quien.id) >> 22n) % 6n}.png`;
}

function filaDeBandos(): Componente {
  return fila(...BANDOS.map((bando) => boton(`bando:${bando}`, bando, 'normal', EMOJI_BANDO[bando])));
}

export function soldado(
  quien: Pick<Persona, 'id' | 'nombre' | 'avatar'>,
  bando: Bando | null,
  historial: Soldado | null,
  esPropio: boolean,
): Vista {
  const puntos = historial?.puntos ?? 0;
  const partes: Componente[] = [];
  const cabecera = `## ${escapar(quien.nombre)}`;
  const cara = miniatura(avatar(quien), `Foto de ${quien.nombre}`);

  if (bando) {
    const rango = rangoDe(bando, puntos);
    const llenas = Math.round(rango.avance * 10);
    const barra = `${'▰'.repeat(llenas)}${'▱'.repeat(10 - llenas)}`;
    const siguiente = rango.siguiente
      ? `${barra} ${rango.siguiente.faltan === 1 ? 'Falta 1 punto' : `Faltan ${rango.siguiente.faltan} puntos`} para **${rango.siguiente.nombre}**`
      : `${barra} Es el rango más alto.`;
    partes.push(seccion(`${cabecera}\n${EMOJI_BANDO[bando]} **${rango.nombre}** de ${bando} · ${puntos} puntos\n${siguiente}`, cara));
  } else {
    partes.push(seccion(`${cabecera}\n${puntos} puntos\n${esPropio ? 'Elige bando para tener rango.' : 'Todavía no ha elegido bando.'}`, cara));
  }

  if (historial?.partidas) {
    const { partidas, victorias, racha, ultima } = historial;
    partes.push(
      texto(
        [
          `**Partidas:** ${partidas}`,
          `**Victorias:** ${victorias}`,
          ...(racha > 1 ? [`**Racha:** ${racha} seguidas`] : []),
          ...(ultima ? [`**Última:** ${hace(ultima)}`] : []),
        ].join(' · '),
      ),
    );
  } else {
    partes.push(texto('Sin partidas confirmadas. Cuentan cuando pulsáis **Resultado** en la sala y lo confirma el otro equipo.'));
  }

  if (esPropio && !bando) partes.push(filaDeBandos());
  return vista([caja(bando === 'BLUFOR' ? Color.AZUL : bando === 'REDFOR' ? Color.ROJO : Color.ARENA, partes)]);
}

export function ranking(mejores: readonly Soldado[]): Vista {
  if (!mejores.length) return nota('Todavía no hay partidas confirmadas. El primero que gane una se pone arriba.');
  const lineas = mejores.map((uno, i) => {
    const rango = uno.bando ? ` · ${EMOJI_BANDO[uno.bando]} ${rangoDe(uno.bando, uno.puntos).nombre}` : '';
    return `${i + 1}. ${a(uno.usuario)}${rango} · **${uno.puntos}** puntos · ${uno.victorias} de ${uno.partidas} ganadas`;
  });
  return vista([caja(Color.ARENA, [texto(`## Ranking\n${lineas.join('\n')}`)])]);
}

// --- Bienvenida y roles ----------------------------------------------------------------------------------

/** El saludo de #general. */
export function bienvenida(usuario: string): Vista {
  return vista(
    [
      caja(Color.ARENA, [
        texto(`👋 ¡Hola, ${a(usuario)}! Elige bando y, cuando quieras jugar, pulsa **Buscar partida**.`),
        fila(
          ...BANDOS.map((bando) => boton(`bando:${bando}`, bando, 'normal', EMOJI_BANDO[bando])),
          boton('buscar', 'Buscar partida', 'principal', '🎯'),
        ),
      ]),
    ],
    { usuarios: [usuario] },
  );
}

const EN_STEAM = 'https://store.steampowered.com/app/5246700/';

/** El mensaje fijo de #bienvenida. */
export function puerta(cfg: Config): Vista {
  const bandos = cfg.roles.bando.flatMap((rol) => (rol.canal ? [elCanal(rol.canal)] : []));
  return vista([
    caja(Color.ARENA, [
      foto(cfg.imagenBienvenida, 'DEFILADE EN ESPAÑOL escrito con tanques, soldados y camiones en el desierto'),
      texto(
        '# Bienvenido\nGente de España y Latinoamérica que juega a Defilade: para echar partidas, resolver dudas y enterarse de cada parche.',
      ),
      raya(),
      texto(
        [
          `🎯 **¿Buscas gente?** Pulsa **Buscar partida** aquí abajo y marca a qué juegas. En cuanto haya gente os abro una sala de voz y os menciono allí. En ${elCanal(cfg.canalPartidas)} se ve quién busca ahora.`,
          `📖 **¿Quieres dejar de perder?** En ${elCanal(cfg.canalForo)} está qué hace cada squad, qué trench cavar y cómo se revienta un tanque. Si falta algo, abre un hilo y pregunta.`,
          `🛠️ **¿Qué ha cambiado?** Cada parche, traducido, en ${elCanal(cfg.canalParches)}.`,
          `⚔️ **¿Con quién vas?** ${bandos.join(' ')}`,
        ].join('\n\n'),
      ),
      raya(),
      texto(
        `🎖️ **Ponte tus roles** en <id:customize>: tu bando y de qué quieres que te avisemos.\n🤝 **Trae a los tuyos:** \`${cfg.invitacion}\``,
      ),
      fila(
        boton('buscar', 'Buscar partida', 'principal', '🎯'),
        boton('roles', 'Elegir roles', 'normal', '🎖️'),
        enlace(`https://discord.com/channels/${cfg.servidor}/${cfg.canalForo}`, 'Manual', '📖'),
        enlace(EN_STEAM, 'Defilade en Steam', '🎮'),
      ),
      texto('-# Comunidad de jugadores, sin relación con RBGames. Imágenes de su kit de prensa.'),
    ]),
  ]);
}

const TITULO_DE_MENU: Record<Menu, { titulo: string; aviso: string }> = {
  bando: { titulo: '**Bando**', aviso: 'Con quién juegas' },
  avisos: { titulo: '**Avisos**', aviso: 'Cuándo te menciono' },
};

export function roles(menus: Readonly<Record<Menu, readonly RolElegible[]>>, lleva: ReadonlySet<string>, aviso?: string): Vista {
  const grupos = (Object.keys(TITULO_DE_MENU) as Menu[]).filter((menu) => menus[menu].length);
  return vista([
    caja(Color.ARENA, [
      ...(aviso ? [texto(aviso), raya()] : []),
      texto('## Tus roles\nMarca los que quieras y desmarca los que no. Se cambian al momento.'),
      ...grupos.flatMap((menu) => [
        texto(TITULO_DE_MENU[menu].titulo),
        fila(
          desplegable(
            `rol:${menu}`,
            TITULO_DE_MENU[menu].aviso,
            menus[menu].map((rol) => ({
              valor: rol.id,
              nombre: rol.nombre,
              detalle: rol.texto,
              emoji: rol.emoji,
              marcada: lleva.has(rol.id),
            })),
            0,
            menus[menu].length,
          ),
        ),
      ]),
    ]),
  ]);
}

// --- Manual ------------------------------------------------------------------------------------------------

export function ficha(contenido: string): Vista {
  return vista([caja(Color.VERDE, [texto(recortar(contenido, 3900))])]);
}

export function duda(pregunta: string, respuesta: string): Vista {
  return vista([
    caja(Color.VERDE, [
      texto(`**${escapar(recortar(pregunta, 300))}**`),
      texto(respuesta),
      texto('-# Contesta una IA que solo lee el manual del servidor. Si algo no cuadra, dilo en el foro.'),
    ]),
  ]);
}
