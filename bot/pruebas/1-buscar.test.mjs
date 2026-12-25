// Firma, panel, búsqueda, retos y emparejado.

import assert from 'node:assert/strict';
import { after, afterEach, before, test } from 'node:test';
import { equiposDe, esperar, menusDe, montar, pausa, pieza, REAL, ROL, sigueIgual, textoDe } from './entorno.mjs';

let e;
let sim;
before(async () => {
  e = await montar('buscar', { vars: { SEG_ENTRE_AVISOS: '0.01' } });
  sim = e.sim;
  await e.preparado();
});
after(() => e?.cerrar());
afterEach(() => e.limpiar());

const conMencion = (texto, quien) => texto.includes(`<@${quien.id}>`);
const opcion = (mensaje, valor) => menusDe(mensaje)[0].options.find((una) => una.value === valor);
const nombresDeSala = () => sim.salas().map((sala) => sala.name);

test('la firma mala o ausente se rechaza y el PING se contesta', async () => {
  const ping = { type: 1, id: '1', token: 'x' };
  assert.equal((await e.enviar(ping, { firma: '00'.repeat(64) })).status, 401);
  assert.equal((await e.enviar(ping, { firma: 'no-es-hex' })).status, 401);
  assert.equal((await e.enviar(ping, { firma: 'ab' })).status, 401);
  assert.equal((await fetch(`http://127.0.0.1:${e.puerto}/interactions`, { method: 'POST', body: '{}' })).status, 401);
  const buena = await e.enviar(ping);
  assert.equal(buena.status, 200);
  assert.deepEqual(await buena.json(), { type: 1 });
});

test('un cuerpo enorme se corta sin leerlo entero, aunque no diga cuánto ocupa', async () => {
  let quedan = 6;
  const trozo = new Uint8Array(64 * 1024);
  const body = new ReadableStream({ pull: (salida) => (quedan-- > 0 ? salida.enqueue(trozo) : salida.close()) });
  const { status } = await fetch(`http://127.0.0.1:${e.puerto}/interactions`, { method: 'POST', body, duplex: 'half' });
  assert.equal(status, 413);
});

test('si el objeto no contesta, se dice por qué: un reinicio, el tope gratis de Cloudflare o que lleva un rato sin ir', async () => {
  const ana = sim.persona('Ana');
  const { GUILD_ID, CANAL_PARTIDAS } = REAL.vars;
  const comando = { type: 2, id: '1', token: 'x', guild_id: GUILD_ID, channel_id: CANAL_PARTIDAS, member: sim.verMiembro(ana.id), data: { name: 'buscar' } };
  const contesta = async (cabeceras) => {
    const { type, data } = await (await e.enviar(comando, { cabeceras })).json();
    assert.equal(type, 4);
    assert.equal(data.flags & 64, 64, 'solo lo ve quien ha pulsado');
    return textoDe(data);
  };
  const corte = { 'X-Averia': 'Network connection lost.' };
  assert.match(await contesta(corte), /Me pillas reiniciándome\. Prueba otra vez en unos segundos/);

  const tope = await contesta({ 'X-Averia': 'Exceeded allowed duration in Durable Objects free tier.' });
  assert.match(tope, /he gastado lo que Cloudflare me da gratis\. Vuelvo a las <t:\d+:t>/);
  assert.match(await contesta({ 'X-Averia': 'Durable Objects spending limit reached.' }), /He llegado a mi tope de uso.*Avisa a un Admin/);
  const vuelve = Number(/<t:(\d+):t>/.exec(tope)[1]);
  assert.equal(vuelve % 86_400, 0, 'a las 00:00 UTC');
  assert.ok(vuelve * 1000 > Date.now() && vuelve * 1000 <= Date.now() + 86_400_000, 'de hoy');

  assert.match(await contesta({ ...corte, 'X-Adelanto': '180000' }), /Llevo un rato sin poder arrancar\. Avisa a un Admin/);
  // En cuanto contesta una vez, lo anterior ya no cuenta.
  await e.comando(ana, 'buscar');
  assert.match(await contesta(corte), /Me pillas reiniciándome/);
});

