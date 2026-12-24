/** Modos de juego y reglas de emparejado. Sin estado: solo cuentas. */

export type IdModo = '1v1' | '2v2' | '3v3' | 'ia' | 'frontlines' | 'sandbox';

export interface Modo {
  id: IdModo;
  /** Como sale en el desplegable. */
  opcion: string;
  /** Como sale en frases, en el panel y en el nombre de la sala. */
  nombre: string;
  min: number;
  max: number;
  /** Se juega unos contra otros, así que se sortean equipos. */
  enfrentados: boolean;
  /** Qué pulsa quien monta la partida. */
  montar: string;
}

const HOST = 'MULTIPLAYER → HOST A GAME';
/** El modo se propone, no se impone: quien busca un 2v2 no ha dicho a qué. */
const A_ELEGIR = `${HOST} y elegid modo (lo normal es Skirmish RTS)`;

export const MODOS: Record<IdModo, Modo> = {
  '1v1': {
    id: '1v1',
    opcion: '1v1',
    nombre: '1v1',
    min: 2,
    max: 2,
    enfrentados: true,
    montar: `${A_ELEGIR}.`,
  },
  '2v2': {
    id: '2v2',
    opcion: '2v2',
    nombre: '2v2',
    min: 4,
    max: 4,
    enfrentados: true,
    montar: `${A_ELEGIR}.`,
  },
  '3v3': {
    id: '3v3',
    opcion: '3v3',
    nombre: '3v3',
    min: 6,
    max: 6,
    enfrentados: true,
    montar: `${A_ELEGIR}, en un mapa con sitio para seis.`,
  },
  ia: {
    id: 'ia',
    opcion: 'Contra la IA · co-op de 2 a 3',
    nombre: 'CO-OP',
    min: 2,
    max: 3,
    enfrentados: false,
    montar: `${A_ELEGIR}. Poneos todos en el mismo bando (CO-OP) y meted bots en el otro.`,
  },
  frontlines: {
    id: 'frontlines',
    opcion: 'Frontlines · de 2 a 4',
    nombre: 'Frontlines',
    min: 2,
    max: 4,
    enfrentados: true,
    montar: `${HOST} → FRONTLINES.`,
  },
  sandbox: {
    id: 'sandbox',
    opcion: 'Sandbox u otro · de 2 a 6',
    nombre: 'Sandbox',
    min: 2,
    max: 6,
    enfrentados: false,
    montar: `${HOST} → SANDBOX, o el modo en el que quedéis.`,
  },
};

export const ORDEN: readonly IdModo[] = ['1v1', '2v2', '3v3', 'ia', 'frontlines', 'sandbox'];

export function esModo(valor: string): valor is IdModo {
  return Object.hasOwn(MODOS, valor);
}

/** Los modos en el orden del desplegable, sin repetidos ni inventos. */
export function ordenarModos(valores: readonly string[]): IdModo[] {
  return ORDEN.filter((id) => valores.includes(id));
}

/** «Me da igual, lo que salga»: la primera opción del desplegable. */
export const LO_QUE_SALGA = 'todo';

/** Lo marcado en el desplegable. «Me da igual» apunta a todos los modos, y manda sobre lo demás que se marque. */
export function modosElegidos(valores: readonly string[]): IdModo[] {
  return valores.includes(LO_QUE_SALGA) ? [...ORDEN] : ordenarModos(valores);
}

export function leValeTodo(modos: readonly IdModo[]): boolean {
  return ORDEN.every((id) => modos.includes(id));
}

export interface EnCola {
  usuario: string;
  nombre: string;
  modos: IdModo[];
  desde: number;
  caduca: number;
  /** Mensaje con la mención al rol, si esta búsqueda tiene uno. */
  aviso: string | null;
}

export interface Emparejado {
  modo: IdModo;
  jugadores: EnCola[];
}

/**
 * Entre los modos que ya se completan gana el que hace jugar a más gente. A igualdad, el que
 * tenga a quien más lleva esperando. Dentro del modo entran los que más esperan.
 * `cola` llega ordenada por antigüedad.
 */
export function elegirEmparejado(cola: readonly EnCola[]): Emparejado | null {
  let mejor: Emparejado | null = null;
  for (const id of ORDEN) {
    const jugadores = cola.filter((uno) => uno.modos.includes(id)).slice(0, MODOS[id].max);
    if (jugadores.length < MODOS[id].min) continue;
    const masGente = jugadores.length - (mejor?.jugadores.length ?? 0);
    const masEspera = (mejor?.jugadores[0]?.desde ?? 0) - (jugadores[0]?.desde ?? 0);
    if (masGente > 0 || (masGente === 0 && masEspera > 0)) mejor = { modo: id, jugadores };
  }
  return mejor;
}

