// Salas de voz: separar, juntar, crear al entrar, permisos, fallos de Discord y resultados.

import assert from 'node:assert/strict';
import { after, afterEach, before, test } from 'node:test';
import { botonesDe, CANTINA, equiposDe, esperar, menciona, menusDe, montar, pausa, pieza, REAL, ROL, sigueIgual, SQUAD_1, textoDe } from './entorno.mjs';

let e;
let sim;
before(async () => {
  e = await montar('salas');
  sim = e.sim;
  await e.preparado();
});
after(() => e?.cerrar());
afterEach(() => {
  sim.averias.length = 0;
  return e.limpiar();
});

const personas = (...nombres) => nombres.map((nombre) => sim.persona(nombre));
const deEquipo = (n) => sim.salas().find((canal) => canal.name.endsWith(` · equipo ${n}`));
const ids = (gente) => gente.map((uno) => uno.id).sort();
const CREAR_CANAL = { metodo: 'POST', ruta: /^\/guilds\/\d+\/channels$/ };
const MOVER = { metodo: 'PATCH', ruta: /\/members\/\d+$/ };

/** Empareja a esa gente y devuelve la sala común y su mensaje. */
async function partida(modo, gente) {
  for (const uno of gente) await e.buscar(uno, modo);
  const comun = sim.salas()[0];
  return { comun, tarjeta: await esperar(() => e.tarjeta(comun.id), 'mensaje en la sala') };
}

test('3v3: seis en la común → separar → dos salas de tres → juntar → una sala y las otras borradas', async () => {
  const gente = personas('A', 'B', 'C', 'D', 'E', 'F');
  const { comun, tarjeta } = await partida('3v3', gente);
  assert.equal(comun.name, '🔊┃Alfa · 3v3');
  for (const uno of gente) sim.entrar(uno, comun.id);
  assert.equal(botonesDe(tarjeta)[0].label, 'Separar equipos', 'es el primer botón');
  const [uno, dos] = equiposDe(tarjeta);

  await e.tocar(gente[2], tarjeta, 'separar');
  assert.deepEqual(sim.salas().map((canal) => canal.name), ['🔊┃Alfa · 3v3', '🔵┃Alfa · equipo 1', '🔴┃Alfa · equipo 2']);
  assert.deepEqual(sim.en(deEquipo(1).id).sort(), uno.sort(), 'cada uno a la suya, según el sorteo');
  assert.deepEqual(sim.en(deEquipo(2).id).sort(), dos.sort());
  assert.equal(sim.en(comun.id).length, 0);
  assert.equal(deEquipo(1).position, comun.position, 'salen justo debajo de la común');
  assert.ok(textoDe(tarjeta).includes(`<#${deEquipo(1).id}>`) && textoDe(tarjeta).includes(`<#${deEquipo(2).id}>`));

  const suya = await esperar(() => e.tarjeta(deEquipo(2).id), 'mensaje en la sala del equipo');
  assert.deepEqual(suya.suena.usuarios, [], 'están todos dentro: no hace falta avisar a nadie');
  await e.tocar({ id: dos[0] }, suya, 'juntar');
  assert.deepEqual(sim.salas().map((canal) => canal.id), [comun.id]);
  assert.deepEqual(sim.en(comun.id).sort(), ids(gente));
  assert.equal(botonesDe(tarjeta)[0].label, 'Separar equipos');
});

