// Convierte los ../manual/*.md en src/manual.generado.ts, que es lo que leen /ficha y /duda.
// Lo lanza wrangler solo antes de probar y de desplegar (ver "build" en wrangler.jsonc).
//
//   node scripts/generar-manual.mjs [--de carpeta] [--a fichero.ts]
//
// Formato de cada página: cabecera «clave: valor», y mensajes separados por una línea «===».
// Un bloque empieza en «### NOMBRE · detalle» (es una ficha) o en un párrafo que arranca en
// negrita (es una explicación: vale para /duda, pero no sale en /ficha). Si el mensaje es de una
// sola ficha, sus párrafos en negrita son apartados de ella. Se quedan fuera la letra pequeña («-#»)
// y el mensaje que empieza por «**Para arrancar la charla:**», que pregunta en vez de explicar.
// En una página que se titula como algo del juego («REBELS»), todas las explicaciones hablan de eso.

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const aqui = dirname(fileURLToPath(import.meta.url));
const { values: opciones } = parseArgs({ options: { de: { type: 'string' }, a: { type: 'string' } } });
const origen = resolve(opciones.de ?? join(aqui, '../../manual'));
const destino = resolve(opciones.a ?? join(aqui, '../src/manual.generado.ts'));

const DIRECTIVA = /^(?:portada|imagen|lamina|lámina|etiqueta|titulo|título):/i;
const IMAGEN = /^!\[[^\]]*\]\([^)]*\)\s*$/;
const LETRA_PEQUENA = /^-#\s/;
const CHARLA = /^\*\*Para arrancar la charla/;
const ES_DEL_JUEGO = /^[A-Z0-9][A-Z0-9 -]+$/;

function separarCabecera(texto) {
  const cabecera = {};
  const lineas = texto.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  let i = 0;
  for (; i < lineas.length; i++) {
    const hallado = /^([\p{L}_]+):\s*(.*)$/u.exec(lineas[i]);
    if (!hallado) break;
    cabecera[hallado[1].toLowerCase()] = hallado[2].trim();
  }
  return { cabecera, cuerpo: lineas.slice(i).join('\n') };
}

function bloquesDe(mensaje, tema) {
  const bloques = [];
  const deQue = ES_DEL_JUEGO.test(tema) ? `${tema}: ` : '';
  const deUnaSola = /^###\s/.test(mensaje) && mensaje.match(/^###\s/gm).length === 1;
  let anterior = '';
  for (const linea of mensaje.split('\n')) {
    if (IMAGEN.test(linea) || DIRECTIVA.test(linea) || LETRA_PEQUENA.test(linea)) continue;
    const ficha = /^###\s+(.+)$/.exec(linea);
    const negrita = !deUnaSola && anterior.trim() === '' ? /^\*\*(.+?)\*\*/.exec(linea) : null;
    if (ficha) {
      const [nombre, ...detalle] = ficha[1].split(' · ').map((trozo) => trozo.trim());
      bloques.push({ nombre: nombre.replaceAll('`', ''), detalle: detalle.join(' · '), tema, esFicha: true, lineas: [linea] });
    } else if (negrita) {
      bloques.push({ nombre: deQue + negrita[1].replace(/[.:]$/, ''), detalle: '', tema, esFicha: false, lineas: [linea] });
    } else if (bloques.length) {
      bloques.at(-1).lineas.push(linea);
    } else if (linea.trim()) {
      bloques.push({ nombre: tema, detalle: '', tema, esFicha: false, lineas: [linea] });
    }
    anterior = linea;
  }
  return bloques.map(({ lineas, ...bloque }) => ({ ...bloque, texto: lineas.join('\n').trim() }));
}

const paginas = existsSync(origen) ? readdirSync(origen).filter((nombre) => nombre.endsWith('.md')).sort() : [];
const bloques = paginas.flatMap((nombre) => {
  const { cabecera, cuerpo } = separarCabecera(readFileSync(join(origen, nombre), 'utf8'));
  const tema = cabecera.titulo || cabecera['título'] || nombre.replace(/\.md$/, '');
  const mensajes = cuerpo.split(/^===[ \t]*$/m).map((mensaje) => mensaje.trim());
  return mensajes.filter((mensaje) => !CHARLA.test(mensaje)).flatMap((mensaje) => bloquesDe(mensaje, tema));
});

const modulo = `// Generado por scripts/generar-manual.mjs a partir de ../manual. No se edita a mano.
import type { Bloque } from './manual';

export const BLOQUES: readonly Bloque[] = ${JSON.stringify(bloques, null, 2)};
`;

// Solo se escribe si cambia: `wrangler dev` vigila esta carpeta y, si no, no pararía de recompilar.
if (!existsSync(destino) || readFileSync(destino, 'utf8') !== modulo) writeFileSync(destino, modulo);
const fichas = bloques.filter((bloque) => bloque.esFicha).length;
console.log(`Manual: ${paginas.length} páginas, ${fichas} fichas y ${bloques.length - fichas} explicaciones.`);
