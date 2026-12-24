/**
 * La puerta del bot, tal cual, con lo que las pruebas necesitan de más. El entorno la copia al lado de `src`.
 *
 * - `X-Averia`: el objeto no contesta y falla con ese error, como cuando Cloudflare lo para. Con `X-Adelanto`, como si
 *   llevara esos milisegundos fallando.
 * - `X-Ahora`: la salud de este momento. La de `/salud` puede ser de hace diez segundos.
 */

import bot from './src/index';

export { Sargento } from './src/index';

const hora = Date.now;

function roto(error: string, adelanto: number): unknown {
  return {
    getByName: () => ({
      interaccion(): never {
        // El objeto vive en este mismo proceso: el reloj se le devuelve antes de que pueda mirarlo.
        Date.now = () => hora() + adelanto;
        queueMicrotask(() => (Date.now = hora));
        throw new Error(error);
      },
    }),
  };
}

export default {
  ...bot,
  async fetch(peticion, env, ctx) {
    if (peticion.headers.has('X-Ahora')) return Response.json(await env.SARGENTO.getByName(env.GUILD_ID).salud());
    const averia = peticion.headers.get('X-Averia');
    const adelanto = Number(peticion.headers.get('X-Adelanto') ?? 0);
    return bot.fetch(peticion, averia ? ({ ...env, SARGENTO: roto(averia, adelanto) } as Env) : env, ctx);
  },
} satisfies ExportedHandler<Env>;
