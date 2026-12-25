// Arranca el bot de verdad (con `wrangler dev`) contra el simulador, y hace de gente que pulsa.

import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { createWriteStream, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';
import { setTimeout as pausa } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { botonesDe, menusDe, nuevoId, pieza, piezasDe, Simulador, textoDe, validarMensaje } from './simulador.mjs';

const BOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const WRANGLER = join(BOT, 'node_modules/wrangler/bin/wrangler.js');
/** Lo que da Discord para contestar. */
const PLAZO = 3000;
const V2 = 32768;
const EFIMERO = 64;

/** La configuración de verdad, para que las pruebas pasen por los mismos ids que el servidor. */
export function leerWrangler() {
  const texto = readFileSync(join(BOT, 'wrangler.jsonc'), 'utf8');
  return JSON.parse(texto.replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*/g, (_, cadena) => cadena ?? ''));
}

export const REAL = leerWrangler();
export const ROL = Object.fromEntries(
  [
    ...REAL.vars.ROLES.bando,
    ...REAL.vars.ROLES.avisos,
    ...REAL.vars.ROLES.intocables,
    { nombre: 'Soldado', id: REAL.vars.ROL_SOLDADO },
    { nombre: 'Bots', id: REAL.vars.ROL_BOTS },
  ].map((rol) => [rol.nombre, rol.id]),
);
export const CANTINA = '1585637396261634999';
export const SQUAD_1 = '1585637396261634998';

export async function esperar(condicion, que, limite = 6000) {
  const hasta = Date.now() + limite;
  for (;;) {
    const valor = await condicion();
    if (valor) return valor;
    if (Date.now() > hasta) assert.fail(`No ha pasado a tiempo: ${que}`);
    await pausa(15);
  }
}

/** Para comprobar que algo NO pasa: se espera un rato y se mira que siga igual. */
export async function sigueIgual(condicion, que, rato = 400) {
  const hasta = Date.now() + rato;
  while (Date.now() < hasta) {
    assert.ok(await condicion(), `Ha cambiado y no debía: ${que}`);
    await pausa(25);
  }
}

function puertoLibre() {
  return new Promise((listo) => {
    const prueba = createServer().listen(0, '127.0.0.1', () => {
      const { port } = prueba.address();
      prueba.close(() => listo(port));
    });
  });
}

/** Con `manual`, las páginas de esa carpeta en vez de las inventadas para las pruebas. */
export async function montar(nombre, { vars = {}, preparar, manual = join(BOT, 'pruebas/manual') } = {}) {
  const entorno = new Entorno(nombre, vars, manual);
  await entorno.abrir(preparar);
  return entorno;
}

class Entorno {
  buscando = new Set();
  tiempos = [];

  constructor(nombre, vars, manual) {
    this.nombre = nombre;
    this.manual = manual;
    this.carpeta = join(BOT, 'pruebas/.tmp', nombre);
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    this.privada = privateKey;
    this.publica = Buffer.from(publicKey.export({ format: 'jwk' }).x, 'base64url').toString('hex');
    this.app = nuevoId();
    this.token = `prueba-${randomBytes(12).toString('hex')}`;
    this.vars = vars;
  }

