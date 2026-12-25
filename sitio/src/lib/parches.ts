import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PARCHE } from '@/contenido';
import { ancla, bloques, type Bloque } from './md';

export type Parche = {
  slug: string; version: string | null; nombre: string; iso: string; fecha: string; corta: string; original: string; cuerpo: Bloque[];
};

const dia = (iso: string, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('es-ES', { ...o, timeZone: 'Europe/Madrid' }).format(new Date(iso));

/** Los que deja el robot de GitHub en ../parches, del más nuevo al más viejo. */
export function parches(): Parche[] {
  const carpeta = join(/*turbopackIgnore: true*/ process.cwd(), '..', 'parches');
  return readdirSync(carpeta)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(join(carpeta, f), 'utf8')))
    .filter((p) => p.texto_es)
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.gid.localeCompare(a.gid))
    .map((p) => {
      const version = /v(\d+(?:\.\d+)+)/.exec(p.titulo_es)?.[1] ?? null;
      return {
        slug: version ? `v${version.replaceAll('.', '-')}` : ancla(p.titulo_es),
        version,
        nombre: version ? p.titulo_es.replace(/^.*?·\s*/, '') : p.titulo_es,
        iso: p.fecha,
        fecha: dia(p.fecha, { day: 'numeric', month: 'long', year: 'numeric' }),
        corta: dia(p.fecha, { day: 'numeric', month: 'short' }),
        original: p.url,
        cuerpo: bloques(p.texto_es),
      };
    });
}

/** Los cambios de la portada: los escogidos a mano si son de ese parche; si no, los primeros de «Novedades». */
export function destacados(p: Parche): string[] {
  if (p.version === PARCHE.version) return PARCHE.cambios;
  const i = Math.max(0, p.cuerpo.findIndex((b) => b.t === 'h2' && /novedad/i.test(b.texto)));
  return p.cuerpo.slice(i).flatMap((b) => (b.t === 'ul' ? b.items.map((x) => x.texto) : [])).slice(0, 4);
}
