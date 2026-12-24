// El instalador, contra el simulador y un Worker de mentira.

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { REAL, ROL } from './entorno.mjs';
import { nuevoId, Simulador } from './simulador.mjs';

const BOT = join(dirname(fileURLToPath(import.meta.url)), '..');
/** Con la forma de uno de Discord, que el instalador la mira, y sin parecerse a ninguno de verdad. */
const TOKEN = `token.de.prueba-${'x'.repeat(24)}`;
const CLAVE = 'ab'.repeat(32);
const SERVIDOR = REAL.vars.GUILD_ID;
/** Permisos en número de bit: ver, escribir, enlaces, canales, conectar, mover, roles, mencionar. */
const COMPLETOS = [10, 11, 14, 4, 20, 24, 28, 17].reduce((suma, bit) => suma | (1n << BigInt(bit)), 0n);

let sim;
let worker;
let carpeta;
let config;
let fichero;
let contesta = true;
let hayImagenes = true;
const app = nuevoId();
const rolBot = nuevoId();

before(async () => {
  sim = new Simulador({ ids: { servidor: SERVIDOR, app, clave: CLAVE }, token: TOKEN });
  await sim.abrir();
  const { vars } = REAL;
  sim.ponerCanal(vars.CATEGORIA_SALAS, 'En combate', 4);
  sim.ponerCanal(vars.CANAL_PARTIDAS, 'buscar-partida', 0);
  sim.ponerCanal(vars.CANAL_BIENVENIDA, 'bienvenida', 0);
  sim.ponerCanal(vars.CANAL_SALUDO, 'general', 0);
  sim.ponerRol(SERVIDOR, '@everyone', 0);
  Object.entries(ROL).forEach(([nombre, id], i) => sim.ponerRol(id, nombre, i + 1));
  sim.ponerRol(rolBot, 'Sargento', 50);
  sim.roles.get(SERVIDOR).permissions = '0';
  sim.roles.get(rolBot).permissions = String(COMPLETOS);
  sim.miembros.set(app, { user: sim.bot, nick: null, roles: new Set([rolBot]), permisos: 0n, joined_at: new Date().toISOString() });
  sim.permiteMiembros = false;

  worker = createServer((peticion, respuesta) => {
    if (peticion.url === '/salud') respuesta.end(JSON.stringify({ gateway: 'conectado', roles_que_faltan: [] }));
    else if (peticion.url.startsWith('/img/')) respuesta.writeHead(hayImagenes ? 200 : 404).end();
    else respuesta.end(JSON.stringify({ type: contesta ? 1 : 99 }));
  });
  await new Promise((listo) => worker.listen(0, '127.0.0.1', listo));
  sim.probarDireccion = async (url) => (await (await fetch(url, { method: 'POST', body: '{"type":1}' })).json()).type === 1;

  carpeta = mkdtempSync(join(tmpdir(), 'sargento-'));
  config = join(carpeta, 'wrangler.jsonc');
  const original = readFileSync(join(BOT, 'wrangler.jsonc'), 'utf8');
  writeFileSync(
    config,
    original
      .replace(/"DISCORD_API": "[^"]*"/, `"DISCORD_API": "${sim.url}"`)
      .replace(/"(IMAGEN_\w+)": "[^"]*"/g, `"$1": "${direccion()}/img/$1.jpg"`)
      .replace(/"(APP_ID|PUBLIC_KEY)": "[^"]*"/g, '"$1": ""'),
  );
  fichero = join(carpeta, 'token.txt');
  writeFileSync(fichero, `\uFEFF${TOKEN}\r\n`);
});
after(async () => {
  worker.close();
  await sim.cerrar();
  rmSync(carpeta, { recursive: true, force: true });
});

function instalar(...argumentos) {
  return new Promise((listo) => {
    execFile(process.execPath, [join(BOT, 'scripts/instalar.mjs'), '--config', config, ...argumentos], (error, stdout, stderr) => {
      const salida = stdout + stderr;
      assert.ok(!salida.replaceAll('\0', '').includes(TOKEN), 'el token no sale nunca');
      listo({ codigo: error?.code ?? 0, salida });
    });
  });
}
function direccion() {
  return `http://127.0.0.1:${worker.address().port}`;
}

test('sin token, con uno que no vale o con uno dentro del repositorio, se para y lo explica', async () => {
  assert.match((await instalar()).salida, /Falta --token/);
  assert.match((await instalar('--token', join(carpeta, 'no-esta.txt'))).salida, /No existe el fichero/);
  const malo = join(carpeta, 'malo.txt');
  writeFileSync(malo, 'otro.token.caducado');
  const { codigo, salida } = await instalar('--token', malo);
  assert.equal(codigo, 1);
  assert.match(salida, /Discord no acepta ese token/);
  assert.ok(!salida.includes('caducado'));

  const dentro = join(BOT, 'pruebas/.tmp/token-de-prueba.txt');
  mkdirSync(dirname(dentro), { recursive: true });
  writeFileSync(dentro, TOKEN);
  assert.match((await instalar('--token', dentro)).salida, /dentro del repositorio/);
  rmSync(dentro);
});