test('separar con uno fuera de voz: no falla, sale en la ficha de su equipo y se le menciona', async () => {
  const gente = personas('A', 'B', 'C', 'D');
  const [, , , falta] = gente;
  const { comun, tarjeta } = await partida('2v2', gente);
  for (const uno of gente.slice(0, 3)) sim.entrar(uno, comun.id);
  await e.tocar(gente[0], tarjeta, 'separar');

  const suEquipo = equiposDe(tarjeta)[0].includes(falta.id) ? 1 : 2;
  const suSala = deEquipo(suEquipo);
  assert.equal(sim.en(suSala.id).length, 1);
  assert.equal(sim.en(deEquipo(3 - suEquipo).id).length, 2);
  const suya = e.tarjeta(suSala.id);
  assert.ok(textoDe(suya).includes(`Fuera de la sala:** <@${falta.id}>`));
  assert.deepEqual(suya.suena.usuarios, [falta.id]);

  // Llega tarde a la común: se le dice a cuál va, una sola vez.
  sim.entrar(falta, comun.id);
  const guia = await esperar(() => sim.mensajesDe(comun.id).find((uno) => textoDe(uno).includes('ya están separados')), 'le dice su sala');
  assert.deepEqual(guia.suena.usuarios, [falta.id]);
  assert.ok(textoDe(guia).includes(`equipo ${suEquipo}**: <#${suSala.id}>`));
  sim.entrar(falta, suSala.id);
  sim.entrar(falta, CANTINA);
  sim.entrar(falta, comun.id);
  // Y a quien solo viene a mirar no se le dice nada.
  sim.entrar(sim.persona('Mirón'), comun.id);
  await sigueIgual(() => sim.mensajesDe(comun.id).length === 2, 'no se repite');
});

test('sala a mano con cinco dentro: separar reparte, cambiar equipos mueve y juntar devuelve', async () => {
  const gente = personas('Ana', 'B', 'C', 'D', 'E');
  const { original } = await e.comando(gente[0], 'sala');
  assert.match(textoDe(original), /Tu sala está abierta/);
  const [comun] = sim.salas();
  assert.equal(comun.name, '🔊┃Sala de Ana');
  assert.equal(botonesDe(original)[0].url, `https://discord.com/channels/${REAL.vars.GUILD_ID}/${comun.id}`);
  const tarjeta = await esperar(() => e.tarjeta(comun.id), 'mensaje en la sala');
  assert.equal(pieza(tarjeta, 'resultado'), undefined, 'sin equipos no hay resultado que dar');
  for (const uno of gente) sim.entrar(uno, comun.id);
  await esperar(() => textoDe(e.panel).includes(`<#${comun.id}> · 5 dentro`), 'sale en el panel');

  await e.tocar(gente[1], tarjeta, 'separar');
  const antes = equiposDe(tarjeta);
  assert.deepEqual(antes.map((equipo) => equipo.length), [3, 2]);
  assert.deepEqual(sim.en(deEquipo(1).id).sort(), antes[0].sort());

  await e.tocar(gente[1], tarjeta, 'equipos');
  const ahora = equiposDe(tarjeta);
  assert.deepEqual(ahora.map((equipo) => equipo.length), [3, 2]);
  assert.notDeepEqual(ahora[0].sort(), antes[0].sort(), 'otro reparto');
  assert.deepEqual(sim.en(deEquipo(1).id).sort(), ahora[0].sort(), 'y cada uno en su sala nueva');
  assert.deepEqual(sim.en(deEquipo(2).id).sort(), ahora[1].sort());

  // Uno más que se suma en la común entra en el equipo que tiene menos.
  const [sexto] = personas('Sexto');
  sim.entrar(sexto, comun.id);
  await esperar(() => sim.mensajesDe(comun.id).some((uno) => uno.suena.usuarios.includes(sexto.id)), 'le dice su equipo');
  assert.ok(equiposDe(tarjeta)[1].includes(sexto.id) || (await esperar(() => equiposDe(tarjeta)[1].includes(sexto.id), 'va al 2')));

  await e.tocar(gente[4], tarjeta, 'juntar');
  assert.deepEqual(sim.salas().map((canal) => canal.id), [comun.id]);
  assert.equal(sim.en(comun.id).length, 6);
});

