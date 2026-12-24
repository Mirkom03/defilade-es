// /ficha y /duda con el manual de verdad (../manual), el que se lee en Discord. Las reglas de búsqueda se prueban
// en 5-gente con páginas inventadas; aquí, que cada ficha publicada salga entera y se encuentre.

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { montar, textoDe } from './entorno.mjs';

const BOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MANUAL = join(BOT, '../manual');

let e;
let sim;
let fichas;
before(async () => {
  e = await montar('manual', { manual: MANUAL, vars: { DUDAS_DIA: '1000', DUDAS_HORA: '1000' } });
  sim = e.sim;
  await e.preparado();
  fichas = e.bloques.filter((bloque) => bloque.esFicha);
});
after(() => e?.cerrar());

test('cada ficha se ofrece al escribir su nombre y sale entera', async (t) => {
  if (!fichas.length) return t.skip('no hay manual');
  const ana = sim.persona('Ana');
  const mirar = async ({ nombre, tema, texto }) => {
    const opciones = (await e.autocompletar(ana, 'ficha', 'nombre', nombre)).map((una) => una.value);
    // Si dos páginas tienen una ficha con el mismo nombre, se distinguen por el título de la página.
    const suya = opciones.find((una) => una === nombre) ?? opciones.find((una) => una === `${nombre} · ${tema}`.slice(0, 100));
    assert.ok(suya, `«${nombre}» no sale entre ${opciones.join(', ')}`);
    const { original } = await e.comando(ana, 'ficha', { nombre: suya });
    assert.equal(textoDe(original), texto, `la ficha de ${nombre} no sale tal cual`);
    assert.equal(original.flags & 64, 0, 'la ve todo el canal');
  };
  // De cuatro en cuatro: todas de golpe harían cola y no se sabría lo que tarda cada una.
  for (let i = 0; i < fichas.length; i += 4) await Promise.all(fichas.slice(i, i + 4).map(mirar));
});

test('en español también se encuentran', async (t) => {
  if (!fichas.length) return t.skip('no hay manual');
  const ana = sim.persona('Ana');
  const casos = {
    ametralladora: 'MG TEAM', francotirador: 'SNIPER PAIR', mortero: 'MORTAR SECTION', búnker: 'BUNKER', minas: 'MINES',
    túnel: 'TUNNEL', puente: 'BRIDGE TANK', camión: 'SUPPLY LORRY', médico: 'MEDIC TENT', zigzag: 'ZIG-ZAG', t90: 'T-90',
  };
  for (const [escrito, nombre] of Object.entries(casos)) {
    const opciones = (await e.autocompletar(ana, 'ficha', 'nombre', escrito)).map((una) => una.value).slice(0, 5);
    assert.ok(opciones.some((una) => una.startsWith(nombre)), `«${escrito}» da ${opciones.join(', ') || 'nada'}`);
  }
});

test('/duda le pasa a la IA la ficha o el bando por el que se pregunta', async (t) => {
  if (!fichas.length) return t.skip('no hay manual');
  sim.ia.responder = () => 'Vale.';
  const casos = {
    '¿Cuánto cuesta una ametralladora?': '### MG TEAM',
    '¿Merece la pena el sniper?': '### SNIPER PAIR',
    '¿Cómo construyo un puente?': '### BRIDGE TANK',
    '¿Sirven las minas contra tanques?': '### MINES',
    '¿Cuánta vida tiene un búnker?': '### BUNKER',
    '¿Cómo defiendo una bandera?': '### RING',
    '¿Qué hace el recon team?': '### RECON TEAM',
    '¿Cuánto alcance tiene el mortero?': '### MORTAR SECTION',
    '¿Dónde van los camiones de suministro?': '### SUPPLY LORRY',
    '¿Cómo destruyo un tunnel?': '### C4 CHARGE',
    '¿Cómo se pone una IED?': '### IED',
    '¿Cómo paro los drones?': '### FPV DRONE',
    '¿Qué ventajas tiene BLUFOR?': '[BLUFOR]\n**✅',
    '¿Qué puntos débiles tiene BLUFOR?': '[BLUFOR]\n**❌',
    '¿Qué ventajas tiene REDFOR?': '[REDFOR]\n**✅',
    '¿Qué puntos débiles tiene REDFOR?': '[REDFOR]\n**❌',
    '¿Qué ventajas tienen los rebeldes?': '[REBELS]\n**✅',
    '¿Qué puntos débiles tienen los rebeldes?': '[REBELS]\n**❌',
  };
  for (const [pregunta, esperado] of Object.entries(casos)) {
    const { original } = await e.comando(sim.persona('Ana'), 'duda', { pregunta });
    assert.match(textoDe(original), /Vale\./, pregunta);
    const { content } = sim.ia.pedidos.at(-1).entrada.messages[1];
    assert.ok(content.includes(esperado), `«${pregunta}» no lleva ${esperado}`);
    assert.ok(content.length < 10_000, `«${pregunta}» manda ${content.length} letras`);
  }
});

test('ni el bot ni el manual usan emojis que no se ven en el tema oscuro de Discord', () => {
  // Salen negros sobre gris oscuro.
  const negros = /[➕➖✖✔➗⚫⬛🖤🔗🕶🎱💣]/u;
  const ficheros = [
    ...readdirSync(join(BOT, 'src')).filter((nombre) => nombre !== 'manual.generado.ts').map((nombre) => join(BOT, 'src', nombre)),
    join(BOT, 'scripts/comandos.mjs'),
    join(BOT, 'wrangler.jsonc'),
  ];
  for (const fichero of ficheros) {
    const mala = readFileSync(fichero, 'utf8').split('\n').find((linea) => negros.test(linea));
    assert.equal(mala, undefined, fichero);
  }
  for (const { nombre, texto } of e.bloques) assert.doesNotMatch(texto, negros, nombre);
});
