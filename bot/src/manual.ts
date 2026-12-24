/** Búsqueda en el manual del servidor. Los bloques los genera `scripts/generar-manual.mjs`. */

import { BLOQUES } from './manual.generado';
import { SINONIMOS } from './sinonimos';
import { llano } from './textos';

export interface Bloque {
  /** «RIFLE SQUAD» */
  nombre: string;
  /** Lo que va detrás del nombre en el título: precio, bando… */
  detalle: string;
  /** El bloque entero, con su título, tal como está en el manual. */
  texto: string;
  /** Título de la página del manual de la que sale. */
  tema: string;
  /** Falso en las explicaciones generales: valen para /duda, pero no salen en /ficha. */
  esFicha: boolean;
}

/** Palabras que están en cualquier pregunta y no dicen de qué va. */
const VACIAS = new Set(
  `a al algo alguien algun alguna algunos ante antes aqui asi aun cada como con contra cosa cosas cual cuales cuando
  cuanta cuantas cuanto cuantos cuesta cuestan de deberia debo defilade del desde diferencia donde dos el ella ellos en
  entre era eres es esa ese eso esta estan estar estas este esto estos fue funciona ha hace hacen hacer hago han hay hola ir
  juega juego jugar la las le les lo los mas me mejor merece mi mis mucho muy nada ni no nos o os otra otro para pasa pena
  pero poco por porque pone poner puede pueden puedo que quien quiero saber se sea ser si sin sirve sirven sobre solo son
  soy su sus tal tambien tan te tener tengo ti tiene tienen todo todos tu tus un una uno unos usa usan usar uso va vale ve
  ver vs y ya yo the of and to in`.split(/\s+/),
);

const TERMINACIONES = [
  'iendo', 'ieron', 'ando', 'aron', 'adas', 'ados', 'idas', 'idos', 'amos', 'emos', 'imos', 'ada', 'ado', 'ida', 'ido',
  'ar', 'er', 'ir', 'an', 'en', 'as', 'es', 'os', 'a', 'e', 'o', 's',
];

/** Raíz a ojo: «mato», «matar» y «matan» coinciden, y «trinchera» con «trincheras». Los modelos (T-90) no se tocan. */
function raiz(palabra: string): string {
  if (/\d/.test(palabra)) return palabra;
  const sobra = TERMINACIONES.find((una) => palabra.endsWith(una) && palabra.length - una.length >= 3);
  return sobra ? palabra.slice(0, -sobra.length) : palabra;
}

/** Cada palabra con sus partes: «T-90» son «t», «90» y, todo junto, «t90». Un «6,4» no se junta. */
function trocear(texto: string): { partes: string[]; junto: string }[] {
  return texto.split(/\s+/).flatMap((trozo) => {
    const partes = llano(trozo).split(' ').filter(Boolean);
    return partes.length ? [{ partes, junto: partes.join('') }] : [];
  });
}

function palabras(texto: string): string[] {
  return trocear(texto).flatMap(({ partes, junto }) =>
    (partes.length > 1 && /\p{L}/u.test(junto) ? [...partes, junto] : partes).map(raiz),
  );
}

interface Fichado {
  bloque: Bloque;
  nombre: ReadonlySet<string>;
  tema: ReadonlySet<string>;
  cuerpo: ReadonlyMap<string, number>;
}

let fichados: Fichado[] | null = null;
const enCuantos = new Map<string, number>();

/** El índice se hace una vez, la primera que hace falta. */
function indice(): readonly Fichado[] {
  if (fichados) return fichados;
  fichados = BLOQUES.map((bloque) => {
    const tema = new Set(palabras(bloque.tema));
    const cuerpo = new Map<string, number>();
    for (const una of palabras(bloque.texto)) cuerpo.set(una, (cuerpo.get(una) ?? 0) + 1);
    for (const una of new Set([...cuerpo.keys(), ...tema])) enCuantos.set(una, (enCuantos.get(una) ?? 0) + 1);
    return { bloque, nombre: new Set(palabras(bloque.nombre)), tema, cuerpo };
  });
  return fichados;
}

/** Lo que se busca, con lo que vale cada palabra: las de la pregunta, enteras; las que añaden los sinónimos, según. */
function consulta(pregunta: string, pesoSinonimos: number): { propias: number; pesos: Map<string, number> } {
  const utiles = trocear(pregunta).flatMap(({ partes, junto }) => [...partes, ...(partes.length > 1 ? [junto] : [])]);
  const pesos = new Map(utiles.filter((una) => una.length > 1 && !VACIAS.has(una)).map((una) => [raiz(una), 1]));
  const propias = pesos.size;
  const dichas = new Set(pesos.keys());
  for (const [dicho, enElJuego] of Object.entries(SINONIMOS)) {
    if (!palabras(dicho).every((una) => dichas.has(una))) continue;
    for (const { junto } of trocear(enElJuego)) if (!pesos.has(raiz(junto))) pesos.set(raiz(junto), pesoSinonimos);
  }
  return { propias, pesos };
}