test('varios pulsando separar a la vez: dos salas de equipo, no cuatro', async () => {
  const gente = personas('A', 'B', 'C', 'D');
  const { comun, tarjeta } = await partida('2v2', gente);
  for (const uno of gente) sim.entrar(uno, comun.id);
  await Promise.all([gente[0], gente[1], gente[1], gente[3]].map((uno) => e.tocar(uno, tarjeta, 'separar')));
  assert.equal(sim.salas().length, 3);
  assert.equal(sim.en(deEquipo(1).id).length, 2);
  await Promise.all([gente[0], gente[2]].map((uno) => e.tocar(uno, tarjeta, 'juntar')));
  assert.deepEqual(sim.salas().map((canal) => canal.id), [comun.id]);
  assert.equal(sim.en(comun.id).length, 4);
});

test('en 1v1 no sale separar, y en Sandbox sale cuando hay cuatro dentro', async () => {
  const [a, b, ...resto] = personas('A', 'B', 'C', 'D');
  const { tarjeta } = await partida('1v1', [a, b]);
  assert.equal(pieza(tarjeta, 'separar'), undefined);
  assert.equal(pieza(tarjeta, 'equipos'), undefined);
  await e.limpiar();

  const otra = await partida('sandbox', [a, b]);
  assert.equal(pieza(otra.tarjeta, 'separar'), undefined);
  for (const uno of [a, b, ...resto]) sim.entrar(uno, otra.comun.id);
  await esperar(() => pieza(otra.tarjeta, 'separar'), 'aparece el botón');
  await e.tocar(a, otra.tarjeta, 'separar');
  assert.deepEqual([1, 2].map((n) => sim.en(deEquipo(n).id).length), [2, 2]);
});

test('solo se mueve a quien está en las salas de la partida: en las fijas no se toca a nadie', async () => {
  const gente = personas('A', 'B', 'C', 'D');
  const { comun, tarjeta } = await partida('2v2', gente);
  sim.entrar(gente[0], comun.id);
  sim.entrar(gente[1], comun.id);
  sim.entrar(gente[2], CANTINA);
  sim.entrar(gente[3], SQUAD_1);
  await e.tocar(gente[0], tarjeta, 'separar');
  await e.tocar(gente[0], tarjeta, 'juntar');
  assert.equal(sim.voz.get(gente[2].id), CANTINA);
  assert.equal(sim.voz.get(gente[3].id), SQUAD_1);
  assert.equal(sim.en(comun.id).length, 2);
});

test('los botones de una partida son de quien la juega, y de los que mandan', async () => {
  const gente = personas('A', 'B', 'C', 'D');
  const { comun, tarjeta } = await partida('2v2', gente);
  for (const uno of gente) sim.entrar(uno, comun.id);
  const [fuera] = personas('Fuera');
  const { original } = await e.tocar(fuera, tarjeta, 'separar');
  assert.match(textoDe(original), /Eso lo tocan los que juegan/);
  assert.equal(original.flags & 64, 64, 'solo lo ve él');
  assert.equal(sim.salas().length, 1);
  await e.tocar(sim.persona('Mod', { roles: [ROL.Moderador] }), tarjeta, 'separar');
  assert.equal(sim.salas().length, 3);
});

test('«Crear sala»: al entrar te hace la tuya y te lleva; si vuelves, a la misma', async () => {
  const [ana, beto] = personas('Ana', 'Beto');
  sim.entrar(ana, e.crear);
  sim.entrar(beto, e.crear);
  await esperar(() => sim.salas().length === 2, 'una sala para cada uno');
  const suya = sim.sala('Sala de Ana');
  await esperar(() => sim.voz.get(ana.id) === suya.id && sim.voz.get(beto.id) === sim.sala('Sala de Beto').id, 'cada uno en la suya');
  sim.entrar(ana, e.crear);
  await esperar(() => sim.voz.get(ana.id) === suya.id, 'vuelve a la suya');
  assert.equal(sim.salas().length, 2);
  const { original } = await e.tocar(ana, e.panel, 'sala');
  assert.match(textoDe(original), new RegExp(`Ya tienes una sala abierta: <#${suya.id}>`));
});