  async abrir(preparar) {
    const { vars } = REAL;
    const sim = new Simulador({ ids: { servidor: vars.GUILD_ID, app: this.app, clave: this.publica }, token: this.token });
    this.sim = sim;
    await sim.abrir();

    sim.ponerCanal(vars.CATEGORIA_SALAS, 'En combate', 4);
    sim.ponerCanal(vars.CANAL_PARTIDAS, 'buscar-partida', 0);
    sim.ponerCanal(vars.CANAL_BIENVENIDA, 'bienvenida', 0);
    sim.ponerCanal(vars.CANAL_SALUDO, 'general', 0);
    sim.ponerCanal(vars.CANAL_FORO, 'dudas', 15);
    sim.ponerCanal(CANTINA, '🍺┃Cantina', 2, vars.CATEGORIA_SALAS);
    sim.ponerCanal(SQUAD_1, '🪖┃Squad 1', 2, vars.CATEGORIA_SALAS);
    // En el orden del servidor, de abajo arriba: el rol del bot, por debajo de los que mandan y por encima de los que reparte.
    ['Bots', 'Soldado', 'Parches', 'Avisos de partida', 'REBELS', 'REDFOR', 'BLUFOR'].forEach((rol, i) => sim.ponerRol(ROL[rol], rol, i + 1));
    sim.deSerie = (bot) => [bot ? ROL.Bots : ROL.Soldado];
    sim.ponerBot(10);
    ['Creador', 'Moderador', 'Admin'].forEach((rol, i) => sim.ponerRol(ROL[rol], rol, 11 + i));
    preparar?.(sim);

    rmSync(this.carpeta, { recursive: true, force: true });
    mkdirSync(join(this.carpeta, 'ia'), { recursive: true });
    cpSync(join(BOT, 'src'), join(this.carpeta, 'src'), { recursive: true });
    cpSync(join(BOT, 'pruebas/entrada.ts'), join(this.carpeta, 'entrada.ts'));
    execFileSync(process.execPath, [
      join(BOT, 'scripts/generar-manual.mjs'),
      '--de', this.manual,
      '--a', join(this.carpeta, 'src/manual.generado.ts'),
    ]);

    const { ai: _ai, build: _build, $schema: _esquema, ...resto } = REAL;
    const configuracion = {
      ...resto,
      name: `sargento-${this.nombre}`,
      main: 'entrada.ts',
      services: [{ binding: 'AI', service: `ia-${this.nombre}` }],
      vars: {
        ...vars,
        APP_ID: this.app,
        PUBLIC_KEY: this.publica,
        DISCORD_API: sim.url,
        SEG_PANEL: '0.08',
        SEG_AVISO: '1',
        SEG_LATIDO: '0.3',
        SEG_REINTENTO: '0.05',
        SEG_SALA_VACIA: '60',
        SEG_SALA_SIN_ESTRENAR: '60',
        ...this.vars,
      },
    };
    writeFileSync(join(this.carpeta, 'wrangler.json'), JSON.stringify(configuracion, null, 2));
    writeFileSync(join(this.carpeta, '.dev.vars'), `DISCORD_TOKEN=${this.token}\n`);
    writeFileSync(
      join(this.carpeta, 'ia/wrangler.json'),
      JSON.stringify({
        name: `ia-${this.nombre}`,
        main: '../../../ia.ts',
        compatibility_date: REAL.compatibility_date,
        vars: { SIMULADOR: `http://127.0.0.1:${sim.puerto}` },
      }),
    );
    await this.arrancar();
  }

  async arrancar() {
    // Entre que se elige un puerto y se abre puede quitárnoslo otro: una segunda oportunidad.
    if ((await this.#lanzar()) || (await this.#lanzar())) return;
    assert.fail(`wrangler dev no arranca; mira ${join(this.carpeta, 'registro.txt')}`);
  }

  async #lanzar() {
    this.puerto = await puertoLibre();
    const registro = createWriteStream(join(this.carpeta, 'registro.txt'), { flags: 'a' });
    this.proceso = spawn(
      process.execPath,
      [
        WRANGLER, 'dev',
        '-c', join(this.carpeta, 'wrangler.json'),
        '-c', join(this.carpeta, 'ia/wrangler.json'),
        '--port', String(this.puerto),
        '--ip', '127.0.0.1',
        '--inspector-port', String(await puertoLibre()),
        '--persist-to', join(this.carpeta, 'estado'),
        '--local', '--test-scheduled', '--show-interactive-dev-session=false',
      ],
      {
        cwd: this.carpeta,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
          ...process.env,
          CI: '1',
          NO_COLOR: '1',
          WRANGLER_SEND_METRICS: 'false',
          // Cada entorno, aislado: que no se vean entre ellos ni toquen nada fuera de su carpeta.
          WRANGLER_REGISTRY_PATH: join(this.carpeta, 'registro-dev'),
          WRANGLER_LOG_PATH: join(this.carpeta, 'wrangler.log'),
        },
      },
    );
    this.proceso.stdout.pipe(registro, { end: false });
    this.proceso.stderr.pipe(registro, { end: false });
    let muerto = false;
    this.proceso.once('exit', () => (muerto = true));
    await esperar(
      async () => muerto || fetch(`http://127.0.0.1:${this.puerto}/`).then((una) => una.status === 404, () => false),
      'arranca wrangler dev',
      60_000,
    );
    return !muerto;
  }

  /** Un corte de luz: se mata sin avisar. Lo que no estuviera guardado se pierde. */
  async parar() {
    if (this.proceso.exitCode !== null) return;
    const fin = new Promise((listo) => this.proceso.once('exit', listo));
    if (process.platform === 'win32') execFileSync('taskkill', ['/PID', String(this.proceso.pid), '/T', '/F'], { stdio: 'ignore' });
    else this.proceso.kill('SIGKILL');
    await fin;
  }

  async cerrar() {
    await this.parar();
    await this.sim.cerrar();
    // Sin descontar nada: un parón del ordenador alarga unas pocas respuestas, y un bot lento las alarga todas.
    const normal = this.tiempos.sort((a, b) => a - b)[this.tiempos.length >> 1] ?? 0;
    assert.ok(normal < 500, `el bot va lento: la mitad de las respuestas pasan de ${normal} ms`);
  }

