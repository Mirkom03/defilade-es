// Conecta el bot con Discord. Se puede repetir las veces que haga falta: deja siempre lo mismo.
//
//   node scripts/instalar.mjs --token C:\ruta\al\token.txt
//       Comprueba el token, rellena APP_ID y PUBLIC_KEY en wrangler.jsonc, enciende el permiso para
//       ver quién entra, da el enlace de invitación, registra los comandos y repasa los permisos y
//       las imágenes.
//
//   node scripts/instalar.mjs --token C:\ruta\al\token.txt --url https://sargento.….workers.dev
//       Lo mismo y, con el Worker ya desplegado, le dice a Discord dónde está. También pone la
//       descripción, el icono y el avatar del bot.
//
// El token se lee del fichero, no se enseña nunca y no puede estar dentro del repositorio.

import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { COMANDOS } from './comandos.mjs';

const BOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = join(BOT, '..');

const DESCRIPCION =
  'Junta a los que buscan partida, abre la sala de voz y separa los equipos. También contesta dudas con el manual del servidor. /buscar para empezar.';

/** Lo mínimo para lo que hace. Sin Administrador, y sin leer ni borrar mensajes de nadie. */
const PERMISOS = [
  [10, 'Ver canales', 'encontrar los suyos'],
  [11, 'Enviar mensajes', 'el panel, los avisos y los mensajes de cada sala'],
  [14, 'Insertar enlaces', 'que se vean las imágenes del panel y de la bienvenida'],
  [4, 'Gestionar canales', 'crear las salas de voz y borrar las que ha creado'],
  [20, 'Conectar', 'Discord lo pide para poder crear salas de voz y meter gente en ellas'],
  [24, 'Mover miembros', 'llevar a cada equipo a su sala y devolverlos'],
  [28, 'Gestionar roles', 'dar Soldado o Bots a quien entra, y los bandos y los avisos a quien los elige'],
  [17, 'Mencionar a todos los roles', 'avisar a Avisos de partida; nunca usa @everyone'],
].map(([bit, nombre, para]) => ({ bit: 1n << BigInt(bit), nombre, para }));

const ADMINISTRADOR = 1n << 3n;
/** «Server Members Intent» para bots en menos de 100 servidores, y para verificados. */
const VE_QUIEN_ENTRA = [1 << 15, 1 << 14];
/** Las únicas marcas que Discord deja cambiar por aquí: presencia, miembros y contenido de mensajes. */
const SE_PUEDEN_CAMBIAR = (1 << 13) | (1 << 15) | (1 << 19);
/** Tres trozos separados por puntos. Lo que no sea así no se usa para nada, ni siquiera para preguntar a Discord. */
const FORMA_DE_TOKEN = /^[\w-]+\.[\w-]+\.[\w-]+$/;

/** Algo que se arregla desde fuera, con la frase que lo explica. */
class Alto extends Error {}

let opciones;
try {
  opciones = leerOpciones();
  await instalar();
} catch (error) {
  console.error(`\n✗ ${error instanceof Alto ? error.message : resumir(error)}`);
  process.exitCode = 1;
}

function leerOpciones() {
  try {
    return parseArgs({
      options: {
        token: { type: 'string' },
        url: { type: 'string' },
        config: { type: 'string', default: join(BOT, 'wrangler.jsonc') },
      },
    }).values;
  } catch {
    // Sin repetir lo que se haya escrito: puede ser el propio token.
    throw new Alto('No entiendo esas opciones. Van así: --token con la ruta de un fichero y, con el bot ya desplegado, --url con su dirección.');
  }
}

/** El mensaje de un error cualquiera puede llevar dentro el token: solo sale de qué tipo es y dónde ha sido. */
function resumir(error) {
  const donde = /^\s+at .+$/m.exec(error?.stack ?? '')?.[0].trim();
  return ['Fallo del instalador:', error?.name, error?.code, donde].filter(Boolean).join(' ');
}