test('/salud informa y no enseña secretos', async () => {
  const respuesta = await fetch(`http://127.0.0.1:${e.puerto}/salud`);
  const texto = await respuesta.text();
  const salud = JSON.parse(texto);
  assert.equal(respuesta.status, 200);
  assert.deepEqual(Object.keys(salud).sort(), ['buscando', 'gateway', 'problema', 'roles_que_faltan', 'salas', 've_quien_entra', 'ultimo_latido'].sort());
  assert.ok(!texto.includes(e.token) && !texto.includes(e.publica));
});

test('el panel sale una sola vez, con imagen el desplegable y sus tres botones', () => {
  const paneles = sim.mensajesDe(REAL.vars.CANAL_PARTIDAS).filter((mensaje) => pieza(mensaje, 'avisos'));
  assert.equal(paneles.length, 1);
  for (const boton of ['modos', 'dejar', 'sala', 'avisos']) assert.ok(pieza(paneles[0], boton), boton);
  assert.match(textoDe(paneles[0]), /Nadie todavía/);
  assert.deepEqual(paneles[0].suena, { usuarios: [], roles: [] });
});

test('buscar sin nadie: entra en la cola, sale en el panel y avisa al rol', async () => {
  const ana = sim.persona('Ana');
  const { original } = await e.comando(ana, 'buscar');
  assert.match(textoDe(original), /¿A qué juegas\?/);
  assert.equal(original.flags & 64, 64, 'solo lo ve ella');
  const [menu] = menusDe(original);
  assert.deepEqual(menu.options.map((una) => una.label), [
    'Me da igual, lo que salga',
    '1v1',
    '2v2',
    '3v3',
    'Contra la IA · co-op de 2 a 3',
    'Frontlines · de 2 a 4',
    'Sandbox u otro · de 2 a 6',
  ]);
  assert.match(opcion(original, '2v2').description, /Hacen falta 4/);

  e.buscando.add(ana);
  await e.tocar(ana, original, 'modos', ['1v1', '3v3']);
  assert.match(textoDe(original), /Buscando: 1v1, 3v3/);
  await esperar(() => conMencion(textoDe(e.panel), ana), 'sale en el panel');
  assert.match(textoDe(e.panel), /Buscando ahora: 1/);
  assert.match(textoDe(e.panel), /Gente que falta: 1 para 1v1, 5 para 3v3\./);
  assert.ok(textoDe(e.panel).includes(`<@${ana.id}> · **1v1, 3v3** · sin canal de voz`));

  const aviso = await esperar(() => e.avisos[0], 'aviso al rol');
  assert.deepEqual(aviso.suena, { usuarios: [], roles: [ROL['Avisos de partida']] });
  assert.equal(sim.salas().length, 0);
});