const PESO_NOMBRE = 5;
const PESO_TEMA = 1.2;
/** En una duda manda lo que se ha preguntado; lo que añaden los sinónimos solo ayuda. */
const SINONIMOS_EN_DUDA = 0.35;

/** Los bloques que hablan de lo que se pregunta, el mejor primero. Vacío si no hay ninguno que venga a cuento. */
export function bloquesPara(pregunta: string, cuantos: number, maximoLetras: number, pesoSinonimos = SINONIMOS_EN_DUDA): Bloque[] {
  const { propias, pesos } = consulta(pregunta, pesoSinonimos);
  const total = indice().length;

  const candidatos = indice().flatMap(({ bloque, nombre, tema, cuerpo }) => {
    let nota = 0;
    let aciertos = 0;
    let enElNombre = false;
    for (const [una, peso] of pesos) {
      const veces = cuerpo.get(una) ?? 0;
      if (!veces && !tema.has(una)) continue;
      const conElla = enCuantos.get(una) ?? 1;
      const rareza = Math.log(1 + (total - conElla + 0.5) / (conElla + 0.5));
      aciertos++;
      if (nombre.has(una)) enElNombre = true;
      nota += peso * rareza * (veces / (veces + 1.5) + (nombre.has(una) ? PESO_NOMBRE : 0) + (tema.has(una) ? PESO_TEMA : 0));
    }
    // Una palabra suelta que coincide por casualidad no hace que el bloque responda a la pregunta.
    const viene = enElNombre || aciertos >= 2 || (aciertos === 1 && propias <= 2);
    return viene ? [{ bloque, nota }] : [];
  });

  let letras = 0;
  return candidatos
    .sort((a, b) => b.nota - a.nota)
    .slice(0, cuantos)
    .filter(({ bloque }, i) => {
      letras += bloque.texto.length;
      return i === 0 || letras <= maximoLetras;
    })
    .map(({ bloque }) => bloque);
}

const FICHAS = BLOQUES.filter((bloque) => bloque.esFicha);

/** Dos fichas con el mismo nombre se distinguen por la página de la que salen. */
function rotulo(bloque: Bloque): string {
  const repetido = FICHAS.some((otro) => otro !== bloque && otro.nombre === bloque.nombre);
  return (repetido ? `${bloque.nombre} · ${bloque.tema}` : bloque.nombre).slice(0, 100);
}

/** Para el autocompletado de /ficha: primero lo que empieza por lo escrito, luego lo que lo contiene, luego lo que se parece. */
export function sugerir(escrito: string): { name: string; value: string }[] {
  return parecidas(escrito).map((bloque) => {
    const nombre = rotulo(bloque);
    return { name: (bloque.detalle ? `${nombre} · ${bloque.detalle}` : nombre).slice(0, 100), value: nombre };
  });
}

function parecidas(escrito: string): Bloque[] {
  const texto = llano(escrito);
  if (!texto) return FICHAS.slice(0, 25);
  const fichasPara = (pregunta: string): Bloque[] =>
    bloquesPara(pregunta, 60, Number.POSITIVE_INFINITY, 1).filter((bloque) => bloque.esFicha);
  // Sin espacios ni guiones: «t9», «su35» y «ka 52» también valen.
  const pegado = (cosa: string): string => llano(cosa).replaceAll(' ', '');
  const empiezan = FICHAS.filter((bloque) => pegado(rotulo(bloque)).startsWith(pegado(escrito)));
  const contienen = FICHAS.filter((bloque) => pegado(rotulo(bloque)).includes(pegado(escrito)));
  // A medio escribir, «trinch» ya tiene que sacar las TRENCH.
  const porSinonimo = Object.entries(SINONIMOS)
    .filter(([dicho]) => texto.length > 2 && llano(dicho).startsWith(texto))
    .flatMap(([dicho]) => fichasPara(dicho));
  return [...new Set([...empiezan, ...contienen, ...porSinonimo, ...fichasPara(escrito)])].slice(0, 25);
}

/** La ficha que se ha pedido, aunque no se haya elegido de la lista. */
export function buscarFicha(escrito: string): Bloque | null {
  if (!llano(escrito)) return null;
  return FICHAS.find((bloque) => llano(rotulo(bloque)) === llano(escrito)) ?? parecidas(escrito)[0] ?? null;
}