  /** Los bloques del manual que lleva dentro el bot que se está probando. */
  get bloques() {
    const modulo = readFileSync(join(this.carpeta, 'src/manual.generado.ts'), 'utf8');
    return JSON.parse(modulo.slice(modulo.indexOf('= [') + 2, modulo.lastIndexOf(';')));
  }

  get registro() {
    return readFileSync(join(this.carpeta, 'registro.txt'), 'utf8');
  }

  /** Cuando el gateway está conectado, el panel publicado y «Crear sala» en su sitio. */
  async preparado() {
    await fetch(`http://127.0.0.1:${this.puerto}/salud`);
    await esperar(() => [...this.sim.gateway.sesiones.values()].some((una) => una.conexion) && this.sim.gateway.latidos > 0, 'conecta el gateway', 10_000);
    await esperar(() => this.panel, 'publica el panel');
    await esperar(() => this.crear, 'crea «Crear sala»');
  }

  /** Lo que diría `/salud` si no se guardara unos segundos. */
  async salud(condicion, que) {
    let ultima;
    await esperar(
      async () => {
        ultima = await (await fetch(`http://127.0.0.1:${this.puerto}/`, { headers: { 'X-Ahora': '1' } })).json();
        return condicion(ultima);
      },
      `/salud: ${que}`,
      10_000,
    );
    return ultima;
  }

  /** Lo que hace el cron de cada cinco minutos. */
  async perroGuardian() {
    const respuesta = await fetch(`http://127.0.0.1:${this.puerto}/__scheduled?cron=*/5+*+*+*+*`);
    assert.equal(respuesta.status, 200);
  }

  // --- Lo que se ve -------------------------------------------------------------------------------------------

  /** Tiene que haber uno. Al cambiarlo por otro hay dos un instante. */
  get paneles() {
    return this.sim.mensajesDe(REAL.vars.CANAL_PARTIDAS).filter((mensaje) => pieza(mensaje, 'avisos'));
  }

  get panel() {
    return this.paneles[0];
  }

  /** Los mensajes con mención al rol. */
  get avisos() {
    return this.sim.mensajesDe(REAL.vars.CANAL_PARTIDAS).filter((mensaje) => !pieza(mensaje, 'avisos') && textoDe(mensaje).includes('busca partida'));
  }

  get crear() {
    return [...this.sim.canales.values()].find((canal) => canal.name === '🆕┃Crear sala')?.id;
  }

  /** El mensaje fijo de una sala. */
  tarjeta(canal) {
    return this.sim.mensajesDe(canal)[0];
  }

  // --- Lo que hace la gente ---------------------------------------------------------------------------------------

  async enviar(cuerpo, { firma, momento = String(Math.floor(Date.now() / 1000)), cabeceras = {} } = {}) {
    const texto = JSON.stringify(cuerpo);
    const buena = sign(null, Buffer.from(momento + texto), this.privada).toString('hex');
    return fetch(`http://127.0.0.1:${this.puerto}/interactions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Signature-Ed25519': firma ?? buena, 'X-Signature-Timestamp': momento, ...cabeceras },
      body: texto,
    });
  }

  /**
   * Cuánto tarda el bot en contestar. Con el ordenador cargado (el disco al 100 %, por ejemplo) se para todo, hasta
   * una página que no hace nada: se mide una de esas a la vez y lo que tarde se descuenta, porque no es del bot.
   */
  async #cronometrar(trabajo) {
    const antes = Date.now();
    let paron = 0;
    let termina = false;
    const respuesta = trabajo().finally(() => (termina = true));
    await Promise.race([respuesta, pausa(300)]);
    while (!termina) {
      const desde = Date.now();
      await fetch(`http://127.0.0.1:${this.puerto}/`);
      const tardado = Date.now() - desde;
      if (tardado > 50) paron += tardado;
      await Promise.race([respuesta, pausa(50)]);
    }
    const total = Date.now() - antes;
    this.tiempos.push(total);
    if (paron > 500) console.log(`# El ordenador se ha parado ${paron} ms durante una respuesta de ${total} ms.`);
    return { respuesta: await respuesta, ms: Math.max(0, total - paron) };
  }

  async #interactuar(quien, tipo, datos, mensaje, canal = REAL.vars.CANAL_PARTIDAS) {
    const token = `tok${randomBytes(20).toString('hex')}`;
    const toque = { token, canal, contestada: false, original: null, seguimientos: [] };
    this.sim.tokens.set(token, toque);

    const interaccion = {
      id: nuevoId(),
      application_id: this.app,
      type: tipo,
      token,
      version: 1,
      guild_id: REAL.vars.GUILD_ID,
      channel_id: canal,
      member: this.sim.verMiembro(quien.id),
      ...(mensaje ? { message: { id: mensaje.id, channel_id: canal, flags: mensaje.flags } } : {}),
      data: datos,
    };
    const { respuesta, ms } = await this.#cronometrar(() => this.enviar(interaccion));
    toque.ms = ms;
    assert.equal(respuesta.status, 200, `la interacción devuelve ${respuesta.status}`);
    assert.ok(toque.ms < PLAZO, `ha tardado ${toque.ms} ms: Discord ya habría dicho que ha fallado`);