async function instalar() {
  const token = leerToken(opciones.token);
  const vars = leerConfig().vars;
  const api = conectar(vars.DISCORD_API, token);

  const bot = await api('GET', '/users/@me');
  let app = await api('GET', '/applications/@me');
  console.log(`✓ Token válido: es ${bot.username}, la aplicación ${app.id}`);

  rellenarConfig({ APP_ID: app.id, PUBLIC_KEY: app.verify_key });

  if (!VE_QUIEN_ENTRA.some((marca) => app.flags & marca)) {
    app = await api('PATCH', '/applications/@me', { flags: (app.flags & SE_PUEDEN_CAMBIAR) | VE_QUIEN_ENTRA[0] });
  }
  console.log('✓ Puede ver quién entra al servidor (Server Members Intent)');

  const total = PERMISOS.reduce((suma, uno) => suma | uno.bit, 0n);
  console.log('\nPermisos que pide, y para qué:');
  for (const uno of PERMISOS) console.log(`  · ${uno.nombre}: ${uno.para}`);
  console.log(
    `Invitación: https://discord.com/oauth2/authorize?client_id=${app.id}&scope=bot+applications.commands&permissions=${total}&guild_id=${vars.GUILD_ID}&disable_guild_select=true\n`,
  );

  const comandos = await api('PUT', `/applications/${app.id}/guilds/${vars.GUILD_ID}/commands`, COMANDOS, (error) =>
    error.estado === 403 || error.estado === 404
      ? 'El bot todavía no está en el servidor. Ábrele la puerta con la invitación de arriba y lanza esto otra vez.'
      : null,
  );
  console.log(`✓ ${comandos.length} comandos registrados: ${comandos.map((uno) => `/${uno.name}`).join(' ')}`);

  await repasarPermisos(api, vars, bot.id);
  await repasarImagenes(vars);

  if (opciones.url) {
    await ponerDireccion(api, opciones.url);
    await ponerAvatar(api, bot);
  } else {
    console.log('\nFalta: desplegar el Worker y repetir esto con --url y su dirección.');
  }
}

// --- Token y configuración --------------------------------------------------------------------------------

function leerToken(ruta) {
  if (!ruta) throw new Alto('Falta --token con la ruta del fichero donde está el token.');
  let real;
  try {
    real = realpathSync(resolve(ruta));
  } catch {
    throw new Alto('No existe el fichero de --token. Ahí va la ruta del fichero, no el token.');
  }
  const dentro = relative(realpathSync(REPO), real);
  if (!dentro.startsWith('..') && !isAbsolute(dentro)) {
    throw new Alto('El fichero del token está dentro del repositorio, que es público. Muévelo fuera.');
  }
  const bytes = readFileSync(real);
  // Con «>», PowerShell 5 guarda en UTF-16 y lo dice en los dos primeros bytes.
  const esUtf16 = bytes[0] === 0xff && bytes[1] === 0xfe;
  const token = bytes.toString(esUtf16 ? 'utf16le' : 'utf8').replace(/^\uFEFF/, '').trim();
  if (!FORMA_DE_TOKEN.test(token)) {
    throw new Alto('Lo que hay en ese fichero no es un token de Discord. Tiene que llevar solo el token, en una línea, y estar guardado en UTF-8.');
  }
  return token;
}

function leerConfig() {
  const texto = readFileSync(opciones.config, 'utf8');
  // Fuera comentarios, sin tocar lo que haya entre comillas (las direcciones llevan «//»).
  return JSON.parse(texto.replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*/g, (_, cadena) => cadena ?? ''));
}

