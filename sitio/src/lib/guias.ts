import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bloques, type Bloque } from './md';

export type Guia = { slug: string; fichero: string; corto: string; titulo: string; descripcion: string; foto: string; alt: string };

export const GUIAS: Guia[] = [
  { slug: 'tanques', fichero: 'como-matar-un-tanque', corto: 'Cómo matar un tanque', titulo: 'Cómo matar un tanque en Defilade',
    descripcion: 'De frente hacen falta cuatro cohetes; por detrás, dos. La emboscada con AT TEAM paso a paso y por qué tu ATGM TEAM no dispara.',
    foto: '08-tank-and-infantry', alt: 'Un tanque avanza por la nieve con soldados detrás' },
  { slug: 'squads', fichero: 'squads', corto: 'Qué hace cada squad', titulo: 'Los squads de Defilade, uno a uno',
    descripcion: 'Qué hace cada squad de Defilade, cuánto cuesta, a qué distancia rinde y cuándo no comprarlo: RIFLE SQUAD, MG TEAM, AT TEAM y los demás.',
    foto: '02-town-assault', alt: 'Soldados asaltan un pueblo entre humo' },
  { slug: 'trenches', fichero: 'trenches', corto: 'Trenches: 8 formas y 5 tipos', titulo: 'Trincheras en Defilade: las 8 formas y los 5 tipos',
    descripcion: 'Qué trench cavar en cada sitio de Defilade: ZIG-ZAG, SNAKE, BAYS y las demás, con ventajas y pegas. Cómo se cavan y cómo se asaltan.',
    foto: '07-snow-trench', alt: 'Una trench en zigzag cavada en la nieve, con soldados dentro' },
  { slug: 'defences', fichero: 'defences', corto: 'Defences: qué frena a quién', titulo: 'Las defensas de Defilade: qué frena a quién',
    descripcion: 'WIRE, MINES, TANK TRAPS, BUNKER y el resto de defences de Defilade: cuánto cuestan, qué aguantan y en qué orden ponerlas.',
    foto: 'defences', alt: 'Obstáculos antitanque delante de una trench' },
  { slug: 'aire-y-artillery', fichero: 'drones-helicopteros-y-artillery', corto: 'Drones, helicópteros y artillery', titulo: 'Cómo parar drones, helicópteros y artillery en Defilade',
    descripcion: 'Con qué se para cada dron, helicóptero, avión y artillery de Defilade, y qué hacer cuando ya lo tienes encima.',
    foto: '12-hind-under-fire', alt: 'Un HIND vuela sobre la nieve mientras le disparan' },
  { slug: 'supply-y-tickets', fichero: 'supply-y-tickets', corto: 'Supply, men y tickets', titulo: 'Supply, men y tickets en Defilade: en qué gastar',
    descripcion: 'En qué gastar los primeros minutos de una partida de Defilade, qué da cada edificio y por qué se pierden tickets sin que te maten a nadie.',
    foto: '09-river', alt: 'Un río helado con un puente y vehículos cruzando' },
  { slug: 'vehicles', fichero: 'vehicles', corto: 'Vehicles, uno por uno', titulo: 'Los vehículos de Defilade, uno por uno',
    descripcion: 'Todos los vehículos de Defilade: qué hace cada uno, cuánto cuesta, cuánto aguanta y cuándo no comprarlo. Tanques, blindados y helicópteros.',
    foto: '14-snow-battle', alt: 'Una columna de tanques en una batalla en la nieve vista desde arriba' },
  { slug: 'ordenes', fichero: 'ordenes', corto: 'Órdenes: por qué no te hacen caso', titulo: 'Órdenes y teclas de Defilade: por qué no te hacen caso',
    descripcion: 'Qué significa cada aviso de la ficha de un squad en Defilade (PINNED, OUTGUNNED, NO LINE…) y las teclas que cambian una partida.',
    foto: '16-big-battle', alt: 'Una batalla grande en la nieve, con humo y vehículos' },
];

export type GuiaBando = { slug: string; nombre: 'BLUFOR' | 'REDFOR' | 'REBELS'; titulo: string; descripcion: string };
export const GUIAS_BANDO: GuiaBando[] = [
  { slug: 'blufor', nombre: 'BLUFOR', titulo: 'BLUFOR en Defilade: a favor, en contra y cómo se juega',
    descripcion: 'Cómo se juega con BLUFOR en Defilade: el tanque más barato, el FLAKPANZER y el M119 a 520 m, pero menos gente que nadie.' },
  { slug: 'redfor', nombre: 'REDFOR', titulo: 'REDFOR en Defilade: a favor, en contra y cómo se juega',
    descripcion: 'Cómo se juega con REDFOR en Defilade: GRAD, TOS-1A y KUB para machacar desde lejos, y qué hacer con sus puntos flojos.' },
  { slug: 'rebels', nombre: 'REBELS', titulo: 'REBELS en Defilade: a favor, en contra y cómo se juega',
    descripcion: 'Cómo se juega con REBELS en Defilade: el doble de infantería por el mismo dinero, tunnels, IED y AMBUSH.' },
];

export const leer = (fichero: string): Bloque[] =>
  bloques(readFileSync(join(/*turbopackIgnore: true*/ process.cwd(), '..', 'guia', `${fichero}.md`), 'utf8'));

export type Unidad = { nombre: string; precio: string; url: string; de: string };
/** Todas las fichas con precio, para la tabla de /manual. Sale del texto: si cambia el manual, cambia sola. */
export const unidades = (): Unidad[] =>
  GUIAS.flatMap((g) =>
    leer(g.fichero).flatMap((b) =>
      b.t === 'ficha' && /^\d/.test(b.datos[0] ?? '') ? [{ nombre: b.nombre, precio: b.datos[0], url: `/manual/${g.slug}#${b.id}`, de: g.corto }] : [],
    ),
  );
