// Los mensajes que el bot tiene que mantener al día. Discord no deja editar sin fin los que pasan de una hora: aquí
// esa hora dura poco más de un segundo.

import assert from 'node:assert/strict';
import { after, afterEach, before, test } from 'node:test';
import { esperar, menciona, montar, pausa, pieza, REAL, ROL, sigueIgual, textoDe } from './entorno.mjs';

/** El bot los cambia por otros con esta edad, y Discord deja de admitir ediciones un poco después. */
const CAMBIA_A_LOS = 1200;
const DEJA_DE_EDITAR = 1700;
const NUNCA = 60 * 60_000;

let e;
let sim;
let admin;
before(async () => {
  e = await montar('mensajes', { vars: { SEG_MENSAJE_VIEJO: String(CAMBIA_A_LOS / 1000), SEG_ENTRE_AVISOS: '2' } });
  sim = e.sim;
  admin = sim.persona('Admin', { roles: [ROL.Admin] });
  await e.preparado();
});
after(() => e?.cerrar());
afterEach(() => {
  sim.averias.length = 0;
  sim.viejo = NUNCA;
  return e.limpiar();
});

const personas = (...nombres) => nombres.map((nombre) => sim.persona(nombre));
const fuera = (tarjeta, quien) => textoDe(tarjeta).split('\n').some((linea) => linea.startsWith('**Fuera') && linea.includes(quien.id));
const rechazadas = () => sim.peticiones.filter(({ metodo, estado }) => metodo === 'PATCH' && estado === 429).length;
/** Lo que se ha publicado con forma de panel, esté todavía o no. */
const panelesPublicados = () =>
  sim.pedidas('POST', new RegExp(`^/channels/${REAL.vars.CANAL_PARTIDAS}/messages$`)).filter(({ cuerpo }) => pieza(cuerpo, 'avisos'));

test('el panel está siempre al día aunque Discord no deje editar mensajes viejos, y nunca quedan dos', async () => {
  sim.viejo = DEJA_DE_EDITAR;
  const [ana] = personas('Ana');
  const antes = panelesPublicados().length;
  const rechazos = rechazadas();
  const hasta = Date.now() + 3 * DEJA_DE_EDITAR;
  while (Date.now() < hasta) {
    const { original } = await e.buscar(ana, '2v2');
    await esperar(() => e.paneles.length === 1 && menciona(e.panel, ana), 'sale que busca');
    await e.tocar(ana, original, 'dejar');
    await esperar(() => e.paneles.length === 1 && !menciona(e.panel, ana), 'sale que lo ha dejado');
  }
  const nuevos = panelesPublicados().slice(antes);
  assert.ok(nuevos.length >= 2 && nuevos.length <= 6, `se cambia por otro solo cuando toca: ${nuevos.length}`);
  for (const { cuerpo } of nuevos) {
    assert.equal(cuerpo.flags & 4096, 4096, 'sin sonar');
    assert.deepEqual(cuerpo.allowed_mentions, { parse: [], users: [], roles: [] }, 'y sin mencionar a nadie');
  }
  assert.equal(rechazadas(), rechazos, 'antes de que Discord rechace nada');
});

test('si Discord corta las ediciones antes de esa hora, el panel se cambia por otro en ese momento', async () => {
  await e.comando(admin, 'panel', { donde: 'partidas' });
  const { id } = e.panel;
  const rechazos = rechazadas();
  await pausa(450);
  sim.viejo = 400;
  const [ana] = personas('Ana');
  await e.buscar(ana, '2v2');
  await esperar(() => e.paneles.length === 1 && e.panel.id !== id && menciona(e.panel, ana), 'uno nuevo, al día');
  assert.ok(rechazadas() > rechazos, 'Discord ha rechazado la edición');
  await e.salud((una) => una.problema === null, 'ningún problema');
});

test('la ficha de una sala también se cambia por otra, sin volver a sonar a los que juegan', async () => {
  sim.viejo = DEJA_DE_EDITAR;
  const [a, b] = personas('A', 'B');
  for (const uno of [a, b]) await e.buscar(uno, '1v1');
  const [sala] = sim.salas();
  const primera = await esperar(() => e.tarjeta(sala.id), 'mensaje en la sala');
  assert.deepEqual([...primera.suena.usuarios].sort(), [a.id, b.id].sort(), 'la primera vez sí se les menciona');
  await pausa(DEJA_DE_EDITAR);
  sim.entrar(a, sala.id);
  const nueva = await esperar(() => {
    const [una, otra] = sim.mensajesDe(sala.id);
    return una && !otra && una.id !== primera.id && !fuera(una, a) && fuera(una, b) ? una : null;
  }, 'una nueva, al día, y la vieja fuera');
  assert.ok(nueva.callado);
  assert.deepEqual(nueva.suena, { usuarios: [], roles: [] });
});

test('un corte a mitad del cambio no deja dos paneles, ni ninguno', async () => {
  // Con el primero no llega a borrar el viejo. Del segundo no llega ni a saber que se ha publicado.
  sim.averiar({ metodo: 'DELETE', ruta: /\/messages\/\d+$/, estado: 500, veces: Infinity });
  await e.comando(admin, 'panel', { donde: 'partidas' });
  assert.equal(e.paneles.length, 2);
  sim.averiar({ metodo: 'POST', ruta: new RegExp(`^/channels/${REAL.vars.CANAL_PARTIDAS}/messages$`), tardarRespuesta: 60_000 });
  const cortada = e.comando(admin, 'panel', { donde: 'partidas' }).catch(() => null);
  await esperar(() => e.paneles.length === 3, 'se publica el segundo');
  const ultimo = e.paneles.at(-1).id;
  await e.parar();
  await cortada;
  sim.averias.length = 0;
  await e.arrancar();
  await e.perroGuardian();
  await esperar(() => e.paneles.length === 1, 'queda uno');
  await sigueIgual(() => e.paneles.length === 1 && e.panel.id === ultimo, 'y es el último', 700);
});

test('si alguien borra el panel a mano, vuelve con la siguiente pasada del perro guardián', async () => {
  sim.mensajes.delete(e.panel.id);
  // Un panel viejo se comprueba más de tarde en tarde, porque cada edición cuenta para el tope de Discord.
  await esperar(async () => {
    await e.perroGuardian();
    return e.paneles.length === 1;
  }, 'vuelve');
});

test('quien busca justo después de otro aviso también sale, cuando toca y si sigue buscando', async () => {
  const [ana, beto, caro] = personas('Ana', 'Beto', 'Caro');
  const avisoDe = (quien) => e.avisos.find((uno) => menciona(uno, quien));
  await e.buscar(ana, '2v2');
  await esperar(() => avisoDe(ana), 'aviso de Ana');
  const { original } = await e.buscar(caro, 'frontlines');
  await e.buscar(beto, '3v3');
  await e.tocar(caro, original, 'dejar');
  await sigueIgual(() => !avisoDe(beto), 'todavía no: a la gente le acaba de sonar el de Ana', 900);
  const suyo = await esperar(() => avisoDe(beto), 'aviso de Beto');
  assert.deepEqual(suyo.suena, { usuarios: [], roles: [ROL['Avisos de partida']] });
  await sigueIgual(() => !avisoDe(caro), 'por Caro, que lo ha dejado, no se avisa', 2300);
});