test('si vuelve a «Crear sala» antes de que Discord conteste al traslado, tampoco se queda tirado', async () => {
  const [ana] = personas('Ana');
  sim.averiar({ metodo: 'PATCH', ruta: /\/members\/\d+$/, tardarRespuesta: 400 });
  sim.entrar(ana, e.crear);
  const suya = await esperar(() => sim.sala('Ana'), 'le abre sala');
  await esperar(() => sim.en(suya.id).includes(ana.id), 'la lleva');
  sim.entrar(ana, e.crear);
  await esperar(() => sim.en(suya.id).includes(ana.id), 'la vuelve a llevar');
  assert.equal(sim.salas().length, 1);
});

test('si se va antes de que su sala esté lista, no queda una sala huérfana', async () => {
  const [ana] = personas('Ana');
  const antes = sim.creadosPorElBot.size;
  sim.averiar({ ...CREAR_CANAL, tardar: 300 });
  sim.entrar(ana, e.crear);
  await pausa(100);
  sim.salir(ana);
  await esperar(() => sim.creadosPorElBot.size > antes, 'la crea');
  await esperar(() => sim.salas().length === 0, 'y la quita');
  await sigueIgual(() => sim.salas().length === 0, 'no queda nada');
});

test('dos toques a la vez en «Abrir sala»: una sala', async () => {
  const [ana] = personas('Ana');
  const toques = await Promise.all([e.tocar(ana, e.panel, 'sala'), e.tocar(ana, e.panel, 'sala'), e.comando(ana, 'sala')]);
  assert.equal(sim.salas().length, 1);
  for (const { original } of toques) assert.ok(textoDe(original).includes(`<#${sim.salas()[0].id}>`));
});

test('un nombre con formato no rompe nada, y ninguna sala lleva límite de gente', async () => {
  const [raro] = personas('**@everyone** <@123> [x](https://malo.example)');
  await e.comando(raro, 'sala');
  await e.buscar(raro, '1v1');
  const tarjeta = await esperar(() => e.tarjeta(sim.salas()[0].id), 'mensaje');
  assert.match(textoDe(tarjeta), /\\\*\\\*\\@everyone/);
  const creadas = sim.pedidas('POST', CREAR_CANAL.ruta);
  assert.ok(creadas.length > 10);
  assert.ok(creadas.every(({ cuerpo }) => !('user_limit' in cuerpo) && cuerpo.type === 2 && cuerpo.parent_id === REAL.vars.CATEGORIA_SALAS));
});

test('Discord no deja abrir una sala de equipo: se queda la común, sin salas sueltas', async () => {
  const gente = personas('A', 'B', 'C', 'D');
  const { comun, tarjeta } = await partida('2v2', gente);
  for (const uno of gente) sim.entrar(uno, comun.id);
  sim.averiar({ ...CREAR_CANAL, estado: 403, codigo: 50013 });
  const { original } = await e.tocar(gente[0], tarjeta, 'separar');
  assert.match(textoDe(original), /Seguís todos en la común/);
  assert.deepEqual(sim.salas().map((canal) => canal.id), [comun.id]);
  assert.equal(sim.en(comun.id).length, 4);
  await e.tocar(gente[0], tarjeta, 'separar');
  assert.equal(sim.salas().length, 3, 'a la segunda va');
});