    const { type, data } = await respuesta.json();
    toque.tipo = type;
    if (type === 8) return { ...toque, opciones: data.choices };
    if (type === 4) {
      validarMensaje(data);
      toque.original = { id: nuevoId(), canal, components: data.components, flags: data.flags };
    } else if (type === 5) {
      assert.ok([0, EFIMERO].includes(data.flags), 'al diferir solo vale el flag de privado');
      toque.original = { id: nuevoId(), canal, components: [], flags: data.flags | V2, pensando: true };
    } else {
      assert.equal(tipo, 3, 'editar solo vale para un botón');
      toque.original = mensaje;
      if (type === 7) {
        validarMensaje(data, { editando: true });
        mensaje.components = data.components;
      }
    }
    toque.contestada = true;
    // Lo que al final es solo para quien pregunta llega aparte: el «está pensando…», que lo ven todos, se borra.
    const llega = () => (toque.original ? !toque.original.pensando : toque.seguimientos.length > 0);
    if (type === 5) await esperar(llega, 'llega la respuesta diferida', 20_000);
    return toque;
  }

  /** Pulsa un botón que esté en ese mensaje, o elige en un desplegable. */
  tocar(quien, mensaje, boton, valores) {
    const una = pieza(mensaje, boton);
    assert.ok(una, `no hay «${boton}» en:\n${textoDe(mensaje)}`);
    if (valores) {
      const posibles = una.options.map((opcion) => opcion.value);
      assert.ok(valores.every((valor) => posibles.includes(valor)), `${valores} no está entre ${posibles}`);
    }
    return this.forzar(quien, mensaje, una.custom_id, valores);
  }

  /** Lo mismo, sin mirar si el botón existe: es lo que haría un cliente trucado. */
  forzar(quien, mensaje, custom_id, valores) {
    const datos = { custom_id, component_type: valores ? 3 : 2, ...(valores ? { values: valores } : {}) };
    return this.#interactuar(quien, 3, datos, mensaje, mensaje.canal);
  }

  comando(quien, nombre, opciones = {}, resueltos) {
    return this.#interactuar(quien, 2, {
      id: nuevoId(),
      name: nombre,
      type: 1,
      options: Object.entries(opciones).map(([name, value]) => ({ name, value, type: typeof value === 'boolean' ? 5 : 3 })),
      ...(resueltos ? { resolved: resueltos } : {}),
    });
  }

  async autocompletar(quien, nombre, opcion, escrito) {
    const datos = { id: nuevoId(), name: nombre, type: 1, options: [{ name: opcion, value: escrito, type: 3, focused: true }] };
    return (await this.#interactuar(quien, 4, datos)).opciones;
  }

  /** Marca los modos en el desplegable del panel. */
  async buscar(quien, ...modos) {
    this.buscando.add(quien);
    return this.tocar(quien, this.panel, 'modos', modos);
  }

  /** Deja el servidor como al principio: nadie en voz, nadie buscando y ninguna sala. */
  async limpiar() {
    for (const usuario of [...this.sim.voz.keys()]) this.sim.salir({ id: usuario });
    for (const sala of this.sim.salas()) if (this.sim.canales.has(sala.id)) this.sim.borrarCanal(sala.id);
    await esperar(() => !this.sim.salas().length, 'se cierran las salas');
    for (const quien of this.buscando) {
      if (!this.sim.miembros.has(quien.id)) continue;
      const { original } = await this.comando(quien, 'buscar');
      if (pieza(original, 'dejar')) await this.tocar(quien, original, 'dejar');
    }
    this.buscando.clear();
    await esperar(() => {
      const texto = textoDe(this.panel);
      return texto.includes('Nadie todavía') && !texto.includes('En partida');
    }, 'el panel queda vacío');
    await esperar(() => !this.avisos.length, 'no queda ningún aviso suelto en el canal');
  }
}

/** Los equipos que pone en el mensaje de una sala: `[[ids del 1], [ids del 2]]`. */
export function equiposDe(tarjeta) {
  const lineas = textoDe(tarjeta).split('\n');
  return [1, 2].map((n) => {
    const linea = lineas.find((una) => una.includes(`**Equipo ${n}**`));
    assert.ok(linea, `no hay equipo ${n} en:\n${lineas.join('\n')}`);
    return [...linea.matchAll(/<@(\d+)>/g)].map((una) => una[1]);
  });
}

export const menciona = (mensaje, quien) => textoDe(mensaje).includes(`<@${quien.id}>`);

export { botonesDe, menusDe, pausa, pieza, piezasDe, textoDe };
