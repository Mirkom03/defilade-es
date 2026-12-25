// La conexión con el gateway y los reinicios del Worker.

import assert from 'node:assert/strict';
import { after, afterEach, before, test } from 'node:test';
import { esperar, menciona, montar, pieza, REAL, ROL, sigueIgual, textoDe } from './entorno.mjs';

let e;
let sim;
before(async () => {
  e = await montar('conexion', { vars: { SEG_CONECTAR: '2' } });
  sim = e.sim;
  await e.preparado();
});
after(() => e?.cerrar());
afterEach(() => e.limpiar());

const personas = (...nombres) => nombres.map((nombre) => sim.persona(nombre));
const conectado = () => [...sim.gateway.sesiones.values()].some((una) => una.conexion);
const saludos = (tipo) => sim.gateway.saludos.filter((uno) => uno.tipo === tipo);
const fuera = (tarjeta, quien) => textoDe(tarjeta).split('\n').some((linea) => linea.startsWith('**Fuera') && linea.includes(quien.id));

test('se presenta una vez, late, y su estado dice cuánta gente busca', async () => {
  assert.equal(saludos('identificar').length, 1);
  assert.equal(saludos('identificar')[0].intents, 131, 'servidor, miembros y voz: nada de leer mensajes');
  const antes = sim.gateway.latidos;
  await esperar(() => sim.gateway.latidos >= antes + 3, 'late');
  const [ana] = personas('Ana');
  await e.buscar(ana, '3v3');
  await esperar(() => sim.gateway.estado?.activities[0]?.state === '1 buscando partida', 'cambia el estado');
});

test('se corta: reanuda la misma sesión y recupera lo que se ha perdido', async () => {
  const [a, b] = personas('A', 'B');
  for (const uno of [a, b]) await e.buscar(uno, '1v1');
  const [sala] = sim.salas();
  const tarjeta = await esperar(() => e.tarjeta(sala.id), 'mensaje en la sala');
  sim.gateway.admite = false;
  sim.cortarGateway();
  sim.entrar(a, sala.id);
  await sigueIgual(() => fuera(tarjeta, a), 'todavía no lo sabe', 200);
  sim.gateway.admite = true;
  await esperar(() => !fuera(tarjeta, a) && fuera(tarjeta, b), 'se entera de que A ha entrado');
  assert.equal(saludos('identificar').length, 1, 'sin sesión nueva');
  const { ruta, secuencia } = saludos('reanudar').at(-1);
  assert.match(ruta, /^\/reanudar/, 'en la dirección que le dio Discord');
  assert.ok(Number.isInteger(secuencia));
});

test('Discord pide reconectar (op 7) o deja de contestar a los latidos: vuelve solo', async () => {
  const reanudadas = saludos('reanudar').length;
  sim.pedirReconexion();
  await esperar(() => saludos('reanudar').length === reanudadas + 1 && conectado(), 'reanuda');
  sim.gateway.conAck = false;
  await esperar(() => saludos('reanudar').length > reanudadas + 1, 'da por muerta la conexión y reanuda', 10_000);
  sim.gateway.conAck = true;
  await esperar(conectado, 'conectado');
  assert.equal(saludos('identificar').length, 1);
});

test('la sesión ya no vale: empieza otra y se pone al día con la foto del servidor', async () => {
  const [a, b] = personas('A', 'B');
  for (const uno of [a, b]) await e.buscar(uno, '1v1');
  const [sala] = sim.salas();
  const tarjeta = await esperar(() => e.tarjeta(sala.id), 'mensaje en la sala');
  sim.gateway.sesiones.clear();
  sim.cortarGateway();
  // Entra sin que nadie se lo cuente al bot: solo puede saberlo por la foto.
  sim.voz.set(a.id, sala.id);
  await esperar(() => saludos('identificar').length === 2, 'sesión nueva', 10_000);
  await esperar(() => !fuera(tarjeta, a) && fuera(tarjeta, b), 'sabe que A está dentro');
});

test('la dirección para reanudar ha dejado de existir: a los pocos intentos empieza de cero', async () => {
  const antes = saludos('identificar').length;
  sim.gateway.admiteReanudar = false;
  sim.cortarGateway();
  await esperar(() => saludos('identificar').length === antes + 1 && conectado(), 'sesión nueva', 10_000);
  sim.gateway.admiteReanudar = true;
});

test('Discord acepta la conexión y no dice nada más: /salud lo cuenta y, cuando contesta, se recupera solo', async () => {
  sim.gateway.mudo = true;
  sim.cortarGateway();
  assert.notEqual((await e.salud((una) => /no contesta/.test(una.problema ?? ''), 'lo cuenta')).gateway, 'conectado');
  sim.gateway.mudo = false;
  await e.salud((una) => una.gateway === 'conectado' && una.problema === null, 'vuelve, y deja de contarlo');
});

