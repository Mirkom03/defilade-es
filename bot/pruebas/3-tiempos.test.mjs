// Lo que pasa solo con el tiempo: salas que se borran, búsquedas que caducan, límites de Discord y
// limpieza sin gateway. Es la configuración de siempre con los tiempos muy cortos.

import assert from 'node:assert/strict';
import { after, afterEach, before, test } from 'node:test';
import { CANTINA, esperar, menciona, montar, pieza, REAL, sigueIgual, SQUAD_1, textoDe } from './entorno.mjs';

let e;
let sim;
before(async () => {
  e = await montar('tiempos', {
    vars: { SEG_BUSQUEDA: '2.5', SEG_SALA_VACIA: '0.6', SEG_SALA_SIN_ESTRENAR: '2', SEG_LATIDO: '0.15', SEG_SIN_GATEWAY: '0.4', SEG_ENTRE_AVISOS: '0.01' },
  });
  sim = e.sim;
  await e.preparado();
});
after(() => e?.cerrar());
afterEach(() => {
  sim.averias.length = 0;
  return e.limpiar();
});

const personas = (...nombres) => nombres.map((nombre) => sim.persona(nombre));
const conectado = () => [...sim.gateway.sesiones.values()].some((una) => una.conexion);
const fuera = (tarjeta, quien) => textoDe(tarjeta).split('\n').some((linea) => linea.startsWith('**Fuera') && linea.includes(quien.id));

/** Empareja a dos y los deja sin gateway. Devuelve su sala. */
async function sinGateway(a, b) {
  sim.gateway.admite = false;
  sim.cortarGateway();
  for (const uno of [a, b]) await e.buscar(uno, '1v1');
  const [sala] = sim.salas();
  assert.ok(sala, 'empareja por HTTP aunque no haya gateway');
  return sala;
}

test('una sala que ha tenido gente se borra al quedarse vacía; con alguien dentro, no', async () => {
  const [a, b] = personas('A', 'B');
  for (const uno of [a, b]) await e.buscar(uno, '1v1');
  const [sala] = sim.salas();
  sim.entrar(a, sala.id);
  sim.entrar(b, sala.id);
  sim.salir(b);
  await sigueIgual(() => sim.canales.has(sala.id), 'queda A dentro', 2300);
  sim.salir(a);
  await sigueIgual(() => sim.canales.has(sala.id), 'no se borra al instante', 350);
  await esperar(() => !sim.canales.has(sala.id), 'se borra sola');
  assert.match(textoDe((await e.comando(a, 'buscar')).original), /¿A qué juegas\?/, 'y sus jugadores quedan libres');
});

test('una sala en la que no entra nadie se borra más tarde, y solo se borran las que ha creado el bot', async () => {
  const [a, b, admin] = personas('A', 'B', 'Admin');
  // Una sala hecha a mano por un admin, con el mismo nombre y en la misma categoría.
  const ajena = sim.ponerCanal(String(BigInt(CANTINA) + 7n), '🔊┃Alfa · 1v1', 2, REAL.vars.CATEGORIA_SALAS);
  sim.entrar(admin, ajena);
  sim.salir(admin);
  for (const uno of [a, b]) await e.buscar(uno, '1v1');
  const [sala] = sim.salas();
  assert.notEqual(sala.id, ajena);
  await sigueIgual(() => sim.canales.has(sala.id), 'aún hay tiempo para llegar', 1000);
  await esperar(() => !sim.canales.has(sala.id), 'se borra sola');
  await sigueIgual(() => [ajena, CANTINA, SQUAD_1].every((canal) => sim.canales.has(canal)), 'las demás siguen', 700);
  sim.canales.delete(ajena);
});

test('con los equipos separados, la común no se borra; cuando se van todos, se borran las tres', async () => {
  const gente = personas('A', 'B', 'C', 'D');
  const { original } = await e.comando(gente[0], 'sala');
  assert.ok(original);
  const [comun] = sim.salas();
  for (const uno of gente) sim.entrar(uno, comun.id);
  await e.tocar(gente[0], await esperar(() => e.tarjeta(comun.id), 'mensaje'), 'separar');
  assert.equal(sim.en(comun.id).length, 0);
  await sigueIgual(() => sim.salas().length === 3, 'la común vacía no sobra', 1500);
  for (const uno of gente) sim.salir(uno);
  await esperar(() => sim.salas().length === 0, 'se borran las tres');
});

test('la búsqueda caduca sola: sale de la cola, del panel, y se borra el aviso', async () => {
  const [ana] = personas('Ana');
  await e.buscar(ana, '2v2');
  await esperar(() => menciona(e.panel, ana), 'está en el panel');
  await esperar(() => !menciona(e.panel, ana), 'caduca');
  await esperar(() => e.avisos.length === 0, 'el aviso se borra');
  assert.match(textoDe((await e.comando(ana, 'buscar')).original), /¿A qué juegas\?/);
  await esperar(() => !sim.mensajesDe(REAL.vars.CANAL_PARTIDAS).some((uno) => menciona(uno, ana)), 'y al cabo de un rato se borra');
});

