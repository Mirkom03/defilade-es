// Los roles que da el bot solo por entrar: Soldado a la gente y Bots a los bots.

import assert from 'node:assert/strict';
import { after, afterEach, before, test } from 'node:test';
import { esperar, menciona, montar, pausa, REAL, ROL, sigueIgual, textoDe } from './entorno.mjs';

const { CANAL_SALUDO } = REAL.vars;
const LATIDO = 300;
const REPASO = 1500;

let e;
let sim;
let mod;
before(async () => {
  e = await montar('altas', {
    vars: { SEG_LATIDO: String(LATIDO / 1000), SEG_REPASO: String(REPASO / 1000) },
    preparar: (nuevo) => {
      for (let i = 1; i <= 12; i++) nuevo.persona(`De antes ${i}`);
      nuevo.persona('DISBOARD', { bot: true });
      mod = nuevo.persona('Mod', { roles: [ROL.Moderador, ROL.Soldado] });
    },
  });
  sim = e.sim;
  await e.preparado();
  // Aquí se prueba también el saludo, que de serie va apagado.
  await e.comando(mod, 'ajustes', { bienvenida: true });
});
after(() => e?.cerrar());
afterEach(async () => {
  sim.averias.length = 0;
  await esperar(() => [...sim.miembros.values()].every((uno) => uno.pending || uno.roles.size), 'nadie se queda sin rol');
});

const lleva = (quien, ...nombres) => {
  const roles = sim.miembros.get(quien.id).roles;
  return roles.size === nombres.length && nombres.every((nombre) => roles.has(ROL[nombre]));
};
const puestos = (quien) => sim.pedidas('PUT', new RegExp(`/members/${quien ? quien.id : '\\d+'}/roles/\\d+$`));
const repasos = () => sim.pedidas('GET', /\/members$/).length;
const saludo = (quien) => sim.mensajesDe(CANAL_SALUDO).find((mensaje) => menciona(mensaje, quien));

test('si todos tienen ya el suyo, el repaso solo lee la lista: ni un cambio', async () => {
  await esperar(() => repasos() >= 3, 'repasa al conectar y cada cierto tiempo');
  assert.equal(puestos().length, 0);
  assert.equal((await e.salud((una) => una.gateway === 'conectado', 'conectado')).problema, null);
});

test('entra una persona: Soldado y saludo, y que falle una cosa no quita la otra', async () => {
  const ana = sim.alta('Ana');
  await esperar(() => lleva(ana, 'Soldado') && saludo(ana), 'el rol y el saludo');
  assert.equal(decodeURIComponent(puestos(ana)[0].motivo), 'Lo lleva todo el que entra');

  sim.averiar({ metodo: 'POST', ruta: new RegExp(`^/channels/${CANAL_SALUDO}/messages$`), estado: 403, codigo: 50013 });
  const beto = sim.alta('Beto');
  await esperar(() => lleva(beto, 'Soldado'), 'sin saludo, el rol');
  assert.equal(saludo(beto), undefined);

  const caro = sim.persona('Caro', { recien: true });
  sim.averiar({ metodo: 'PUT', ruta: new RegExp(`/members/${caro.id}/roles/`), estado: 500, veces: 5 });
  sim.emitir('GUILD_MEMBER_ADD', { guild_id: REAL.vars.GUILD_ID, ...sim.verMiembro(caro.id) });
  await esperar(() => saludo(caro), 'sin rol, el saludo');
  assert.ok(!lleva(caro, 'Soldado'));
  await esperar(() => lleva(caro, 'Soldado'), 'y el rol, en cuanto Discord vuelve a ir');
});

test('entra un bot: Bots en vez de Soldado, y sin saludo', async () => {
  const robot = sim.alta('Otro bot', { bot: true });
  await esperar(() => lleva(robot, 'Bots'), 'el rol Bots');
  await sigueIgual(() => lleva(robot, 'Bots') && !saludo(robot), 'y nada más', 600);
});

test('quien entró con el bot caído lo recibe al volver, y a los demás no se les toca', async () => {
  await e.parar();
  const [ana, robot] = [sim.persona('Ana', { recien: true }), sim.persona('Otro bot', { bot: true, recien: true })];
  // Lleva fuera lo bastante como para que Discord ya no le repita lo que se ha perdido.
  sim.gateway.sesiones.clear();
  const antes = puestos().length;
  await e.arrancar();
  await e.perroGuardian();
  await esperar(() => lleva(ana, 'Soldado') && lleva(robot, 'Bots'), 'cada uno el suyo', 15_000);
  await pausa(REPASO);
  assert.equal(puestos().length, antes + 2, 'solo dos cambios');
});