test('el segundo que encaja abre UNA sala, y los dos salen de la cola', async () => {
  const ana = sim.persona('Ana');
  const beto = sim.persona('Beto');
  const suyo = await e.buscar(ana, '1v1');
  await esperar(() => e.avisos.length === 1, 'aviso');
  const publicados = structuredClone(e.avisos);

  const { original: vista } = await e.comando(beto, 'buscar');
  const antes = structuredClone(vista);
  assert.match(opcion(vista, '1v1').description, /Ana está buscando: empezáis ya/);
  await e.tocar(beto, vista, 'modos', ['1v1']);
  assert.match(textoDe(vista), /¡Tienes partida!/);

  assert.equal(sim.salas().length, 1);
  const [sala] = sim.salas();
  assert.equal(sala.name, '🔊┃Alfa · 1v1');
  assert.equal(sala.parent_id, REAL.vars.CATEGORIA_SALAS);
  assert.ok(conMencion(textoDe(vista), ana) && textoDe(vista).includes(`<#${sala.id}>`));

  const tarjeta = await esperar(() => e.tarjeta(sala.id), 'mensaje en la sala');
  assert.deepEqual([...tarjeta.suena.usuarios].sort(), [ana.id, beto.id].sort(), 'a los dos les salta el aviso');
  assert.match(textoDe(tarjeta), /contra/);
  assert.match(textoDe(tarjeta), new RegExp(`La monta <@${ana.id}>`), 'monta quien más esperaba');
  // El modo del juego se propone aquí y en ningún otro sitio se nombra: nadie se queda fuera por jugar a otra cosa.
  assert.match(textoDe(tarjeta), /MULTIPLAYER → HOST A GAME y elegid modo \(lo normal es Skirmish RTS\)/);
  for (const [donde, contenido] of Object.entries({ sala, desplegable: antes, panel: e.panel, privado: vista, avisos: publicados })) {
    assert.doesNotMatch(JSON.stringify(contenido), /skirmish/i, donde);
  }

  await esperar(() => /¡Tienes partida!/.test(textoDe(suyo.original)), 'el mensaje de Ana cambia solo');
  await esperar(() => e.avisos.length === 0, 'el aviso se borra');
  await esperar(() => /Nadie todavía/.test(textoDe(e.panel)) && textoDe(e.panel).includes(`<#${sala.id}> · 2 jugando`), 'panel al día');
});

test('la lista dice en qué canal de voz está cada uno, y cambia cuando se mueve', async () => {
  const [ana, beto] = ['Ana', 'Beto'].map((nombre) => sim.persona(nombre));
  await e.buscar(ana, '2v2');
  const linea = (quien) => textoDe(e.panel).split('\n').find((una) => una.startsWith(`<@${quien.id}>`)) ?? '';
  await esperar(() => /sin canal de voz/.test(linea(ana)), 'aún no está en voz');
  sim.entrar(ana, e.crear);
  const [sala] = await esperar(() => (sim.salas().length ? sim.salas() : null), 'su sala');
  await esperar(() => linea(ana).includes(`🔊 <#${sala.id}>`), 'sale su canal');
  await e.buscar(beto, '3v3');
  await esperar(() => /sin canal de voz/.test(linea(beto)) && /Buscando ahora: 2/.test(textoDe(e.panel)), 'cada uno con lo suyo');
  sim.salir(ana);
  await esperar(() => /sin canal de voz/.test(linea(ana)), 'al salir, se quita');
});

test('en el canal solo queda el panel: el aviso suena y se borra, y se puede dejar la lista desde el propio panel', async () => {
  const ana = sim.persona('Ana');
  await e.buscar(ana, '2v2');
  await esperar(() => e.avisos.length === 1, 'aviso');
  await esperar(() => sim.mensajesDe(REAL.vars.CANAL_PARTIDAS).length === 1, 'solo el panel');
  assert.ok(conMencion(textoDe(e.panel), ana), 'sigue en la lista');
  assert.match(textoDe((await e.tocar(ana, e.panel, 'dejar')).original), /ya no sales en la lista/);
  await esperar(() => !conMencion(textoDe(e.panel), ana), 'sale de la lista');
  assert.match(textoDe((await e.tocar(ana, e.panel, 'dejar')).original), /No estabas en la lista/);
});