test('con el fichero mal guardado, sin conexión o con una opción mal escrita lo dice en una frase, sin enseñar el token', async () => {
  const enUnaFrase = async (...argumentos) => {
    const { codigo, salida } = await instalar(...argumentos);
    assert.equal(codigo, 1);
    assert.equal(salida.trim().split('\n').length, 1, salida);
    return salida;
  };
  const utf16 = join(carpeta, 'utf16.txt');
  writeFileSync(utf16, Buffer.from(TOKEN, 'utf16le'));
  assert.match(await enUnaFrase('--token', utf16), /no es un token de Discord\..* guardado en UTF-8/);
  assert.match(await enUnaFrase('--tokn', fichero), /No entiendo esas opciones/);
  assert.match(await enUnaFrase(TOKEN), /No entiendo esas opciones/);
  assert.match(await enUnaFrase('--token', TOKEN), /Ahí va la ruta del fichero, no el token/);

  const sinRed = join(carpeta, 'sin-red.jsonc');
  writeFileSync(sinRed, readFileSync(config, 'utf8').replace(sim.url, 'http://127.0.0.1:9/api/v10'));
  assert.match(await enUnaFrase('--token', fichero, '--config', sinRed), /No llego a Discord \(\w+\)\. Mira si hay conexión y repite/);

  // Lo que guarda PowerShell con «>» lleva marca de inicio, y ese sí vale.
  writeFileSync(utf16, Buffer.from(`\uFEFF${TOKEN}\r\n`, 'utf16le'));
  assert.match((await instalar('--token', utf16)).salida, /✓ Token válido/);
});

test('si el bot aún no está en el servidor, da la invitación con los permisos justos', async () => {
  sim.autorizada = false;
  const { codigo, salida } = await instalar('--token', fichero);
  sim.autorizada = true;
  assert.equal(codigo, 1);
  assert.match(salida, /todavía no está en el servidor/);
  const permisos = BigInt(/permissions=(\d+)/.exec(salida)[1]);
  assert.equal(permisos, COMPLETOS);
  assert.equal(permisos & 8n, 0n, 'sin Administrador');
  assert.ok(salida.includes(`client_id=${app}`) && salida.includes(`guild_id=${SERVIDOR}`));
});

test('rellena la configuración sin perder los comentarios, enciende el permiso y registra los comandos', async () => {
  const { codigo, salida } = await instalar('--token', fichero);
  assert.equal(codigo, 0, salida);
  const texto = readFileSync(config, 'utf8');
  assert.ok(texto.includes(`"APP_ID": "${app}"`) && texto.includes(`"PUBLIC_KEY": "${CLAVE}"`));
  assert.ok(texto.includes('// El único secreto'));
  assert.ok(!texto.includes(TOKEN));
  assert.equal(sim.aplicacion.flags & (1 << 15), 1 << 15);
  assert.deepEqual(sim.comandos.map((uno) => uno.name), ['buscar', 'sala', 'roles', 'soldado', 'ranking', 'ficha', 'duda', 'panel', 'ajustes']);
  assert.match(salida, /Tiene los permisos y el puesto que necesita/);
  assert.match(salida, /✓ IMAGEN_PANEL se ve desde fuera\n✓ IMAGEN_BIENVENIDA se ve desde fuera/);
  assert.match(salida, /Falta: desplegar/);
});

test('avisa si las imágenes no se ven todavía desde fuera, y sigue con lo demás', async () => {
  hayImagenes = false;
  const { codigo, salida } = await instalar('--token', fichero);
  hayImagenes = true;
  assert.equal(codigo, 0, salida);
  for (const imagen of ['IMAGEN_PANEL', 'IMAGEN_BIENVENIDA']) {
    assert.ok(salida.includes(`⚠️ ${imagen} no está en ${direccion()}/img/${imagen}.jpg (404). Súbela a GitHub antes de desplegar.`), salida);
  }
});

test('repetirlo con --url pone la dirección, la descripción y el icono; y otra vez, igual', async (t) => {
  if (!existsSync(join(BOT, 'img/icono.png'))) return t.skip('falta img/icono.png');
  for (let vez = 0; vez < 2; vez++) {
    const { codigo, salida } = await instalar('--token', fichero, '--url', direccion());
    assert.equal(codigo, 0, salida);
    assert.equal(sim.aplicacion.interactions_endpoint_url, `${direccion()}/interactions`);
    assert.ok(sim.aplicacion.description.length > 20 && sim.aplicacion.description.length <= 400);
    assert.equal(sim.aplicacion.icon, 'huella-del-icono');
    assert.equal(sim.bot.avatar, 'huella-del-avatar');
  }
  assert.equal(sim.pedidas('PATCH', /^\/users\/@me$/).length, 1, 'el avatar, una sola vez: Discord deja cambiarlo muy poco');
});

test('si Discord prueba la dirección y no le vale, lo explica', async (t) => {
  if (!existsSync(join(BOT, 'img/icono.png'))) return t.skip('falta img/icono.png');
  contesta = false;
  const { codigo, salida } = await instalar('--token', fichero, '--url', direccion());
  contesta = true;
  assert.equal(codigo, 1);
  assert.match(salida, /Discord ha probado la dirección y no le vale/);
  assert.match((await instalar('--token', fichero, '--url', 'http://sargento.example')).salida, /https/);
});

test('avisa si su rol está por debajo de los que reparte o si no puede escribir en un canal', async () => {
  sim.roles.get(rolBot).position = 0;
  sim.canales.get(REAL.vars.CANAL_BIENVENIDA).permission_overwrites = [{ id: SERVIDOR, type: 0, allow: '0', deny: String(1 << 11) }];
  const { salida } = await instalar('--token', fichero);
  for (const rol of ['BLUFOR', 'Parches', 'Soldado', 'Bots']) assert.match(salida, new RegExp(`por debajo de ${rol}:`));
  assert.match(salida, /En «bienvenida» le falta: Enviar mensajes/);
  assert.doesNotMatch(salida, /En «buscar-partida» le falta/);
  // Un permiso puesto para su rol manda sobre el de todos.
  sim.canales.get(REAL.vars.CANAL_BIENVENIDA).permission_overwrites.push({ id: rolBot, type: 0, allow: String(1 << 11), deny: '0' });
  sim.roles.get(rolBot).position = 50;
  assert.match((await instalar('--token', fichero)).salida, /Tiene los permisos/);
});