test('un 429 se respeta: espera lo que pide Discord y lo repite', async () => {
  const [ana, beto] = personas('Ana', 'Beto');
  const limite = (segundos) => ({ estado: 429, cuerpo: { message: 'You are being rate limited.', retry_after: segundos, global: false } });
  sim.averiar({ metodo: 'PATCH', ruta: /^\/channels\/\d+\/messages\/\d+$/, veces: 2, ...limite(0.4) });
  const antes = sim.peticiones.length;
  await e.buscar(ana, '2v2');
  await esperar(() => menciona(e.panel, ana), 'el panel acaba al día');
  const intentos = sim.peticiones.slice(antes).filter(({ metodo, ruta }) => metodo === 'PATCH' && ruta.endsWith(e.panel.id));
  assert.deepEqual(intentos.slice(0, 3).map((uno) => uno.estado), [429, 429, 200]);
  assert.ok(intentos[1].cuando - intentos[0].cuando >= 390 && intentos[2].cuando - intentos[1].cuando >= 390);

  // Cuando corta la red de Discord no hay JSON: la espera va en la cabecera.
  sim.averiar({ metodo: 'PATCH', ruta: new RegExp(`/messages/${e.panel.id}$`), estado: 429, cuerpo: 'error code: 1015', cabeceras: { 'Retry-After': '1' } });
  const desde = sim.peticiones.length;
  await e.tocar(ana, (await e.comando(ana, 'buscar')).original, 'dejar');
  await esperar(() => !menciona(e.panel, ana), 'acaba cambiando el panel');
  const cambios = sim.peticiones.slice(desde).filter(({ metodo, ruta }) => metodo === 'PATCH' && ruta.endsWith(e.panel.id));
  assert.deepEqual(cambios.slice(0, 2).map((uno) => uno.estado), [429, 200]);
  assert.ok(cambios[1].cuando - cambios[0].cuando >= 990);

  // También al abrir una sala, que no se repite a ciegas pero con un 429 sí.
  sim.averiar({ metodo: 'POST', ruta: /^\/guilds\/\d+\/channels$/, ...limite(0.3) });
  await e.comando(beto, 'sala');
  assert.equal(sim.salas().length, 1);
});

test('con el gateway caído no se borra una sala en la que puede haber alguien a quien el bot no ve', async () => {
  const [a, b, visita] = personas('A', 'B', 'Visita');
  const sala = await sinGateway(a, b);
  sim.entrar(a, sala.id);
  const tarjeta = await esperar(() => e.tarjeta(sala.id), 'mensaje en la sala');
  await esperar(() => !fuera(tarjeta, a), 'preguntando, se entera de que A está');
  // Ni juega ni el bot la ha visto nunca: preguntando por los jugadores, la sala parece vacía.
  sim.entrar(visita, sala.id);
  sim.salir(a);
  await sigueIgual(() => sim.en(sala.id).length === 1, 'la visita sigue dentro', 3500);
  await e.salud((una) => una.gateway !== 'conectado', 'se nota que está caído');
  sim.salir(visita);
  sim.gateway.admite = true;
  await esperar(() => !sim.canales.has(sala.id), 'al volver y ver que está vacía, la borra', 10_000);
  assert.ok(pieza(e.panel, 'modos'));
});

test('con el gateway caído, que Discord no diga dónde está uno no deja a los demás sin preguntar', async () => {
  const [a, b] = personas('A', 'B');
  const sala = await sinGateway(a, b);
  const tarjeta = await esperar(() => e.tarjeta(sala.id), 'mensaje en la sala');
  sim.averiar({ metodo: 'GET', ruta: new RegExp(`/voice-states/${a.id}$`), estado: 403, codigo: 50013, veces: Infinity });
  sim.entrar(b, sala.id);
  await esperar(() => !fuera(tarjeta, b) && fuera(tarjeta, a), 'se entera de que B ha llegado');
  sim.gateway.admite = true;
  await esperar(conectado, 'vuelve solo', 10_000);
});

test('si entra gente con el bot apagado, al volver no se le borra la sala aunque haya pasado su plazo', async () => {
  const [a, b] = personas('A', 'B');
  for (const uno of [a, b]) await e.buscar(uno, '1v1');
  const [sala] = sim.salas();
  await esperar(() => e.tarjeta(sala.id), 'mensaje en la sala');
  await e.parar();
  for (const uno of [a, b]) sim.entrar(uno, sala.id);
  // Discord tarda un poco en contarle quién hay.
  sim.gateway.admite = false;
  await e.arrancar();
  await e.perroGuardian();
  await sigueIgual(() => sim.en(sala.id).length === 2, 'sin saber quién hay, no la toca', 1500);
  sim.gateway.admite = true;
  await esperar(conectado, 'se conecta', 10_000);
  await sigueIgual(() => sim.en(sala.id).length === 2, 'y al saberlo, tampoco', 1000);
});