test('sin permiso para mover a la gente: se abren las salas y se explica', async () => {
  const gente = personas('A', 'B', 'C', 'D');
  const { comun, tarjeta } = await partida('2v2', gente);
  for (const uno of gente) sim.entrar(uno, comun.id);
  sim.averiar({ metodo: 'PATCH', ruta: /\/members\//, estado: 403, codigo: 50013, veces: 99 });
  const { original } = await e.tocar(gente[0], tarjeta, 'separar');
  assert.match(textoDe(original), /No tengo permiso para moveros/);
  assert.equal(sim.salas().length, 3);
});

test('juntar sin permiso para mover: nadie se cae de la voz, se explica, y las de equipo se cierran al vaciarse', async () => {
  const gente = personas('A', 'B', 'C', 'D');
  const { comun, tarjeta } = await partida('2v2', gente);
  for (const uno of gente) sim.entrar(uno, comun.id);
  await e.tocar(gente[0], tarjeta, 'separar');
  const donde = [...sim.voz];
  sim.averiar({ ...MOVER, estado: 403, codigo: 50013, veces: 99 });
  const { original } = await e.tocar(gente[0], tarjeta, 'juntar');
  assert.deepEqual([...sim.voz], donde, 'siguen todos donde estaban');
  assert.match(textoDe(original), new RegExp(`No tengo permiso para moveros de sala\\. Volved vosotros a <#${comun.id}>`));
  const intentos = sim.pedidas(MOVER.metodo, MOVER.ruta).length;
  await sigueIgual(() => sim.voz.size === 4 && sim.salas().length === 3, 'y así se quedan', 900);
  assert.equal(sim.pedidas(MOVER.metodo, MOVER.ruta).length, intentos, 'no se les arrastra más tarde sin que lo pidan');

  for (const uno of gente) sim.entrar(uno, comun.id);
  await esperar(() => sim.salas().length === 1, 'las de equipo, ya vacías, se cierran solas');
  assert.deepEqual(sim.en(comun.id).sort(), ids(gente));
});

test('juntar y que Discord falle con uno: se dice quién, su sala no se cierra, y al volver a pulsar viene', async () => {
  const gente = personas('A', 'B', 'C', 'D');
  const { comun, tarjeta } = await partida('2v2', gente);
  for (const uno of gente) sim.entrar(uno, comun.id);
  await e.tocar(gente[0], tarjeta, 'separar');
  const quieto = gente[3];
  const suya = sim.voz.get(quieto.id);
  sim.averiar({ metodo: 'PATCH', ruta: new RegExp(`/members/${quieto.id}$`), estado: 500, veces: 4 });
  const { original } = await e.tocar(gente[0], tarjeta, 'juntar');
  assert.equal(sim.voz.get(quieto.id), suya, 'sigue en su sala');
  assert.equal(sim.en(comun.id).length, 3);
  assert.deepEqual(sim.salas().map((canal) => canal.id).sort(), [comun.id, suya].sort(), 'la otra, vacía, sí se cierra');
  assert.match(textoDe(original), new RegExp(`no me ha dejado traer a <@${quieto.id}>\\. Su sala sigue abierta`));
  await e.tocar(gente[0], tarjeta, 'juntar');
  assert.deepEqual(sim.en(comun.id).sort(), ids(gente));
  assert.equal(sim.salas().length, 1);
});

test('Discord crea la sala pero la respuesta se pierde: no sale doble', async () => {
  const gente = personas('A', 'B');
  sim.averiar({ ...CREAR_CANAL, estado: 502, igualLoHace: true });
  const { tarjeta } = await partida('1v1', gente);
  assert.ok(tarjeta);
  await sigueIgual(() => sim.salas().length === 1, 'una sala');
});

test('Discord no deja abrir ninguna sala: los jugadores se enteran y quedan libres', async () => {
  const [a, b] = personas('A', 'B');
  await e.buscar(a, '1v1');
  sim.averiar({ ...CREAR_CANAL, estado: 403, codigo: 50013, veces: 9 });
  const { original } = await e.buscar(b, '1v1');
  assert.match(textoDe(original), /no me deja abrir la sala/);
  const aviso = await esperar(() => sim.mensajesDe(REAL.vars.CANAL_PARTIDAS).find((uno) => /no me ha dejado abrir la sala/.test(textoDe(uno))), 'aviso');
  assert.deepEqual([...aviso.suena.usuarios].sort(), ids([a, b]));
  assert.match(textoDe((await e.comando(a, 'buscar')).original), /¿A qué juegas\?/);
  assert.equal(sim.salas().length, 0);
});

test('si alguien borra la sala a mano, la partida se cierra y los jugadores quedan libres', async () => {
  const [a, b] = personas('A', 'B');
  const { comun } = await partida('1v1', [a, b]);
  sim.entrar(a, comun.id);
  sim.borrarCanal(comun.id);
  await esperar(() => !textoDe(e.panel).includes('En partida'), 'sale del panel');
  assert.match(textoDe((await e.comando(a, 'buscar')).original), /¿A qué juegas\?/);
});

// --- Resultados -------------------------------------------------------------------------------------------

const propuestaEn = (canal) => sim.mensajesDe(canal).find((uno) => /¿Es así\?/.test(textoDe(uno)));
const soldado = async (quien) => textoDe((await e.comando(quien, 'soldado')).original);

test('1v1: el resultado solo suma cuando lo confirma el rival, y una vez', async () => {
  const [a, b] = personas('Ana', 'Beto');
  const { comun, tarjeta } = await partida('1v1', [a, b]);
  const { original } = await e.tocar(a, tarjeta, 'resultado');
  const boton = botonesDe(original).find((uno) => uno.label === 'Ana');
  await e.forzar(a, original, boton.custom_id);
  assert.match(textoDe(original), new RegExp(`confirme <@${b.id}>`));
  const pregunta = await esperar(() => propuestaEn(comun.id), 'pide confirmar');
  assert.deepEqual(pregunta.suena.usuarios, [b.id]);
  assert.match(await soldado(a), /Sin partidas confirmadas/, 'sin confirmar no suma');

  // Ni el que lo ha dicho ni uno de fuera pueden confirmarlo.
  const [fuera] = personas('Fuera');
  for (const uno of [a, fuera]) {
    const copia = structuredClone(pregunta);
    const toque = await e.tocar(uno, copia, 'confirma');
    assert.match(textoDe(toque.original), /alguien del otro equipo/);
  }

  const si = botonesDe(pregunta)[0].custom_id;
  const viejo = structuredClone(pregunta);
  await Promise.all([e.forzar(b, pregunta, si), e.forzar(b, structuredClone(pregunta), si)]);
  await esperar(() => /Confirmado: ha ganado <@/.test(textoDe(pregunta)), 'se confirma en el mismo mensaje');
  assert.match(textoDe((await e.forzar(b, viejo, si)).original), /ya está resuelto/);
  assert.match(await soldado(a), /3 puntos[\s\S]*\*\*Partidas:\*\* 1 · \*\*Victorias:\*\* 1/);
  assert.match(await soldado(b), /1 puntos[\s\S]*\*\*Partidas:\*\* 1 · \*\*Victorias:\*\* 0/);

  await esperar(() => pieza(tarjeta, 'revancha'), 'sale Revancha');
  assert.match(textoDe((await e.comando(a, 'buscar')).original), /¿A qué juegas\?/, 'ya puede buscar otra');
  await e.tocar(b, tarjeta, 'revancha');
  assert.ok(pieza(tarjeta, 'resultado'));
  assert.match(textoDe((await e.comando(a, 'buscar')).original), /Ya estás en una partida/);
});

test('2v2: no vale que confirme tu compañero; «no es así» no suma y se puede repetir', async () => {
  const gente = personas('A', 'B', 'C', 'D');
  const { comun, tarjeta } = await partida('2v2', gente);
  const [uno, dos] = equiposDe(tarjeta).map((equipo) => equipo.map((id) => ({ id })));
  const decir = async (quien, gana) => {
    const { original } = await e.tocar(quien, tarjeta, 'resultado');
    await e.forzar(quien, original, botonesDe(original)[gana - 1].custom_id);
    return original;
  };
  await decir(uno[0], 1);
  let pregunta = await esperar(() => propuestaEn(comun.id), 'pide confirmar');
  assert.deepEqual([...pregunta.suena.usuarios].sort(), ids(dos));
  assert.match(textoDe((await e.tocar(uno[1], structuredClone(pregunta), 'confirma')).original), /del otro equipo/);
  await e.forzar(dos[0], pregunta, botonesDe(pregunta)[1].custom_id);
  await esperar(() => /No coincidís/.test(textoDe(pregunta)), 'no hay acuerdo');
  assert.match(await soldado(uno[0]), /Sin partidas/);

  // Los dos lados dicen lo mismo, cada uno por su cuenta: también vale.
  await decir(uno[0], 2);
  pregunta = await esperar(() => propuestaEn(comun.id), 'pide confirmar otra vez');
  assert.match(textoDe(await decir(dos[1], 2)), /Coincide/);
  await esperar(() => /ha ganado el \*\*equipo 2\*\*/.test(textoDe(pregunta)), 'confirmado');
  for (const quien of dos) assert.match(await soldado(quien), /3 puntos/);
  for (const quien of uno) assert.match(await soldado(quien), /1 puntos/);
});

test('co-op: lo confirma otro de la partida y suman los dos; con bando, sale el ascenso y el ranking', async () => {
  const [a, b] = personas('Coop A', 'Coop B');
  await e.comando(a, 'soldado').then(({ original }) => e.tocar(a, original, 'bando:BLUFOR'));
  const { comun, tarjeta } = await partida('ia', [a, b]);
  const jugar = async () => {
    const { original } = await e.tocar(a, tarjeta, 'resultado');
    assert.match(textoDe(original), /¿Cómo ha ido\?/);
    await e.forzar(a, original, botonesDe(original)[0].custom_id);
    const pregunta = await esperar(() => propuestaEn(comun.id), 'pide confirmar');
    assert.match(textoDe((await e.tocar(a, structuredClone(pregunta), 'confirma')).original), /otro de la partida/);
    await e.tocar(b, pregunta, 'confirma');
    await esperar(() => /Confirmado: habéis ganado a la IA/.test(textoDe(pregunta)), 'confirmado');
    return textoDe(pregunta);
  };
  assert.doesNotMatch(await jugar(), /asciende/);
  await esperar(() => pieza(tarjeta, 'revancha'), 'revancha');
  await e.tocar(a, tarjeta, 'revancha');
  assert.match(await jugar(), new RegExp(`<@${a.id}> asciende a \\*\\*Private First Class\\*\\*`));
  assert.match(await soldado(a), /\*\*Private First Class\*\* de BLUFOR · 6 puntos[\s\S]*Faltan 14 puntos para \*\*Corporal\*\*[\s\S]*Racha:\*\* 2/);

  const { original } = await e.comando(b, 'ranking');
  assert.equal(original.flags & 64, 0, 'el ranking lo ven todos');
  const lineas = textoDe(original).split('\n').slice(1);
  assert.ok(lineas.length >= 2 && lineas.length <= 10);
  assert.ok(lineas.slice(0, 2).some((linea) => linea.includes(`<@${a.id}> · 🔵 Private First Class · **6** puntos · 2 de 2`)));
});

test('nadie da el resultado de una partida en la que no juega', async () => {
  const [a, b, mod] = [...personas('A', 'B'), sim.persona('Mod', { roles: [ROL.Admin] })];
  const { tarjeta } = await partida('1v1', [a, b]);
  assert.match(textoDe((await e.tocar(mod, tarjeta, 'resultado')).original), /lo ponen los que juegan/);
  assert.equal(menusDe(tarjeta).length, 0);
  assert.ok(menciona(tarjeta, a));
});

test('en todo este rato no se han tocado las salas fijas', () => {
  for (const canal of [CANTINA, SQUAD_1]) {
    assert.ok(sim.canales.has(canal));
    assert.equal(sim.peticiones.filter(({ ruta, metodo }) => ruta.includes(canal) && metodo !== 'GET').length, 0);
  }
});