function rellenarConfig(valores) {
  const { vars } = leerConfig();
  let texto = readFileSync(opciones.config, 'utf8');
  for (const [clave, valor] of Object.entries(valores)) {
    if (vars[clave] === valor) continue;
    if (vars[clave]) throw new Alto(`En wrangler.jsonc hay otro ${clave}: ese token es de otra aplicación.`);
    texto = texto.replace(`"${clave}": ""`, `"${clave}": "${valor}"`);
  }
  if (texto !== readFileSync(opciones.config, 'utf8')) writeFileSync(opciones.config, texto);
  const puesto = leerConfig().vars;
  if (Object.entries(valores).some(([clave, valor]) => puesto[clave] !== valor)) {
    throw new Alto('No he podido escribir APP_ID y PUBLIC_KEY en wrangler.jsonc. Ponlos a mano.');
  }
  console.log('✓ APP_ID y PUBLIC_KEY en wrangler.jsonc');
}

// --- Discord ------------------------------------------------------------------------------------------------

function conectar(base, token) {
  return async function pedir(metodo, ruta, cuerpo, explicar) {
    for (;;) {
      const respuesta = await fetch(base + ruta, {
        method: metodo,
        headers: {
          Authorization: `Bot ${token}`,
          'User-Agent': 'DiscordBot (https://workers.cloudflare.com, 1.0)',
          ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
      }).catch((error) => {
        throw new Alto(`No llego a Discord (${error.cause?.code ?? error.name}). Mira si hay conexión y repite.`);
      });
      const datos = await respuesta.json().catch(() => null);
      if (respuesta.status === 429) {
        await new Promise((listo) => setTimeout(listo, (datos?.retry_after ?? 1) * 1000));
        continue;
      }
      if (respuesta.ok) return datos;
      if (respuesta.status === 401) throw new Alto('Discord no acepta ese token. Saca uno nuevo en el portal, en Bot → Reset Token.');
      const error = { estado: respuesta.status, datos };
      throw new Alto(explicar?.(error) ?? `${metodo} ${ruta}: ${respuesta.status} ${JSON.stringify(datos)}`);
    }
  };
}

/** Los dos fallos típicos: el rol del bot por debajo de los que reparte, y un canal en el que no puede hacer algo. */
async function repasarPermisos(api, vars, idBot) {
  const servidor = `/guilds/${vars.GUILD_ID}`;
  const [roles, canales, yo] = await Promise.all([
    api('GET', `${servidor}/roles`),
    api('GET', `${servidor}/channels`),
    api('GET', `${servidor}/members/${idBot}`),
  ]);
  const avisos = [];

  const suyos = roles.filter((rol) => yo.roles.includes(rol.id));
  const puesto = Math.max(0, ...suyos.map((rol) => rol.position));
  const deEntrada = [{ nombre: 'Soldado', id: vars.ROL_SOLDADO }, { nombre: 'Bots', id: vars.ROL_BOTS }];
  for (const { id, nombre } of [...vars.ROLES.bando, ...vars.ROLES.avisos, ...deEntrada]) {
    const rol = roles.find((uno) => uno.id === id);
    if (!rol) avisos.push(`No existe el rol ${nombre} (${id}).`);
    else if (rol.position >= puesto) avisos.push(`El rol del bot está por debajo de ${nombre}: súbelo en Ajustes del servidor → Roles.`);
  }

  const todos = roles.find((rol) => rol.id === vars.GUILD_ID);
  const base = [todos, ...suyos].reduce((suma, rol) => suma | BigInt(rol?.permissions ?? 0), 0n);
  const permisosEn = (canal) => {
    if (base & ADMINISTRADOR) return ~0n;
    const reglas = canal.permission_overwrites ?? [];
    const aplicar = (permisos, elegidas) => {
      const niega = elegidas.reduce((suma, una) => suma | BigInt(una.deny), 0n);
      const da = elegidas.reduce((suma, una) => suma | BigInt(una.allow), 0n);
      return (permisos & ~niega) | da;
    };
    // El orden de Discord: primero @everyone, luego sus roles, y al final lo que haya para él.
    let permisos = aplicar(base, reglas.filter((una) => una.id === vars.GUILD_ID));
    permisos = aplicar(permisos, reglas.filter((una) => yo.roles.includes(una.id)));
    return aplicar(permisos, reglas.filter((una) => una.id === idBot));
  };

  const escribir = ['Ver canales', 'Enviar mensajes', 'Insertar enlaces'];
  const hacenFalta = new Map([
    [vars.CANAL_PARTIDAS, [...escribir, 'Mencionar a todos los roles']],
    [vars.CANAL_BIENVENIDA, escribir],
    [vars.CANAL_SALUDO, escribir],
    [vars.CATEGORIA_SALAS, ['Ver canales', 'Enviar mensajes', 'Gestionar canales', 'Conectar', 'Mover miembros']],
  ]);
  for (const [id, nombres] of hacenFalta) {
    const canal = canales.find((uno) => uno.id === id);
    if (!canal) {
      avisos.push(`No existe el canal ${id}, o el bot no lo ve.`);
      continue;
    }
    const tiene = permisosEn(canal);
    const faltan = PERMISOS.filter((uno) => nombres.includes(uno.nombre) && !(tiene & uno.bit)).map((uno) => uno.nombre);
    if (faltan.length) avisos.push(`En «${canal.name}» le falta: ${faltan.join(', ')}.`);
  }
  if (!(base & (PERMISOS.find((uno) => uno.nombre === 'Gestionar roles').bit | ADMINISTRADOR))) avisos.push('Le falta Gestionar roles.');

  if (!avisos.length) console.log('✓ Tiene los permisos y el puesto que necesita');
  for (const aviso of avisos) console.log(`⚠️ ${aviso}`);
}

/** Discord va a buscar cada imagen a su dirección, y no dice qué hace si no la encuentra: mejor saberlo antes. */
async function repasarImagenes(vars) {
  for (const clave of ['IMAGEN_PANEL', 'IMAGEN_BIENVENIDA']) {
    const respuesta = await fetch(vars[clave], { method: 'HEAD' }).catch(() => null);
    if (respuesta?.ok) console.log(`✓ ${clave} se ve desde fuera`);
    else console.log(`⚠️ ${clave} no está en ${vars[clave]} (${respuesta?.status ?? 'sin respuesta'}). Súbela a GitHub antes de desplegar.`);
  }
}

function icono() {
  return `data:image/png;base64,${readFileSync(join(BOT, 'img/icono.png')).toString('base64')}`;
}

/** El icono de la aplicación solo sale en el portal; el que se ve en el servidor es el avatar del bot. */
async function ponerAvatar(api, bot) {
  // Discord deja cambiarlo muy pocas veces por hora: solo si no tiene.
  if (bot.avatar) {
    console.log('✓ El bot ya tenía avatar. Para cambiarlo, quítaselo en el portal (Bot → Icon) y repite.');
    return;
  }
  await api('PATCH', '/users/@me', { avatar: icono() });
  console.log('✓ Avatar puesto');
}

async function ponerDireccion(api, direccion) {
  const url = URL.canParse(direccion) ? new URL(direccion) : null;
  const local = ['127.0.0.1', 'localhost'].includes(url?.hostname);
  if (url?.protocol !== 'https:' && !local) throw new Alto('La dirección tiene que empezar por https://');

  const salud = await fetch(new URL('/salud', url)).then((una) => una.json()).catch(() => null);
  if (!salud?.gateway) throw new Alto(`${url.origin}/salud no contesta como el bot. ¿Está desplegado?`);

  await api(
    'PATCH',
    '/applications/@me',
    {
      interactions_endpoint_url: new URL('/interactions', url).href,
      description: DESCRIPCION,
      icon: icono(),
    },
    ({ estado, datos }) =>
      estado === 400 && JSON.stringify(datos).includes('interactions_endpoint_url')
        ? 'Discord ha probado la dirección y no le vale. Despliega otra vez, ahora que wrangler.jsonc ya tiene la PUBLIC_KEY, y repite.'
        : null,
  );
  console.log(`✓ Discord ya manda los botones y los comandos a ${url.origin}, y el bot tiene descripción e icono`);
  console.log(`  Gateway: ${salud.gateway}. Roles que faltan: ${salud.roles_que_faltan?.join(', ') || 'ninguno'}`);
}