/** Modo de un reto directo entre dos: el primero que se pueda jugar siendo dos. */
export function modoParaDos(modos: readonly IdModo[]): IdModo {
  const enOrden = ordenarModos(modos);
  return enOrden.find((id) => MODOS[id].min <= 2) ?? enOrden[0] ?? '1v1';
}

export interface Hueco {
  modo: IdModo;
  sala: string;
}

/** La línea pequeña de cada opción del desplegable: quién hay y qué falta, contándote a ti. */
export function pistaDeModo(id: IdModo, otros: readonly EnCola[], huecos: readonly Hueco[]): string {
  const modo = MODOS[id];
  const hueco = huecos.find((uno) => uno.modo === id);
  if (hueco) return `Hay sitio en ${hueco.sala}: entras ya`;

  const buscando = otros.filter((uno) => uno.modos.includes(id));
  const primero = buscando[0];
  if (!primero) {
    return modo.min === modo.max ? `Ahora no hay nadie. Hacen falta ${modo.min}` : 'Ahora no hay nadie. Con dos ya se empieza';
  }

  const quien = estanBuscando(primero, buscando.length - 1);
  const faltan = modo.min - buscando.length - 1;
  if (faltan <= 0) return `${quien}: empezáis ya`;
  return `${quien}. ${faltan === 1 ? 'Falta 1' : `Faltan ${faltan}`} contigo dentro`;
}

/** La línea pequeña de «Me da igual»: con quién se empieza ya, si hay con quién. */
export function pistaDeLoQueSalga(otros: readonly EnCola[], huecos: readonly Hueco[]): string {
  const yo: EnCola = { usuario: '', nombre: '', modos: [...ORDEN], desde: Number.MAX_SAFE_INTEGER, caduca: 0, aviso: null };
  const [primero, ...resto] = elegirEmparejado([...otros, yo])?.jugadores.filter((uno) => uno !== yo) ?? [];
  if (primero) return `${estanBuscando(primero, resto.length)}: empezáis ya`;
  if (huecos[0]) return `Hay sitio en ${huecos[0].sala}: entras ya`;
  return 'Te apunto a todos los modos: es lo que antes encuentra partida';
}

function estanBuscando(primero: EnCola, resto: number): string {
  return resto > 0 ? `${primero.nombre} y ${resto} más están buscando` : `${primero.nombre} está buscando`;
}

/**
 * Reparte al azar en dos equipos lo más igualados posible. Devuelve el equipo (1 o 2) de cada
 * puesto. Con `actual`, evita devolver el mismo reparto si existe otro.
 */
export function sortear(cuantos: number, actual?: readonly number[]): number[] {
  const mitad = Math.ceil(cuantos / 2);
  let reparto: number[] = [];
  for (let intento = 0; intento < 12; intento++) {
    const orden = Array.from({ length: cuantos }, (_, i) => i);
    for (let i = orden.length - 1; i > 0; i--) {
      const j = azar(i + 1);
      [orden[i], orden[j]] = [orden[j] as number, orden[i] as number];
    }
    reparto = new Array<number>(cuantos).fill(2);
    for (const puesto of orden.slice(0, mitad)) reparto[puesto] = 1;
    if (!actual || !mismosEquipos(reparto, actual)) break;
  }
  return reparto;
}

/** Mismo reparto aunque los equipos cambien de número: A y B contra C y D es C y D contra A y B. */
function mismosEquipos(a: readonly number[], b: readonly number[]): boolean {
  const iguales = a.every((equipo, i) => equipo === b[i]);
  const cruzados = a.every((equipo, i) => equipo !== b[i]);
  return iguales || cruzados;
}

function azar(tope: number): number {
  return (crypto.getRandomValues(new Uint32Array(1))[0] as number) % tope;
}

const NOMBRES_DE_SALA = [
  'Alfa', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf', 'Hotel', 'India', 'Juliett', 'Kilo', 'Lima', 'Mike',
  'November', 'Oscar', 'Papa', 'Quebec', 'Romeo', 'Sierra', 'Tango', 'Uniform', 'Victor', 'Whiskey', 'X-ray', 'Yankee',
  'Zulu',
];

export function nombreLibre(enUso: ReadonlySet<string>): string {
  for (let vuelta = 1; ; vuelta++) {
    for (const base of NOMBRES_DE_SALA) {
      const nombre = vuelta === 1 ? base : `${base} ${vuelta}`;
      if (!enUso.has(nombre)) return nombre;
    }
  }
}
