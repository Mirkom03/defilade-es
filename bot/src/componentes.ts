/** Piezas de los mensajes de Discord (Components V2) y su paso al formato que pide la API. */

import { Marca, type Componente, type Mensaje, type Vista } from './tipos';

export const Color = { ARENA: 0xc8a24b, AZUL: 0x3b82f6, ROJO: 0xdc2626, VERDE: 0x5f7a3a } as const;

const Estilo = { principal: 1, normal: 2, verde: 3, rojo: 4 } as const;

export function texto(contenido: string): Componente {
  return { type: 10, content: contenido };
}

export function caja(color: number, hijos: Componente[]): Componente {
  return { type: 17, accent_color: color, components: hijos };
}

export function fila(...hijos: Componente[]): Componente {
  return { type: 1, components: hijos };
}

export function raya(): Componente {
  return { type: 14, divider: true, spacing: 1 };
}

export function foto(url: string, descripcion: string): Componente {
  return { type: 12, items: [{ media: { url }, description: descripcion }] };
}

/** Un texto con algo a su derecha: un botón o una miniatura. */
export function seccion(contenido: string, alLado: Componente): Componente {
  return { type: 9, components: [texto(contenido)], accessory: alLado };
}

export function miniatura(url: string, descripcion: string): Componente {
  return { type: 11, media: { url }, description: descripcion };
}

export function boton(id: string, etiqueta: string, estilo: keyof typeof Estilo = 'normal', emoji?: string): Componente {
  return {
    type: 2,
    style: Estilo[estilo],
    custom_id: id,
    label: cortar(etiqueta, 80),
    ...(emoji ? { emoji: { name: emoji } } : {}),
  };
}

export function enlace(url: string, etiqueta: string, emoji?: string): Componente {
  return { type: 2, style: 5, url, label: cortar(etiqueta, 80), ...(emoji ? { emoji: { name: emoji } } : {}) };
}

export interface Opcion {
  valor: string;
  nombre: string;
  detalle?: string | undefined;
  emoji?: string | undefined;
  marcada?: boolean;
}

export function desplegable(id: string, aviso: string, opciones: readonly Opcion[], minimo: number, maximo: number): Componente {
  return {
    type: 3,
    custom_id: id,
    placeholder: cortar(aviso, 150),
    min_values: minimo,
    max_values: Math.min(maximo, opciones.length),
    options: opciones.map((una) => ({
      value: una.valor,
      label: cortar(una.nombre, 100),
      ...(una.detalle ? { description: cortar(una.detalle, 100) } : {}),
      ...(una.emoji ? { emoji: { name: una.emoji } } : {}),
      ...(una.marcada ? { default: true } : {}),
    })),
  };
}

export function vista(componentes: Componente[], avisa: { usuarios?: readonly string[]; roles?: readonly string[] } = {}): Vista {
  return { componentes, avisa: { usuarios: [...new Set(avisa.usuarios ?? [])], roles: [...new Set(avisa.roles ?? [])] } };
}

/** Discord cuenta como mucho 100 personas en `allowed_mentions`. */
const MAXIMO_MENCIONES = 100;

export function paraPublicar(una: Vista, privado = false): Mensaje {
  return {
    flags: Marca.COMPONENTES_V2 | (privado ? Marca.EFIMERO : 0),
    components: una.componentes,
    allowed_mentions: { parse: [], users: una.avisa.usuarios.slice(0, MAXIMO_MENCIONES), roles: una.avisa.roles },
  };
}

/** Ni suena ni menciona a nadie: es el mismo mensaje de antes, puesto otra vez. */
export function paraRelevar(una: Vista): Mensaje {
  return {
    flags: Marca.COMPONENTES_V2 | Marca.CALLADO,
    components: una.componentes,
    allowed_mentions: { parse: [], users: [], roles: [] },
  };
}

/** Al editar no salta ningún aviso; se listan los mencionados para que Discord sepa pintar sus nombres. */
export function paraEditar(una: Vista): Mensaje {
  return {
    flags: Marca.COMPONENTES_V2,
    components: una.componentes,
    allowed_mentions: { parse: [], users: mencionados(una).slice(0, MAXIMO_MENCIONES), roles: [] },
  };
}

export function mencionados(una: Vista): string[] {
  return [...new Set([...JSON.stringify(una.componentes).matchAll(/<@(\d+)>/g)].map((hallado) => hallado[1] as string))];
}

function cortar(contenido: string, maximo: number): string {
  return contenido.length <= maximo ? contenido : `${contenido.slice(0, maximo - 1)}…`;
}
