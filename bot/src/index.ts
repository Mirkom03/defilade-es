/**
 * La puerta: comprueba que quien llama es Discord y se lo pasa al objeto que lleva el servidor. No hace nada
 * más a propósito: en el plan gratis aquí solo hay 10 ms de procesador por petición, y en el objeto, 30 s.
 */

import { paraPublicar } from './componentes';
import { firmaValida } from './firma';
import { fallo } from './registro';
import type { Salud, Sargento } from './sargento';
import { TipoInteraccion, TipoRespuesta, type Interaccion, type Respuesta } from './tipos';
import * as vistas from './vistas';

export { Sargento } from './sargento';

/** Discord manda pocos kB. Lo que pase de aquí no es suyo. */
const MAXIMO_CUERPO = 256 * 1024;
/** `/salud` es pública: con esto, por mucho que la llamen, no gasta la cuota del objeto. */
const VIDA_SALUD = 10_000;
/** El objeto contesta siempre antes de 2 s. Si no llega es que Cloudflare lo está moviendo, y Discord corta a los 3. */
const PACIENCIA = 2_500;
/** Un reinicio son unos segundos. Fallando más que esto, ya no es un reinicio. */
const REINICIO = 2 * 60_000;
/** Lo que dice Cloudflare cuando se llega a uno de sus topes. El texto no está documentado: se mira lo que no cambia. */
const TOPE_DEL_DIA = /free tier|free plan|daily .*limit/i;
const TOPE_DE_GASTO = /spending (cap|limit)|spend limit/i;
const DIA = 24 * 60 * 60_000;

let ultimaSalud: { cuando: number; salud: Salud } | null = null;
let fallandoDesde: number | null = null;

export default {
  async fetch(peticion, env, ctx) {
    const { pathname } = new URL(peticion.url);
    if (pathname === '/interactions' && peticion.method === 'POST') return interacciones(peticion, env, ctx);
    if (pathname === '/salud' && peticion.method === 'GET') return salud(env);
    return new Response('Aquí no hay nada.', { status: 404 });
  },

  async scheduled(_evento, env) {
    await sargento(env).despertar();
  },
} satisfies ExportedHandler<Env>;

function sargento(env: Env): DurableObjectStub<Sargento> {
  // Discord está en la costa este de Estados Unidos: el objeto, cerca de él.
  return env.SARGENTO.getByName(env.GUILD_ID, { locationHint: 'enam' });
}

async function interacciones(peticion: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const cuerpo = await leerCuerpo(peticion);
  if (!cuerpo) return new Response('Demasiado grande.', { status: 413 });
  const firmada = await firmaValida(
    env.PUBLIC_KEY,
    peticion.headers.get('X-Signature-Ed25519'),
    peticion.headers.get('X-Signature-Timestamp'),
    cuerpo,
  );
  if (!firmada) return new Response('Firma no válida.', { status: 401 });

  const i = JSON.parse(new TextDecoder().decode(cuerpo)) as Interaccion;
  if (i.type === TipoInteraccion.PING) return Response.json({ type: TipoRespuesta.PONG } satisfies Respuesta);
  return Response.json(await contestar(i, env, ctx));
}

/** Nulo si se pasa del tope. Se cuenta lo que llega: el tamaño que diga quien llama puede faltar o ser mentira. */
async function leerCuerpo(peticion: Request): Promise<Uint8Array<ArrayBuffer> | null> {
  const trozos: Uint8Array[] = [];
  let total = 0;
  for await (const trozo of (peticion.body ?? []) as AsyncIterable<Uint8Array>) {
    total += trozo.length;
    if (total > MAXIMO_CUERPO) return null;
    trozos.push(trozo);
  }
  const cuerpo = new Uint8Array(total);
  let puesto = 0;
  for (const trozo of trozos) {
    cuerpo.set(trozo, puesto);
    puesto += trozo.length;
  }
  return cuerpo;
}

async function contestar(i: Interaccion, env: Env, ctx: ExecutionContext): Promise<Respuesta> {
  if (i.guild_id !== env.GUILD_ID) return disculpa(i, 'Este bot solo funciona en su servidor.');
  try {
    const respuesta: Promise<Respuesta> = sargento(env).interaccion(i);
    ctx.waitUntil(respuesta.catch(() => undefined));
    const aTiempo = await Promise.race([respuesta, scheduler.wait(PACIENCIA).then(() => null)]);
    fallandoDesde = null;
    return aTiempo ?? disculpa(i, 'Voy lento ahora mismo. Si en unos segundos no ves el cambio, prueba otra vez.');
  } catch (error) {
    fallo('no contesta el objeto', error);
    return disculpa(i, porQueNoContesta(error, Date.now()));
  }
}

/** Casi siempre es un despliegue o un reinicio a mitad de la llamada. Lo gratis de Cloudflare se renueva a las 00:00 UTC. */
function porQueNoContesta(error: unknown, ahora: number): string {
  fallandoDesde ??= ahora;
  if (TOPE_DE_GASTO.test(String(error))) return 'He llegado a mi tope de uso y estoy parado. Avisa a un Admin.';
  if (TOPE_DEL_DIA.test(String(error))) return `Por hoy he gastado lo que Cloudflare me da gratis. Vuelvo a las <t:${((Math.floor(ahora / DIA) + 1) * DIA) / 1000}:t>.`;
  if (ahora - fallandoDesde < REINICIO) return 'Me pillas reiniciándome. Prueba otra vez en unos segundos.';
  return 'Llevo un rato sin poder arrancar. Avisa a un Admin.';
}

/** Mientras se escribe un comando no se puede contestar con un mensaje: la lista sale vacía. */
function disculpa(i: Interaccion, texto: string): Respuesta {
  if (i.type === TipoInteraccion.AUTOCOMPLETAR) return { type: TipoRespuesta.AUTOCOMPLETAR, data: { choices: [] } };
  return { type: TipoRespuesta.MENSAJE, data: paraPublicar(vistas.nota(texto), true) };
}

async function salud(env: Env): Promise<Response> {
  const ahora = Date.now();
  if (!ultimaSalud || ahora - ultimaSalud.cuando > VIDA_SALUD) {
    try {
      ultimaSalud = { cuando: ahora, salud: await sargento(env).salud() };
    } catch (error) {
      fallo('salud', error);
      return Response.json({ gateway: 'no se sabe', problema: 'el objeto no contesta' }, { status: 503 });
    }
  }
  return Response.json(ultimaSalud.salud, { headers: { 'Cache-Control': 'no-store' } });
}
