/** Rangos de «Mi soldado», con los nombres del juego. */

export const BANDOS = ['BLUFOR', 'REDFOR', 'REBELS'] as const;
export type Bando = (typeof BANDOS)[number];

export const EMOJI_BANDO: Record<Bando, string> = { BLUFOR: '🔵', REDFOR: '🔴', REBELS: '🟢' };

const RANGOS: Record<Bando, readonly string[]> = {
  BLUFOR: ['Private', 'Private First Class', 'Corporal', 'Sergeant', 'Staff Sergeant'],
  REDFOR: ['Ryadovoy', 'Yefreytor', 'Mladshiy Serzhant', 'Serzhant', 'Starshiy Serzhant'],
  REBELS: ['Recruit', 'Fighter', 'Hardened', 'Veteran', 'Chief'],
};

/** Puntos con los que se entra en cada rango. */
const PUNTOS_DE_RANGO = [0, 5, 20, 50, 100] as const;

export const PUNTOS_VICTORIA = 3;
export const PUNTOS_DERROTA = 1;

export interface Rango {
  nombre: string;
  /** Nulo si ya es el último. */
  siguiente: { nombre: string; faltan: number } | null;
  /** Avance hacia el siguiente, de 0 a 1. */
  avance: number;
}

export function esBando(valor: string | null | undefined): valor is Bando {
  return BANDOS.includes(valor as Bando);
}

export function rangoDe(bando: Bando, puntos: number): Rango {
  const nombres = RANGOS[bando];
  let nivel = 0;
  while (nivel + 1 < PUNTOS_DE_RANGO.length && puntos >= (PUNTOS_DE_RANGO[nivel + 1] as number)) nivel++;
  const nombre = nombres[nivel] as string;
  const meta = PUNTOS_DE_RANGO[nivel + 1];
  if (meta === undefined) return { nombre, siguiente: null, avance: 1 };
  const base = PUNTOS_DE_RANGO[nivel] as number;
  return {
    nombre,
    siguiente: { nombre: nombres[nivel + 1] as string, faltan: meta - puntos },
    avance: (puntos - base) / (meta - base),
  };
}