test('quien se va del servidor deja de buscar: nadie juega contra alguien que no está', async () => {
  const [ana, beto] = ['Ana', 'Beto'].map((nombre) => sim.persona(nombre));
  await e.buscar(ana, '1v1');
  await esperar(() => conMencion(textoDe(e.panel), ana), 'sale en el panel');
  sim.baja(ana);
  await esperar(() => !conMencion(textoDe(e.panel), ana), 'sale del panel');
  assert.match(textoDe((await e.buscar(beto, '1v1')).original), /## Buscando: 1v1/);
  assert.equal(sim.salas().length, 0);
});

test('quien se va del servidor con plaza en una partida deja su sitio, en su mismo equipo, al siguiente', async () => {
  const [suplente, ...gente] = ['E', 'A', 'B', 'C', 'D'].map((nombre) => sim.persona(nombre));
  for (const uno of gente) await e.buscar(uno, '2v2');
  const [sala] = sim.salas();
  const antes = equiposDe(await esperar(() => e.tarjeta(sala.id), 'mensaje en la sala'));
  const seVa = gente[1];
  sim.baja(seVa);
  await esperar(() => !conMencion(textoDe(e.tarjeta(sala.id)), seVa), 'sale de la ficha de la sala');
  assert.match(textoDe((await e.buscar(suplente, '2v2')).original), /¡Tienes partida!/);
  assert.deepEqual(sim.salas().map((una) => una.id), [sala.id], 'en la misma sala');
  await esperar(() => conMencion(textoDe(e.tarjeta(sala.id)), suplente), 'entra en la ficha');
  const cambiado = antes.map((equipo) => equipo.map((id) => (id === seVa.id ? suplente.id : id)).sort());
  assert.deepEqual(equiposDe(e.tarjeta(sala.id)).map((equipo) => equipo.sort()), cambiado);
});

test('«Me da igual» manda sobre lo demás que se marque, y sale como «lo que salga»', async () => {
  const ana = sim.persona('Ana');
  const { original } = await e.comando(ana, 'buscar');
  assert.match(opcion(original, 'todo').description, /Te apunto a todos los modos/);
  e.buscando.add(ana);
  await e.tocar(ana, original, 'modos', ['3v3', 'todo']);
  assert.match(textoDe(original), /## Buscando: lo que salga/);
  assert.deepEqual(menusDe(original)[0].options.filter((una) => una.default).map((una) => una.value), ['todo']);
  await esperar(() => textoDe(e.panel).includes(`<@${ana.id}> · **lo que salga**`), 'sale en el panel');
  assert.doesNotMatch(textoDe(e.panel), /\*\*(1v1|2v2|3v3|CO-OP|Frontlines|Sandbox)\*\*/, 'sin la lista de los seis modos');
  assert.match(textoDe(await esperar(() => e.avisos[0], 'aviso al rol')), /busca partida: \*\*lo que salga\*\*/);

  // Y se puede volver a concretar.
  await e.tocar(ana, original, 'modos', ['2v2']);
  assert.match(textoDe(original), /## Buscando: 2v2/);
  assert.deepEqual(menusDe(original)[0].options.filter((una) => una.default).map((una) => una.value), ['2v2']);
});

test('a dos que les da igual les abre sala ya, y el siguiente ocupa el hueco que haya', async () => {
  const [a, b, c, d, f] = ['A', 'B', 'C', 'D', 'F'].map((uno) => sim.persona(uno));
  await e.buscar(a, 'todo');
  const { original: deB } = await e.comando(b, 'buscar');
  assert.match(opcion(deB, 'todo').description, /^A está buscando: empezáis ya$/);
  e.buscando.add(b);
  await e.tocar(b, deB, 'modos', ['todo']);
  assert.match(textoDe(deB), /¡Tienes partida!/);
  assert.deepEqual(nombresDeSala(), ['🔊┃Alfa · 1v1']);

  await e.buscar(c, 'ia');
  await e.buscar(d, 'ia');
  const { original: deF } = await e.comando(f, 'buscar');
  assert.match(opcion(deF, 'todo').description, /^Hay sitio en Bravo: entras ya$/);
  e.buscando.add(f);
  await e.tocar(f, deF, 'modos', ['todo']);
  assert.match(textoDe(deF), /¡Tienes partida!.*\n\*\*Bravo · CO-OP\*\*/);
  assert.equal(sim.salas().length, 2);
});

test('uno al que le da igual y otro que solo quiere 3v3 se ven los dos, y un botón los junta', async () => {
  const [ana, beto, caro] = ['Ana', 'Beto', 'Caro'].map((uno) => sim.persona(uno));
  const { original: deAna } = await e.buscar(ana, 'todo');
  assert.match(textoDe(deAna), /No busca nadie más todavía/);
  const { original: deBeto } = await e.buscar(beto, '3v3');
  assert.match(textoDe(deBeto), new RegExp(`<@${ana.id}> · lo que salga · .*`));
  assert.ok(pieza(deBeto, `jugar:${ana.id}`));

  // A Ana, que llegó antes, le aparece Beto sin tocar nada. Y en el panel están los dos.
  await esperar(() => pieza(deAna, `jugar:${beto.id}`), 'el mensaje de Ana se pone al día');
  assert.doesNotMatch(textoDe(deAna), /No busca nadie más/);
  await esperar(() => textoDe(e.panel).includes(`<@${ana.id}> · **lo que salga**`), 'Ana, en el panel');
  assert.equal(sim.salas().length, 0, 'un 3v3 no empieza solo con dos');

  await e.tocar(ana, deAna, `jugar:${beto.id}`);
  assert.deepEqual(nombresDeSala(), ['🔊┃Alfa · 3v3']);
  const tarjeta = await esperar(() => e.tarjeta(sim.salas()[0].id), 'mensaje en la sala');
  assert.deepEqual([...tarjeta.suena.usuarios].sort(), [ana.id, beto.id].sort());
  await esperar(() => /¡Tienes partida!/.test(textoDe(deBeto)), 'el mensaje de Beto cambia solo');
  await esperar(() => /Nadie todavía/.test(textoDe(e.panel)), 'los dos, fuera de la cola');

  await e.buscar(caro, 'todo');
  assert.equal(sim.salas().length, 1);
  await esperar(() => textoDe(e.panel).includes('3 jugando, caben 3 más'), 'y el siguiente al que le dé igual entra con ellos');
});

test('si pulsa algo mientras le cambia el mensaje, se queda lo último; y si lo ha cerrado, no pasa nada', async () => {
  const [ana, beto, caro] = ['Ana', 'Beto', 'Caro'].map((uno) => sim.persona(uno));
  const { original } = await e.buscar(ana, 'todo');
  const titulo = /^## (?:Buscando: lo que salga|¿A qué juegas\?)$/m;
  // Lo que se le manda al mensaje de Ana, por su título. Las peticiones de otras pruebas no cuentan.
  const viejas = sim.peticiones.length;
  const cambios = () =>
    sim.peticiones
      .slice(viejas)
      .filter(({ metodo, ruta }) => metodo === 'PATCH' && ruta.endsWith('/messages/@original'))
      .flatMap(({ cuerpo }) => titulo.exec(textoDe(cuerpo))?.[0] ?? []);
  sim.averiar({ metodo: 'PATCH', ruta: /\/messages\/@original$/, tardar: 400 });
  await e.buscar(beto, '3v3');
  await esperar(() => cambios().length === 1, 'empieza a cambiarle el mensaje a Ana');
  await e.tocar(ana, original, 'dejar');
  assert.match(textoDe(original), /¿A qué juegas\?/);
  // Lo viejo llega tarde y queda encima un instante; el bot se da cuenta y lo corrige.
  await esperar(() => cambios().length === 2 && /¿A qué juegas\?/.test(textoDe(original)), 'se corrige');
  assert.deepEqual(cambios(), ['## Buscando: lo que salga', '## ¿A qué juegas?']);

  sim.averiar({ metodo: 'PATCH', ruta: /\/messages\/@original$/, estado: 404, codigo: 10008, veces: 4 });
  await e.buscar(caro, '2v2');
  await esperar(() => sim.averias.every((una) => una.veces === 0), 'lo intenta y lo deja');
  await sigueIgual(() => !e.registro.includes('mensaje privado'), 'sin error en el registro');
});

test('2v2: con tres no empieza y con el cuarto sí, dos contra dos', async () => {
  const gente = ['A', 'B', 'C', 'D'].map((uno) => sim.persona(uno));
  for (const uno of gente.slice(0, 3)) await e.buscar(uno, '2v2');
  assert.equal(sim.salas().length, 0);
  await esperar(() => /Gente que falta: 1 para 2v2\./.test(textoDe(e.panel)), 'el panel dice que falta uno');
  await e.buscar(gente[3], '2v2');
  assert.deepEqual(sim.salas().map((sala) => sala.name), ['🔊┃Alfa · 2v2']);
  const texto = textoDe(await esperar(() => e.tarjeta(sim.salas()[0].id), 'mensaje en la sala'));
  const equipo = (n) => [...texto.split('\n').find((linea) => linea.includes(`**Equipo ${n}**`)).matchAll(/<@(\d+)>/g)].map((una) => una[1]);
  assert.equal(equipo(1).length, 2);
  assert.equal(equipo(2).length, 2);
  assert.deepEqual([...equipo(1), ...equipo(2)].sort(), gente.map((uno) => uno.id).sort());
});

test('si se completan dos modos, gana el que hace jugar a más gente', async () => {
  const [solo, b, c, d, nuevo] = ['Solo', 'B', 'C', 'D', 'Nuevo'].map((uno) => sim.persona(uno));
  await e.buscar(solo, '1v1');
  for (const uno of [b, c, d]) await e.buscar(uno, '2v2');
  await e.buscar(nuevo, '1v1', '2v2');
  assert.deepEqual(sim.salas().map((sala) => sala.name), ['🔊┃Alfa · 2v2']);
  await esperar(() => conMencion(textoDe(e.panel).split('En partida')[0], solo), 'el del 1v1 sigue esperando, aunque llegara antes');
});

test('dentro de un modo juega quien más espera, y cambiar de modos no hace perder el turno', async () => {
  const [uno, dos, tres] = ['Uno', 'Dos', 'Tres'].map((nombre) => sim.persona(nombre));
  const suyo = await e.buscar(uno, 'frontlines');
  await pausa(5);
  await e.buscar(dos, '3v3');
  // Uno cambia: conserva la antigüedad.
  await e.tocar(uno, suyo.original, 'modos', ['3v3', 'sandbox']);
  await e.tocar(dos, (await e.comando(dos, 'buscar')).original, 'modos', ['3v3', '1v1']);
  await e.buscar(tres, 'sandbox', '1v1');
  const { original } = await e.comando(uno, 'buscar');
  assert.match(textoDe(original), /Ya estás en una partida/);
  assert.match(textoDe((await e.comando(dos, 'buscar')).original), /Buscando/);
});

test('dos que entran a la vez: una sala; tres: una sala y uno esperando', async () => {
  const gente = ['A', 'B', 'C'].map((uno) => sim.persona(uno));
  const vistas = await Promise.all(gente.map(async (uno) => (await e.comando(uno, 'buscar')).original));
  for (const uno of gente) e.buscando.add(uno);
  await Promise.all(gente.map((uno, i) => e.tocar(uno, vistas[i], 'modos', ['1v1'])));
  await esperar(() => vistas.filter((vista) => /¡Tienes partida!/.test(textoDe(vista))).length === 2, 'dos con partida');
  assert.equal(vistas.filter((vista) => /Buscando/.test(textoDe(vista))).length, 1);
  await sigueIgual(() => sim.salas().length === 1, 'una sola sala');
});

test('doble clic en «Jugar» desde la lista privada: una sala, y las dos respuestas llevan a ella', async () => {
  const ana = sim.persona('Ana');
  const beto = sim.persona('Beto');
  await e.buscar(ana, '1v1');
  const vista = (await e.comando(beto, 'buscar')).original;
  const boton = `jugar:${ana.id}`;
  const [uno, dos] = await Promise.all([e.forzar(beto, structuredClone(vista), boton), e.forzar(beto, structuredClone(vista), boton)]);
  await sigueIgual(() => sim.salas().length === 1, 'una sola sala');
  for (const toque of [uno, dos]) {
    assert.equal(toque.original.flags & 64, 64);
    assert.ok(textoDe(toque.original).includes(`<#${sim.salas()[0].id}>`));
  }
});

test('reto directo: modo común si lo hay; si no, el del otro; y si ya no busca, se dice', async () => {
  const [ana, beto, caro, dani] = ['Ana', 'Beto', 'Caro', 'Dani'].map((uno) => sim.persona(uno));
  await e.buscar(ana, 'ia', '3v3');
  const copia = structuredClone((await e.comando(caro, 'buscar')).original);
  await e.buscar(beto, '3v3');
  const vista = (await e.comando(beto, 'buscar')).original;
  await e.forzar(beto, vista, `jugar:${ana.id}`);
  assert.deepEqual(sim.salas().map((sala) => sala.name), ['🔊┃Alfa · 3v3']);
  await esperar(() => textoDe(e.panel).includes('2 jugando, caben 4 más'), 'queda abierta para los que faltan');

  const tarde = await e.forzar(caro, copia, `jugar:${ana.id}`);
  assert.match(textoDe(tarde.original), /ya no está buscando/);
  // Quien busque ese modo entra en la que está abierta.
  await e.buscar(dani, '3v3');
  assert.equal(sim.salas().length, 1);
  await esperar(() => textoDe(e.panel).includes('3 jugando, caben 3 más'), 'Dani entra');
});

test('co-op: empieza con dos, el tercero entra en la misma y el cuarto espera', async () => {
  const [a, b, c, d] = ['A', 'B', 'C', 'D'].map((uno) => sim.persona(uno));
  await e.buscar(a, 'ia');
  await e.buscar(b, 'ia');
  const [sala] = sim.salas();
  assert.equal(sala.name, '🔊┃Alfa · CO-OP');
  await esperar(() => /Queda sitio para 1 más/.test(textoDe(e.tarjeta(sala.id))), 'queda abierta');
  const { original } = await e.comando(c, 'buscar');
  assert.match(opcion(original, 'ia').description, /Hay sitio en Alfa: entras ya/);
  e.buscando.add(c);
  await e.tocar(c, original, 'modos', ['ia']);
  assert.match(textoDe(original), /¡Tienes partida!/);
  assert.equal(sim.salas().length, 1);
  await esperar(() => sim.mensajesDe(sala.id).some((uno) => uno.suena.usuarios.length === 1 && uno.suena.usuarios[0] === c.id), 'le salta el aviso');
  await e.buscar(d, 'ia');
  assert.equal(sim.salas().length, 1);
  assert.match(textoDe((await e.comando(d, 'buscar')).original), /Buscando: CO-OP/);
});

test('«Falta alguien»: solo ofrece a los que no están, y entra el que estaba en la cola', async () => {
  const [a, b, c, d, suplente] = ['A', 'B', 'C', 'D', 'Suplente'].map((uno) => sim.persona(uno));
  for (const uno of [a, b, c, d]) await e.buscar(uno, '2v2');
  const [sala] = sim.salas();
  for (const uno of [a, b, c]) sim.entrar(uno, sala.id);
  const tarjeta = await esperar(() => e.tarjeta(sala.id), 'mensaje en la sala');
  await esperar(() => textoDe(tarjeta).includes(`Fuera de la sala:** <@${d.id}>`), 'se ve quién falta');
  await e.buscar(suplente, '2v2');
  assert.equal(sim.salas().length, 1);

  const { original } = await e.tocar(a, tarjeta, 'falta');
  assert.deepEqual(menusDe(original)[0].options.map((una) => una.value), [d.id]);
  await e.tocar(a, original, 'falta-quien', [d.id]);
  assert.match(textoDe(original), new RegExp(`entra <@${suplente.id}>`));
  await esperar(() => conMencion(textoDe(tarjeta), suplente) && !conMencion(textoDe(tarjeta), d), 'el suplente está en la ficha');
  assert.match(textoDe((await e.comando(d, 'buscar')).original), /¿A qué juegas\?/, 'el que no vino queda libre');
  assert.match(textoDe((await e.comando(suplente, 'buscar')).original), /Ya estás en una partida/);
});

test('«Falta alguien» sin nadie en la cola deja la sala abierta al siguiente', async () => {
  const [a, b, c] = ['A', 'B', 'C'].map((uno) => sim.persona(uno));
  await e.buscar(a, '1v1');
  await e.buscar(b, '1v1');
  const [sala] = sim.salas();
  sim.entrar(b, sala.id);
  const tarjeta = await esperar(() => e.tarjeta(sala.id), 'mensaje en la sala');
  const { original } = await e.tocar(b, tarjeta, 'falta');
  await e.tocar(b, original, 'falta-quien', [a.id]);
  assert.match(textoDe(original), /Hueco abierto/);
  await esperar(() => textoDe(tarjeta).includes(`La monta <@${b.id}>`), 'pasa a montarla el que queda');
  await e.buscar(c, '1v1');
  assert.equal(sim.salas().length, 1);
  await esperar(() => conMencion(textoDe(tarjeta), c), 'entra el siguiente');
});

test('dejar de buscar y salir de una partida', async () => {
  const [a, b] = ['A', 'B'].map((uno) => sim.persona(uno));
  const suyo = await e.buscar(a, '1v1');
  await esperar(() => e.avisos.length === 1, 'aviso');
  await e.tocar(a, suyo.original, 'dejar');
  assert.match(textoDe(suyo.original), /¿A qué juegas\?/);
  await esperar(() => e.avisos.length === 0, 'el aviso deja de ofrecer una partida');

  await e.buscar(a, '1v1');
  await e.buscar(b, '1v1');
  assert.equal(sim.salas().length, 1);
  const { original } = await e.comando(a, 'buscar');
  await e.tocar(a, original, 'salir');
  assert.match(textoDe(original), /¿A qué juegas\?/);
  await esperar(() => textoDe(e.panel).includes('1 jugando, cabe 1 más'), 'queda un hueco');
  await e.tocar(b, (await e.comando(b, 'buscar')).original, 'salir');
  await esperar(() => sim.salas().length === 0, 'sin jugadores, la sala se cierra');
});

test('con mucha gente buscando, los mensajes siguen cabiendo en Discord', async () => {
  const modos = ['3v3', '2v2'];
  const gente = Array.from({ length: 14 }, (_, i) => sim.persona(`Jugador con un nombre bastante largo ${i}`));
  // De tres en tres modos distintos para que no se emparejen: cada uno busca algo que solo busca él y otro.
  await Promise.all(gente.slice(0, 3).map((uno) => e.buscar(uno, modos[1])));
  await Promise.all(gente.slice(3, 8).map((uno) => e.buscar(uno, modos[0])));
  const { original } = await e.comando(gente[13], 'buscar');
  assert.equal(original.components[0].components.filter((una) => una.type === 9).length, 8);
  assert.equal(sim.salas().length, 0);
});

test('un botón viejo o inventado contesta algo, no se queda colgado', async () => {
  const ana = sim.persona('Ana');
  for (const id of ['no-existe', 'separar:999', 'jugar:123', 'modos', 'confirma:1:1:si', 'gana:x:y', '']) {
    const toque = await e.forzar(ana, e.panel, id, id === 'modos' ? [] : undefined);
    if (toque.tipo === 6) await esperar(() => toque.seguimientos.length === 1, `explicación para «${id}»`);
    else assert.ok(textoDe(toque.original).length > 5, id);
  }
});
