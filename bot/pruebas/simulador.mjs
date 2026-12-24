// Un Discord de mentira, en memoria: API REST con estado y gateway por WebSocket. Rechaza lo que
// Discord rechazaría (mensajes demasiado largos, botones repetidos, menciones sin declarar, roles por
// encima del bot…), para que un mensaje mal hecho falle aquí y no en el servidor de verdad.

import { createServer } from 'node:http';
import { WebSocketServer } from 'ws';

const EPOCA = 1_420_070_400_000n;
let contador = 0n;

/** Ids como los de Discord, con la fecha dentro. */
export function nuevoId(cuando = Date.now()) {
  contador = (contador + 1n) % 4096n;
  return String(((BigInt(cuando) - EPOCA) << 22n) | contador);
}
const fechaDe = (id) => Number((BigInt(id) >> 22n) + EPOCA);

const EFIMERO = 64;
const CALLADO = 4096;
const V2 = 32768;
const INTENT_MIEMBROS = 1 << 1;
/** «Server Members Intent», en las marcas de la aplicación. */
const MARCA_MIEMBROS = 1 << 15;

export class ErrorApi extends Error {
  constructor(estado, codigo, mensaje, detalle = {}) {
    super(mensaje);
    this.estado = estado;
    this.codigo = codigo;
    this.detalle = detalle;
  }
}

// --- Reglas de los mensajes ---------------------------------------------------------------------------

function exigir(condicion, mensaje) {
  if (!condicion) throw new ErrorApi(400, 50035, `Invalid Form Body: ${mensaje}`);
}

function largo(texto, minimo, maximo, que) {
  exigir(typeof texto === 'string' && texto.length >= minimo && texto.length <= maximo, `${que}: ${texto?.length} caracteres`);
}