test('quien tiene a medias la pantalla de normas no recibe nada hasta que la acaba', async () => {
  const ana = sim.persona('Ana', { recien: true, pending: true });
  sim.emitir('GUILD_MEMBER_ADD', { guild_id: REAL.vars.GUILD_ID, ...sim.verMiembro(ana.id) });
  const van = repasos();
  await esperar(() => repasos() >= van + 2, 'dos repasos');
  assert.equal(puestos(ana).length, 0);
  sim.miembros.get(ana.id).pending = false;
  await esperar(() => lleva(ana, 'Soldado'), 'al acabarla, en el siguiente repaso');
});

test('falta el rol: /salud lo dice, no se intenta con nadie, y lo demás sigue; al crearlo, lo reciben solos', async () => {
  const { position } = sim.roles.get(ROL.Soldado);
  sim.borrarRol(ROL.Soldado);
  const salud = await e.salud((una) => una.roles_que_faltan.length > 0, 'falta un rol');
  assert.deepEqual(salud.roles_que_faltan, ['Soldado']);
  assert.match(salud.problema, /falta el rol Soldado en el servidor/);

  const antes = puestos().length;
  const [ana, robot] = [sim.alta('Ana'), sim.alta('Otro bot', { bot: true })];
  await esperar(() => saludo(ana) && lleva(robot, 'Bots'), 'saluda igual, y a los bots les da el suyo');
  assert.match(textoDe((await e.comando(ana, 'buscar')).original), /¿A qué juegas\?/);
  const van = repasos();
  await esperar(() => repasos() > van, 'otro repaso');
  assert.equal(puestos().length, antes + 1, 'solo el del bot');

  sim.crearRol(ROL.Soldado, 'Soldado', position);
  await esperar(() => [...sim.miembros.values()].every((uno) => uno.roles.has(uno.user.bot ? ROL.Bots : ROL.Soldado)), 'todos lo reciben');
  await e.salud((una) => una.problema === null && !una.roles_que_faltan.length, 'arreglado');
});

test('el rol está por encima del del bot: /salud lo dice y no se insiste; al bajarlo, lo reciben', async () => {
  const { position } = sim.roles.get(ROL.Soldado);
  sim.moverRol(ROL.Soldado, 20);
  await e.salud((una) => /el rol Soldado está por encima del mío/.test(una.problema ?? ''), 'lo dice, aunque aún no haya entrado nadie');
  const [ana, robot] = [sim.alta('Ana'), sim.alta('Otro bot', { bot: true })];
  await esperar(() => saludo(ana) && lleva(robot, 'Bots'), 'lo demás sigue');
  const van = repasos();
  await esperar(() => repasos() > van, 'otro repaso');
  assert.equal(puestos(ana).length, 0, 'ni una llamada que se sabe que falla');
  sim.moverRol(ROL.Soldado, position);
  await esperar(() => lleva(ana, 'Soldado'), 'lo recibe');
  await e.salud((una) => una.problema === null, 'arreglado');
});

test('Discord se niega con uno concreto: se anota, los demás reciben el suyo y con ese no se insiste', async () => {
  const terco = sim.persona('Bot terco', { bot: true, recien: true });
  sim.averiar({ metodo: 'PUT', ruta: new RegExp(`/members/${terco.id}/roles/`), estado: 403, codigo: 50013, veces: Infinity });
  const [robot, ana] = [sim.persona('Otro bot', { bot: true, recien: true }), sim.persona('Ana', { recien: true })];
  await esperar(() => lleva(robot, 'Bots') && lleva(ana, 'Soldado'), 'los demás, el suyo');
  assert.match((await e.salud((una) => una.problema !== null, 'lo dice')).problema, /^Discord no me deja dar el rol Bots a 1$/);
  const [intentos, van] = [puestos(terco).length, repasos()];
  await esperar(() => repasos() >= van + 2, 'dos repasos');
  assert.ok(puestos(terco).length <= intentos + 3, 'una vez por repaso, no en cada latido');
  sim.averias.length = 0;
  await esperar(() => lleva(terco, 'Bots'), 'cuando Discord deja, también');
  await e.salud((una) => una.problema === null, 'y se quita el aviso');
});

test('entran muchos a la vez: de diez en diez, respetando la espera que pida Discord, y no se pierde nadie', async () => {
  const antes = puestos().length;
  sim.averiar({ metodo: 'PUT', ruta: /\/roles\/\d+$/, estado: 429, cuerpo: { message: 'You are being rate limited.', retry_after: 0.6, global: false } });
  const tropa = Array.from({ length: 25 }, (_, i) => sim.alta(`Recluta ${i}`));
  await esperar(() => tropa.every((uno) => lleva(uno, 'Soldado')), 'los 25', 10_000);
  const [rechazado, siguiente, ...resto] = puestos().slice(antes);
  assert.equal(rechazado.estado, 429);
  assert.ok(siguiente.cuando - rechazado.cuando >= 590, 'espera lo que le piden');
  assert.equal(resto.length, 24, 'una llamada por cada uno');
  const tanda = resto.filter((uno) => uno.cuando - siguiente.cuando < LATIDO / 2);
  assert.ok(tanda.length <= 20, `${tanda.length} de golpe`);
});
