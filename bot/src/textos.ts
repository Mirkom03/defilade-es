/** Nombres y textos que vienen de la gente: son datos, y aquí se dejan inofensivos. */

import type { Miembro, Persona, Interaccion, Usuario } from './tipos';

export function nombreDe(usuario: Usuario, miembro?: Pick<Miembro, 'nick'> | null): string {
  return (miembro?.nick || usuario.global_name || usuario.username).trim() || 'Soldado';
}

export function personaDe(i: Interaccion): Persona | null {
  const usuario = i.member?.user;
  if (!i.member || !usuario) return null;
  return {
    id: usuario.id,
    nombre: nombreDe(usuario, i.member),
    avatar: usuario.avatar ?? null,
    roles: i.member.roles,
    permisos: BigInt(i.member.permissions ?? '0'),
  };
}

/** Para meter un texto ajeno en un mensaje sin que su formato, sus menciones o sus enlaces hagan nada. */
export function escapar(texto: string): string {
  return texto
    .replace(/[\\*_~`|<>[\]()#@]/g, '\\$&')
    .replace(/:\/\//g, ':\u200b//')
    .replace(/\s+/g, ' ');
}

export function recortar(texto: string, maximo: number): string {
  const letras = [...texto];
  return letras.length <= maximo ? texto : `${letras.slice(0, maximo - 1).join('').trimEnd()}…`;
}

/** Minúsculas, sin acentos ni emojis: para comparar nombres de roles y buscar en el manual. */
export function llano(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function lista(trozos: readonly string[]): string {
  if (trozos.length < 2) return trozos.join('');
  return `${trozos.slice(0, -1).join(', ')} y ${trozos.at(-1)}`;
}