/** Comprueba un mensaje con las reglas de Components V2. `enCanal`: se publica suelto, no contesta a un toque. */
export function validarMensaje(mensaje, { editando = false, enCanal = false } = {}) {
  exigir(!('content' in mensaje) && !('embeds' in mensaje), 'con Components V2 no puede haber content ni embeds');
  if (!editando || 'flags' in mensaje) exigir((mensaje.flags & V2) !== 0, 'falta IS_COMPONENTS_V2');
  // Privada solo puede ser una respuesta; callado, un mensaje al publicarse. Al editar ya no se cambia ninguna.
  const admite = V2 | (editando ? 0 : enCanal ? CALLADO : EFIMERO);
  exigir((mensaje.flags & ~admite) === 0, `flags ${mensaje.flags}`);

  const menciones = mensaje.allowed_mentions;
  exigir(menciones && Array.isArray(menciones.parse), 'falta allowed_mentions');
  exigir(menciones.parse.length === 0, 'allowed_mentions.parse tiene que ir vacío');
  exigir((menciones.users ?? []).length <= 100, 'más de 100 menciones');

  const ids = new Set();
  let piezas = 0;
  let letras = 0;

  const boton = (pieza) => {
    exigir([1, 2, 3, 4, 5].includes(pieza.style), 'estilo de botón');
    largo(pieza.label, 1, 80, 'label de botón');
    if (pieza.style === 5) {
      exigir(/^https:\/\//.test(pieza.url) && !pieza.custom_id, 'botón de enlace');
      return;
    }
    largo(pieza.custom_id, 1, 100, 'custom_id');
    exigir(!ids.has(pieza.custom_id), `custom_id repetido: ${pieza.custom_id}`);
    ids.add(pieza.custom_id);
  };

  const mirar = (pieza, padre) => {
    piezas++;
    switch (pieza.type) {
      case 1: {
        exigir(padre === null || padre === 17, 'fila en mal sitio');
        const hijos = pieza.components;
        exigir(hijos.length >= 1, 'fila vacía');
        const botones = hijos.every((uno) => uno.type === 2);
        exigir(botones ? hijos.length <= 5 : hijos.length === 1 && hijos[0].type === 3, 'fila: 5 botones o 1 desplegable');
        for (const uno of hijos) mirar(uno, 1);
        return;
      }
      case 2:
        exigir(padre === 1 || padre === 9, 'botón suelto');
        boton(pieza);
        return;
      case 3: {
        exigir(padre === 1, 'desplegable suelto');
        largo(pieza.custom_id, 1, 100, 'custom_id');
        exigir(!ids.has(pieza.custom_id), `custom_id repetido: ${pieza.custom_id}`);
        ids.add(pieza.custom_id);
        const { options: opciones, min_values: minimo = 1, max_values: maximo = 1 } = pieza;
        exigir(opciones.length >= 1 && opciones.length <= 25, `${opciones.length} opciones`);
        exigir(minimo >= 0 && maximo >= 1 && minimo <= maximo && maximo <= opciones.length, `min ${minimo} y max ${maximo}`);
        exigir(new Set(opciones.map((una) => una.value)).size === opciones.length, 'opciones repetidas');
        exigir(opciones.filter((una) => una.default).length <= maximo, 'demasiadas marcadas');
        if (pieza.placeholder !== undefined) largo(pieza.placeholder, 0, 150, 'placeholder');
        for (const una of opciones) {
          largo(una.label, 1, 100, 'label de opción');
          largo(una.value, 1, 100, 'value de opción');
          if (una.description !== undefined) largo(una.description, 1, 100, 'description de opción');
        }
        return;
      }
      case 9:
        exigir(pieza.components.length >= 1 && pieza.components.length <= 3, 'sección: de 1 a 3 textos');
        exigir(pieza.components.every((uno) => uno.type === 10), 'sección: solo textos');
        exigir(pieza.accessory && [2, 11].includes(pieza.accessory.type), 'sección sin accesorio');
        for (const uno of pieza.components) mirar(uno, 9);
        mirar(pieza.accessory, 9);
        return;
      case 10:
        largo(pieza.content, 1, 4000, 'texto');
        letras += pieza.content.length;
        return;
      case 11:
        exigir(padre === 9 && /^https:\/\//.test(pieza.media.url), 'miniatura');
        return;
      case 12:
        exigir(pieza.items.length >= 1 && pieza.items.length <= 10, 'galería');
        for (const uno of pieza.items) exigir(/^https:\/\//.test(uno.media.url), 'imagen sin https');
        return;
      case 14:
        return;
      case 17:
        exigir(padre === null && pieza.components.length >= 1, 'contenedor');
        for (const uno of pieza.components) mirar(uno, 17);
        return;
      default:
        exigir(false, `pieza de tipo ${pieza.type}`);
    }
  };
  exigir(Array.isArray(mensaje.components) && mensaje.components.length >= 1, 'mensaje vacío');
  for (const pieza of mensaje.components) mirar(pieza, null);
  exigir(piezas <= 40, `${piezas} piezas`);
  exigir(letras <= 4000, `${letras} letras en total`);
}

const esPng = (dato) => /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(dato);

export function validarComandos(comandos) {
  exigir(Array.isArray(comandos) && comandos.length <= 100, 'comandos');
  exigir(new Set(comandos.map((uno) => uno.name)).size === comandos.length, 'comandos repetidos');
  const nombrar = ({ name, description }) => {
    exigir(/^[-_\p{L}\p{N}]{1,32}$/u.test(name) && name === name.toLowerCase(), `nombre ${name}`);
    largo(description, 1, 100, `description de ${name}`);
  };
  for (const comando of comandos) {
    nombrar(comando);
    const opciones = comando.options ?? [];
    exigir(opciones.length <= 25, 'demasiadas opciones');
    let opcional = false;
    for (const una of opciones) {
      nombrar(una);
      exigir(!(una.required && opcional), 'las obligatorias van primero');
      opcional ||= !una.required;
      exigir(!(una.autocomplete && una.choices), 'autocompletar y lista cerrada a la vez');
      exigir((una.choices ?? []).length <= 25, 'demasiadas opciones cerradas');
    }
  }
}

// --- Leer mensajes --------------------------------------------------------------------------------------

function* recorrer(piezas) {
  for (const pieza of piezas) {
    yield pieza;
    if (pieza.components) yield* recorrer(pieza.components);
    if (pieza.accessory) yield* recorrer([pieza.accessory]);
  }
}

export const piezasDe = (mensaje) => [...recorrer(mensaje?.components ?? [])];
export const textoDe = (mensaje) => piezasDe(mensaje).filter((una) => una.type === 10).map((una) => una.content).join('\n');
export const botonesDe = (mensaje) => piezasDe(mensaje).filter((una) => una.type === 2);
export const menusDe = (mensaje) => piezasDe(mensaje).filter((una) => una.type === 3);
export const pieza = (mensaje, id) => piezasDe(mensaje).find((una) => una.custom_id === id || una.custom_id?.startsWith(`${id}:`));

// --- El servidor -------------------------------------------------------------------------------------------

export class Simulador {
  canales = new Map();
  mensajes = new Map();
  roles = new Map();
  miembros = new Map();
  voz = new Map();
  /** Respuestas a interacciones, por su token. */
  tokens = new Map();
  peticiones = [];
  /** Averías puestas a propósito por una prueba. */
  averias = [];
  /** Lo que contesta la IA de mentira, y lo que le han pedido. */
  ia = { responder: () => 'Respuesta de prueba.', pedidos: [] };
  /** Con `mudo` acepta la conexión y no dice nada más. */
  gateway = { admite: true, admiteReanudar: true, conAck: true, mudo: false, sesiones: new Map(), saludos: [], latidos: 0, conexiones: new Set() };
  creadosPorElBot = new Set();
  /** Los roles que ya lleva quien estaba en el servidor de antes, según sea bot o no. Quien acaba de llegar, ninguno. */
  deSerie = () => [];
  /** Desde esta edad no deja editar un mensaje. Discord deja unas cuantas ediciones más, pero no dice cuántas. */
  viejo = 60 * 60_000;
  /** Para probar el instalador: comandos registrados, si el bot está en el servidor y cómo se comprueba su dirección. */
  comandos = null;
  autorizada = true;
  probarDireccion = async () => true;

  constructor({ ids, token, latido = 1000 }) {
    this.ids = ids;
    this.token = token;
    this.latido = latido;
    this.bot = { id: ids.app, username: 'Sargento', bot: true };
    this.aplicacion = {
      id: ids.app, name: 'Sargento', verify_key: ids.clave, flags: MARCA_MIEMBROS, description: '', interactions_endpoint_url: null,
    };
  }

  /** El interruptor «Server Members Intent» del portal. */
  get permiteMiembros() {
    return (this.aplicacion.flags & MARCA_MIEMBROS) !== 0;
  }

  set permiteMiembros(si) {
    this.aplicacion.flags = si ? this.aplicacion.flags | MARCA_MIEMBROS : this.aplicacion.flags & ~MARCA_MIEMBROS;
  }

  async abrir() {
    this.http = createServer((peticion, respuesta) => this.#atender(peticion, respuesta));
    this.ws = new WebSocketServer({ noServer: true });
    this.http.on('upgrade', (peticion, enchufe, cabeza) => {
      if (!this.gateway.admite || (!this.gateway.admiteReanudar && peticion.url.startsWith('/reanudar'))) {
        enchufe.destroy();
        return;
      }
      this.ws.handleUpgrade(peticion, enchufe, cabeza, (conexion) => this.#gateway(conexion, peticion.url));
    });
    await new Promise((listo) => this.http.listen(0, '127.0.0.1', listo));
    this.puerto = this.http.address().port;
    this.url = `http://127.0.0.1:${this.puerto}/api/v10`;
  }

  async cerrar() {
    for (const { conexion } of this.gateway.conexiones) conexion.terminate();
    this.http.closeAllConnections();
    await new Promise((listo) => this.http.close(listo));
  }

  // --- Montaje ---------------------------------------------------------------------------------------------

  ponerCanal(id, name, type, parent_id = null) {
    this.canales.set(id, { id, name, type, parent_id, position: this.canales.size });
    return id;
  }

  ponerRol(id, name, position) {
    this.roles.set(id, { id, name, position });
  }

  // Lo que hace un Admin en Ajustes del servidor → Roles, con el aviso que manda Discord.

  crearRol(id, name, position) {
    this.ponerRol(id, name, position);
    this.emitir('GUILD_ROLE_CREATE', { guild_id: this.ids.servidor, role: this.roles.get(id) });
  }

  borrarRol(id) {
    this.roles.delete(id);
    for (const { roles } of this.miembros.values()) roles.delete(id);
    this.emitir('GUILD_ROLE_DELETE', { guild_id: this.ids.servidor, role_id: id });
  }

  moverRol(id, position) {
    this.roles.get(id).position = position;
    this.emitir('GUILD_ROLE_UPDATE', { guild_id: this.ids.servidor, role: this.roles.get(id) });
  }

  /** El propio bot, con su rol en ese puesto de la lista: solo puede dar los que queden por debajo. */
  ponerBot(position) {
    this.rolDelBot = nuevoId();
    this.ponerRol(this.rolDelBot, 'Sargento', position);
    const roles = new Set([this.rolDelBot, ...this.deSerie(true)]);
    this.miembros.set(this.bot.id, { user: this.bot, nick: null, roles, permisos: 0n, joined_at: new Date().toISOString() });
  }

  get puestoDelBot() {
    const suyos = this.miembros.get(this.bot.id)?.roles ?? [];
    return Math.max(0, ...[...suyos].map((rol) => this.roles.get(rol)?.position ?? 0));
  }

  /** Alguien que ya estaba en el servidor. Con `recien`, ha entrado sin que nadie avise al bot. */
  persona(nombre, { roles = [], bot = false, permisos = 0n, recien = false, pending = false } = {}) {
    const id = nuevoId();
    const miembro = {
      user: { id, username: nombre.toLowerCase(), global_name: nombre, avatar: null, bot },
      nick: null,
      roles: new Set([...(recien ? [] : this.deSerie(bot)), ...roles]),
      permisos,
      joined_at: new Date(Date.now() - (recien ? 0 : 86_400_000)).toISOString(),
      pending,
    };
    this.miembros.set(id, miembro);
    return { id, nombre };
  }

  verMiembro(id) {
    const { user, nick, roles, permisos, joined_at, pending = false } = this.miembros.get(id);
    return { user, nick, roles: [...roles], permissions: String(permisos), joined_at, pending };
  }

  // --- Cosas que hace la gente --------------------------------------------------------------------------------

  /** Alguien nuevo llega al servidor. */
  alta(nombre, opciones = {}) {
    const quien = this.persona(nombre, { recien: true, ...opciones });
    this.emitir('GUILD_MEMBER_ADD', { guild_id: this.ids.servidor, ...this.verMiembro(quien.id) });
    return quien;
  }

  /** Alguien se va del servidor. Si estaba en voz, no se cuenta aparte: puede llegar solo este aviso. */
  baja(quien) {
    const { user } = this.verMiembro(quien.id);
    this.miembros.delete(quien.id);
    this.voz.delete(quien.id);
    this.emitir('GUILD_MEMBER_REMOVE', { guild_id: this.ids.servidor, user });
  }

  entrar(quien, canal) {
    this.voz.set(quien.id, canal);
    this.#avisarVoz(quien.id, canal);
  }

  salir(quien) {
    this.voz.delete(quien.id);
    this.#avisarVoz(quien.id, null);
  }

  /** Silenciarse: Discord manda el mismo evento, con el mismo canal. */
  silenciarse(quien) {
    this.#avisarVoz(quien.id, this.voz.get(quien.id) ?? null);
  }

  #avisarVoz(id, channel_id) {
    const member = this.miembros.has(id) ? this.verMiembro(id) : undefined;
    this.emitir('VOICE_STATE_UPDATE', { guild_id: this.ids.servidor, user_id: id, channel_id, member });
  }

  borrarCanal(id) {
    const canal = this.canales.get(id);
    if (!canal) throw new ErrorApi(404, 10003, 'Unknown Channel');
    this.canales.delete(id);
    for (const [mensaje, { canal: donde }] of this.mensajes) if (donde === id) this.mensajes.delete(mensaje);
    this.emitir('CHANNEL_DELETE', { id, type: canal.type, name: canal.name, guild_id: this.ids.servidor });
    for (const [usuario, donde] of this.voz) {
      if (donde !== id) continue;
      this.voz.delete(usuario);
      this.#avisarVoz(usuario, null);
    }
  }

  // --- Mirar ----------------------------------------------------------------------------------------------------

  /** El servidor entero, como lo manda Discord al empezar una sesión: sin presencias, solo salen el bot y los que están en voz. */
  foto() {
    const visibles = [this.bot.id, ...this.voz.keys()].filter((uno) => this.miembros.has(uno));
    return {
      id: this.ids.servidor,
      unavailable: false,
      channels: [...this.canales.values()],
      roles: [...this.roles.values()],
      members: visibles.map((uno) => this.verMiembro(uno)),
      voice_states: [...this.voz].map(([user_id, channel_id]) => ({ user_id, channel_id })),
    };
  }

  en(canal) {
    return [...this.voz].filter(([, donde]) => donde === canal).map(([usuario]) => usuario);
  }

  /** Salas que ha creado el bot y siguen vivas, sin contar «Crear sala». */
  salas() {
    return [...this.canales.values()].filter((canal) => this.creadosPorElBot.has(canal.id) && !canal.name.startsWith('🆕'));
  }

  sala(nombre) {
    return this.salas().find((canal) => canal.name.includes(nombre));
  }

  mensajesDe(canal) {
    return [...this.mensajes.values()].filter((mensaje) => mensaje.canal === canal);
  }

  pedidas(metodo, patron) {
    return this.peticiones.filter((una) => una.metodo === metodo && patron.test(una.ruta));
  }

  /**
   * La próxima petición que encaje sale mal: `{ metodo, ruta, estado, cuerpo, cabeceras, veces }`. Con `tardar` se
   * retrasa todo; con `tardarRespuesta`, lo hace en el momento y contesta tarde; con `igualLoHace`, lo hace y dice que no.
   */
  averiar(averia) {
    const una = { veces: 1, ...averia };
    this.averias.push(una);
    return una;
  }

  // --- REST -------------------------------------------------------------------------------------------------------

  async #atender(peticion, respuesta) {
    const trozos = [];
    for await (const trozo of peticion) trozos.push(trozo);
    const texto = Buffer.concat(trozos).toString('utf8');
    const { pathname, searchParams } = new URL(peticion.url, 'http://x');
    const ruta = decodeURIComponent(pathname.replace(/^\/api\/v10/, ''));
    const metodo = peticion.method;
    const cuerpo = texto ? JSON.parse(texto) : undefined;

    const contestar = (estado, datos, cabeceras = {}) => {
      registro.estado = estado;
      respuesta.writeHead(estado, { 'Content-Type': 'application/json', ...cabeceras });
      respuesta.end(datos === undefined ? '' : JSON.stringify(datos));
    };
    const registro = { metodo, ruta, cuerpo, cuando: Date.now(), motivo: peticion.headers['x-audit-log-reason'], estado: 0 };

    if (ruta === '/ia') {
      this.ia.pedidos.push(cuerpo);
      try {
        contestar(200, { salida: await this.ia.responder(cuerpo) });
      } catch (error) {
        contestar(500, { message: error.message });
      }
      return;
    }

    this.peticiones.push(registro);
    const averia = this.averias.find((una) => una.metodo === metodo && una.ruta.test(ruta) && una.veces > 0);
    if (averia) averia.veces--;
    if (averia?.tardar) await new Promise((listo) => setTimeout(listo, averia.tardar));

    try {
      if (averia?.estado && !averia.igualLoHace) {
        contestar(averia.estado, averia.cuerpo ?? { message: 'avería de prueba', code: averia.codigo ?? 0 }, averia.cabeceras);
        return;
      }
      if (!ruta.startsWith('/webhooks/') && peticion.headers.authorization !== `Bot ${this.token}`) {
        throw new ErrorApi(401, 0, '401: Unauthorized');
      }
      const datos = await this.#resolver(metodo, ruta, cuerpo, searchParams);
      if (averia?.tardarRespuesta) await new Promise((listo) => setTimeout(listo, averia.tardarRespuesta));
      if (averia?.estado) contestar(averia.estado, { message: 'avería de prueba, pero hecho' });
      else contestar(datos === undefined ? 204 : 200, datos, averia?.cabeceras);
    } catch (error) {
      if (!(error instanceof ErrorApi)) throw error;
      contestar(error.estado, { code: error.codigo, message: error.message, ...error.detalle });
    }
  }

  #resolver(metodo, ruta, cuerpo, busqueda) {
    const partes = ruta.split('/').slice(1);
    const [raiz, id, que, cual, sub, otro] = partes;
    const caso = `${metodo} ${partes.map((parte) => (/^\d+$/.test(parte) ? '#' : parte)).join('/')}`;

    if (raiz === 'guilds' && id !== this.ids.servidor) throw new ErrorApi(404, 10004, 'Unknown Guild');

    if (raiz === 'webhooks') return this.#webhook(metodo, que, cuerpo);

    switch (caso) {
      case 'GET gateway/bot':
        return {
          url: `ws://127.0.0.1:${this.puerto}/gateway`,
          shards: 1,
          session_start_limit: { total: 1000, remaining: this.gateway.quedan ?? 900, reset_after: 5000, max_concurrency: 1 },
        };
      case 'GET users/@me':
        return this.bot;
      case 'PATCH users/@me':
        exigir(esPng(cuerpo.avatar), 'avatar');
        return Object.assign(this.bot, { avatar: 'huella-del-avatar' });
      case 'GET applications/@me':
        return this.aplicacion;
      case 'PATCH applications/@me':
        return this.#cambiarAplicacion(cuerpo);
      case 'PUT applications/#/guilds/#/commands':
        if (!this.autorizada) throw new ErrorApi(403, 50001, 'Missing Access');
        validarComandos(cuerpo);
        this.comandos = cuerpo;
        return cuerpo;
      case 'GET guilds/#':
        if (!this.autorizada) throw new ErrorApi(404, 10004, 'Unknown Guild');
        return { id, name: 'Prueba' };
      case 'GET guilds/#/channels':
        return [...this.canales.values()];
      case 'POST guilds/#/channels': {
        largo(cuerpo.name, 1, 100, 'name');
        const canal = { id: nuevoId(), position: this.canales.size, parent_id: null, ...cuerpo };
        this.canales.set(canal.id, canal);
        this.creadosPorElBot.add(canal.id);
        this.emitir('CHANNEL_CREATE', { ...canal, guild_id: id });
        return canal;
      }
      case 'GET guilds/#/roles':
        return [...this.roles.values()];
      case 'GET guilds/#/members': {
        if (!this.permiteMiembros) throw new ErrorApi(403, 50001, 'Missing Access');
        const cuantos = Number(busqueda.get('limit') ?? 1);
        exigir(cuantos >= 1 && cuantos <= 1000, `limit ${cuantos}`);
        const desde = BigInt(busqueda.get('after') ?? 0);
        const todos = [...this.miembros.keys()].filter((uno) => BigInt(uno) > desde).sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1));
        return todos.slice(0, cuantos).map((uno) => this.verMiembro(uno));
      }
      case 'GET guilds/#/members/#':
        if (!this.miembros.has(cual)) throw new ErrorApi(404, 10007, 'Unknown Member');
        return this.verMiembro(cual);
      case 'PATCH guilds/#/members/#': {
        if (!this.voz.has(cual)) throw new ErrorApi(400, 40032, 'Target user is not connected to voice.');
        if (!this.canales.has(cuerpo.channel_id)) throw new ErrorApi(400, 10003, 'Unknown Channel');
        this.voz.set(cual, cuerpo.channel_id);
        this.#avisarVoz(cual, cuerpo.channel_id);
        return this.verMiembro(cual);
      }
      case 'PUT guilds/#/members/#/roles/#':
      case 'DELETE guilds/#/members/#/roles/#':
        return this.#rol(metodo, cual, otro);
      case 'GET guilds/#/voice-states/#':
        if (!this.voz.has(cual)) throw new ErrorApi(404, 10065, 'Unknown Voice State');
        return { user_id: cual, channel_id: this.voz.get(cual) };
      case 'DELETE channels/#':
        this.borrarCanal(id);
        return { id };
      case 'POST channels/#/messages':
        return this.#publicar(id, cuerpo);
      case 'PATCH channels/#/messages/#': {
        const mensaje = this.#mensaje(id, cual);
        validarMensaje(cuerpo, { editando: true });
        if (Date.now() - fechaDe(cual) >= this.viejo) {
          const detalle = { retry_after: 900, global: false };
          throw new ErrorApi(429, 30046, 'Maximum number of edits to messages older than 1 hour reached. Try again later', detalle);
        }
        Object.assign(mensaje, { components: cuerpo.components, ediciones: mensaje.ediciones + 1 });
        return mensaje;
      }
      case 'DELETE channels/#/messages/#':
        this.#mensaje(id, cual);
        this.mensajes.delete(cual);
        return undefined;
      default:
        throw new ErrorApi(404, 0, `404: ${caso} ${sub ?? ''}`);
    }
  }

  async #cambiarAplicacion(cambios) {
    // Al guardar la dirección, Discord la prueba en el momento.
    const { interactions_endpoint_url: direccion } = cambios;
    exigir(!direccion || (await this.probarDireccion(direccion)), 'interactions_endpoint_url: could not be verified');
    if (cambios.icon) {
      exigir(esPng(cambios.icon), 'icon');
      cambios = { ...cambios, icon: 'huella-del-icono' };
    }
    return Object.assign(this.aplicacion, cambios);
  }

  #mensaje(canal, id) {
    if (!this.canales.has(canal)) throw new ErrorApi(404, 10003, 'Unknown Channel');
    const mensaje = this.mensajes.get(id);
    if (!mensaje || mensaje.canal !== canal) throw new ErrorApi(404, 10008, 'Unknown Message');
    return mensaje;
  }

  #publicar(canal, cuerpo) {
    if (!this.canales.has(canal)) throw new ErrorApi(404, 10003, 'Unknown Channel');
    validarMensaje(cuerpo, { enCanal: true });
    exigir(typeof cuerpo.nonce === 'string' && cuerpo.nonce.length <= 25, 'nonce');
    const repetido = cuerpo.enforce_nonce && [...this.mensajes.values()].find((uno) => uno.nonce === cuerpo.nonce);
    if (repetido) return repetido;
    const { components, flags, allowed_mentions: menciones, nonce } = cuerpo;
    const mensaje = {
      id: nuevoId(),
      canal,
      channel_id: canal,
      components,
      flags,
      nonce,
      ediciones: 0,
      callado: (flags & CALLADO) !== 0,
      // Solo suena a quien está declarado Y sale en el texto.
      suena: {
        usuarios: (menciones.users ?? []).filter((uno) => textoDe(cuerpo).includes(`<@${uno}>`)),
        roles: (menciones.roles ?? []).filter((uno) => textoDe(cuerpo).includes(`<@&${uno}>`)),
      },
    };
    this.mensajes.set(mensaje.id, mensaje);
    return mensaje;
  }

  #rol(metodo, usuario, rol) {
    const miembro = this.miembros.get(usuario);
    if (!miembro) throw new ErrorApi(404, 10007, 'Unknown Member');
    if (!this.roles.has(rol)) throw new ErrorApi(404, 10011, 'Unknown Role');
    if (this.roles.get(rol).position >= this.puestoDelBot) throw new ErrorApi(403, 50013, 'Missing Permissions');
    if (metodo === 'PUT') miembro.roles.add(rol);
    else miembro.roles.delete(rol);
    return undefined;
  }

  #webhook(metodo, token, cuerpo) {
    const toque = this.tokens.get(token);
    // Hasta que Discord no recibe la primera respuesta, ese mensaje no existe.
    if (!toque?.contestada) throw new ErrorApi(404, 10015, 'Unknown Webhook');
    if (metodo === 'POST') {
      validarMensaje(cuerpo);
      exigir((cuerpo.flags & EFIMERO) !== 0, 'un seguimiento tiene que ser privado');
      // Mientras pone «está pensando…», lo primero que llega va a ese mensaje, y lo ve quien viera ese.
      if (toque.original?.pensando) return Object.assign(toque.original, { components: cuerpo.components, pensando: false });
      const mensaje = { id: nuevoId(), components: cuerpo.components, flags: cuerpo.flags, canal: toque.canal };
      toque.seguimientos.push(mensaje);
      return mensaje;
    }
    const mensaje = toque.original;
    if (!mensaje) throw new ErrorApi(404, 10008, 'Unknown Message');
    if (metodo === 'DELETE') {
      toque.original = null;
      return undefined;
    }
    validarMensaje(cuerpo, { editando: true });
    return Object.assign(mensaje, { components: cuerpo.components, pensando: false, ediciones: (mensaje.ediciones ?? 0) + 1 });
  }

  // --- Gateway -------------------------------------------------------------------------------------------------------

  emitir(tipo, datos) {
    for (const sesion of this.gateway.sesiones.values()) {
      if (tipo.startsWith('GUILD_MEMBER_') && !(sesion.intents & INTENT_MIEMBROS)) continue;
      const trama = { op: 0, t: tipo, s: ++sesion.secuencia, d: datos };
      sesion.enviadas.push(trama);
      sesion.conexion?.send(JSON.stringify(trama));
    }
  }

  /** Discord reinicia uno de sus servidores: pide que te vuelvas a conectar. */
  pedirReconexion() {
    for (const { conexion } of this.gateway.conexiones) conexion.send(JSON.stringify({ op: 7, d: null, s: null, t: null }));
  }

  /** Corta la conexión como lo haría una avería de red o Discord. */
  cortarGateway(codigo = 1006) {
    for (const { conexion } of this.gateway.conexiones) codigo === 1006 ? conexion.terminate() : conexion.close(codigo);
  }

  #gateway(conexion, ruta) {
    const puesto = { conexion, sesion: null };
    this.gateway.conexiones.add(puesto);
    const enviar = (trama) => conexion.send(JSON.stringify(trama));
    conexion.on('close', () => {
      this.gateway.conexiones.delete(puesto);
      if (puesto.sesion?.conexion === conexion) puesto.sesion.conexion = null;
    });
    conexion.on('error', () => {});
    conexion.on('message', (crudo) => {
      const { op, d } = JSON.parse(crudo);
      if (op === 1) {
        this.gateway.latidos++;
        if (this.gateway.conAck) enviar({ op: 11, d: null, s: null, t: null });
      } else if (op === 2) this.#identificar(puesto, d, ruta, enviar);
      else if (op === 6) this.#reanudar(puesto, d, ruta, enviar);
      else if (op === 3) this.gateway.estado = d;
    });
    if (!/\?v=10&encoding=json$/.test(ruta)) {
      conexion.close(4012);
      return;
    }
    if (this.gateway.mudo) return;
    enviar({ op: 10, d: { heartbeat_interval: this.latido }, s: null, t: null });
  }

  #identificar(puesto, d, ruta, enviar) {
    this.gateway.saludos.push({ tipo: 'identificar', intents: d.intents, ruta });
    if (d.token !== this.token) {
      puesto.conexion.close(4004);
      return;
    }
    if (!this.permiteMiembros && d.intents & INTENT_MIEMBROS) {
      puesto.conexion.close(4014);
      return;
    }
    const sesion = { id: nuevoId(), intents: d.intents, secuencia: 0, enviadas: [], conexion: puesto.conexion };
    this.gateway.sesiones.set(sesion.id, sesion);
    puesto.sesion = sesion;
    const trama = (t, datos) => {
      const una = { op: 0, t, s: ++sesion.secuencia, d: datos };
      sesion.enviadas.push(una);
      enviar(una);
    };
    trama('READY', {
      v: 10,
      user: this.bot,
      session_id: sesion.id,
      resume_gateway_url: `ws://127.0.0.1:${this.puerto}/reanudar`,
      guilds: [{ id: this.ids.servidor, unavailable: true }],
    });
    trama('GUILD_CREATE', this.foto());
  }

  #reanudar(puesto, d, ruta, enviar) {
    this.gateway.saludos.push({ tipo: 'reanudar', secuencia: d.seq, ruta });
    const sesion = this.gateway.sesiones.get(d.session_id);
    if (!sesion || d.token !== this.token) {
      enviar({ op: 9, d: false, s: null, t: null });
      return;
    }
    puesto.sesion = sesion;
    for (const trama of sesion.enviadas) if (trama.s > d.seq) enviar(trama);
    sesion.conexion = puesto.conexion;
    enviar({ op: 0, t: 'RESUMED', s: ++sesion.secuencia, d: {} });
  }
}