test('una foto del servidor hecha justo antes de crear una sala no hace que el bot la pierda', async () => {
  const foto = sim.foto();
  const [a, b] = personas('A', 'B');
  for (const uno of [a, b]) await e.buscar(uno, '1v1');
  const [sala] = sim.salas();
  const enElPanel = () => textoDe(e.panel).includes(`<#${sala.id}>`);
  await esperar(enElPanel, 'sale en el panel');
  sim.emitir('GUILD_CREATE', foto);
  await sigueIgual(enElPanel, 'sigue siendo su sala', 900);
  assert.ok(textoDe((await e.comando(a, 'buscar')).original).includes(`<#${sala.id}>`), 'y A sigue en su partida');
});

test('lo que estaba a medias al apagarse se termina al volver: la duda sin contestar y el mensaje de quien busca', async () => {
  const [ana, beto, curioso] = personas('Ana', 'Beto', 'Curioso');
  const suya = await e.buscar(ana, '1v1');
  sim.ia.responder = () => new Promise(() => {});
  const duda = e.comando(curioso, 'duda', { pregunta: '¿Cuánto cuesta el mg team?' });
  await esperar(() => [...sim.tokens.values()].at(-1).original?.pensando, 'pone «está pensando…»');
  await e.parar();
  await e.arrancar();
  await e.perroGuardian();
  assert.match(textoDe((await duda).original), /Me he reiniciado justo cuando iba a contestar\. Vuelve a pedírmelo/);
  await e.buscar(beto, '1v1');
  await esperar(() => /¡Tienes partida!/.test(textoDe(suya.original)), 'el mensaje que Ana dejó abierto cambia solo');
});

test('se apaga de golpe y vuelve: sigue la cola, siguen las salas y no se duplica ningún mensaje', async () => {
  const [a, b, c, ...resto] = personas('A', 'B', 'C', 'D', 'E', 'F');
  await e.buscar(a, '2v2');
  for (const uno of [b, c]) await e.buscar(uno, '1v1');
  const [sala] = sim.salas();
  const tarjeta = await esperar(() => e.tarjeta(sala.id), 'mensaje en la sala');
  sim.entrar(b, sala.id);
  await esperar(() => !fuera(tarjeta, b) && menciona(e.panel, a), 'todo al día');
  const { panel, crear } = { panel: e.panel.id, crear: e.crear };
  const canales = sim.canales.size;

  await e.parar();
  sim.entrar(c, sala.id);
  await e.arrancar();
  await e.perroGuardian();
  await esperar(conectado, 'el perro guardián lo reconecta', 10_000);
  await esperar(() => !fuera(tarjeta, c), 'sabe que C ha entrado mientras estaba apagado');
  await sigueIgual(() => e.panel.id === panel && e.crear === crear && sim.canales.size === canales, 'nada duplicado', 600);
  assert.equal(sim.mensajesDe(sala.id).length, 1);
  assert.equal(sim.mensajesDe(REAL.vars.CANAL_PARTIDAS).filter((uno) => pieza(uno, 'avisos')).length, 1);

  assert.match(textoDe((await e.comando(a, 'buscar')).original), /Buscando: 2v2/, 'A sigue en la cola');
  for (const uno of resto) await e.buscar(uno, '2v2');
  assert.deepEqual(sim.salas().map((canal) => canal.name), ['🔊┃Alfa · 1v1', '🔊┃Bravo · 2v2'], 'y encuentra partida');
});

test('sin el permiso de ver quién entra, el bot funciona igual y /salud lo dice', async () => {
  sim.permiteMiembros = false;
  sim.gateway.sesiones.clear();
  sim.cortarGateway();
  await esperar(() => saludos('identificar').at(-1).intents === 129 && conectado(), 'se presenta sin ese permiso', 10_000);
  await e.comando(sim.persona('Mod', { roles: [ROL.Moderador] }), 'ajustes', { bienvenida: true });
  const [a, b] = personas('A', 'B');
  for (const uno of [a, b]) await e.buscar(uno, '1v1');
  assert.equal(sim.salas().length, 1);
  const salud = await e.salud((una) => una.problema !== null, 'cuenta el problema');
  assert.match(salud.problema, /Server Members Intent/);
  assert.equal(salud.ve_quien_entra, false);
  assert.equal(salud.gateway, 'conectado');

  // Se enciende en el portal: con la próxima pasada del perro guardián lo coge, sin reiniciar nada.
  sim.permiteMiembros = true;
  await e.perroGuardian();
  await esperar(() => saludos('identificar').at(-1).intents === 131 && conectado(), 'se presenta otra vez, ya con el permiso', 10_000);
  const nueva = sim.alta('Nueva');
  await esperar(() => sim.mensajesDe(REAL.vars.CANAL_SALUDO).some((uno) => menciona(uno, nueva)), 'y saluda a quien llega');
  await e.salud((una) => una.problema === null && una.ve_quien_entra, 'sin problemas');
});
