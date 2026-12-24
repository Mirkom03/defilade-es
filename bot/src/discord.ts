/** Llamadas a la API de Discord: esperas por límite, reintentos y errores con su código. */

import { paraEditar, paraPublicar, paraRelevar } from './componentes';
import type { Config } from './config';
import type { Canal, EstadoVoz, Miembro, Rol, Vista } from './tipos';

const REINTENTOS = 3;
/** Si Discord manda esperar más que esto, no merece la pena quedarse: se da por fallido. */
const ESPERA_MAXIMA = 30_000;
const LIMITE_PETICION = 10_000;
/** Lo que dura el permiso para cambiar la respuesta a un botón o a un comando. Discord da 15 minutos. */
export const VIDA_DEL_TOKEN = 14.5 * 60_000;

/** Códigos de error de Discord que el bot sabe tratar. */
export const Codigo = {
  CANAL_DESCONOCIDO: 10003,
  MIEMBRO_DESCONOCIDO: 10007,
  MENSAJE_DESCONOCIDO: 10008,
  /** El tope de ediciones a mensajes de más de una hora. Discord no dice cuántas deja. */
  DEMASIADAS_EDICIONES: 30046,
  NO_ESTA_EN_VOZ: 40032,
} as const;

/** Cuánta gente da Discord de una vez, como mucho. */
export const PAGINA_DE_MIEMBROS = 1000;

/** Discord lleva la fecha de creación dentro del id. */
export function momentoDe(id: string): number {
  return Number((BigInt(id) >> 22n) + 1_420_070_400_000n);
}

/** Si se publica dos veces con el mismo en unos minutos, Discord devuelve el primer mensaje en vez de crear otro. */
export function nuevoNonce(): string {
  return crypto.randomUUID().replaceAll('-', '').slice(0, 25);
}

export class ErrorDiscord extends Error {
  override readonly name = 'ErrorDiscord';

  constructor(
    readonly estado: number,
    readonly codigo: number,
    ruta: string,
    detalle: string,
    /** Cuánto pide Discord que se espere antes de volver a intentarlo. */
    readonly espera = 0,
  ) {
    super(`${ruta}: ${estado || 'sin respuesta'} ${codigo || ''} ${detalle}`.trim());
  }

  /** Volver a intentarlo más tarde puede funcionar. */
  get pasajero(): boolean {
    return this.estado === 0 || this.estado === 429 || this.estado >= 500;
  }
}

interface Peticion {
  cuerpo?: unknown;
  /** Se puede repetir sin riesgo de hacerlo dos veces. */
  repetible?: boolean;
  /** Las respuestas a interacciones llevan su propio token en la ruta. */
  conToken?: boolean;
  /** Sale en el registro de auditoría del servidor. */
  motivo?: string;
}

export interface PuertaGateway {
  url: string;
  session_start_limit: { remaining: number; reset_after: number };
}

export class Discord {
  /** Hasta cuándo no se puede volver a llamar a cada ruta. */
  private readonly esperas = new Map<string, number>();
  private esperaGlobal = 0;

  constructor(
    private readonly cfg: Config,
    private readonly token: string,
  ) {}

  // --- Mensajes ----------------------------------------------------------------------------------

  /** `callado`: sin sonar y sin mencionar a nadie. */
  async publicar(canal: string, vista: Vista, { nonce = nuevoNonce(), callado = false } = {}): Promise<string> {
    const creado = await this.pedir<{ id: string }>('POST', `/channels/${canal}/messages`, {
      cuerpo: { ...(callado ? paraRelevar(vista) : paraPublicar(vista)), nonce, enforce_nonce: true },
      repetible: true,
    });
    return creado.id;
  }

  async editar(canal: string, id: string, vista: Vista): Promise<void> {
    await this.pedir('PATCH', `/channels/${canal}/messages/${id}`, { cuerpo: paraEditar(vista) });
  }

  async borrarMensaje(canal: string, id: string): Promise<void> {
    await this.siExiste(this.pedir('DELETE', `/channels/${canal}/messages/${id}`));
  }

  /** Cambia la respuesta a una interacción. */
  async editarOriginal(token: string, vista: Vista): Promise<void> {
    await this.trasContestar('PATCH', `${token}/messages/@original`, paraEditar(vista));
  }

  /** Mensaje aparte que solo ve quien ha tocado el botón. */
  async seguimiento(token: string, vista: Vista): Promise<void> {
    await this.trasContestar('POST', token, paraPublicar(vista, true));
  }

  /**
   * Todo el canal está viendo «está pensando…» y la respuesta es solo para quien preguntó. Primero se borra: si no,
   * Discord mete en ese mensaje público lo siguiente que se le mande, por muy privado que vaya.
   */
  async contestarEnPrivado(token: string, vista: Vista): Promise<void> {
    await this.trasContestar('DELETE', `${token}/messages/@original`);
    await this.seguimiento(token, vista);
  }

  /** Hasta que a Discord no le llega la primera respuesta, el token no existe: un 404 aquí se repite. */
  private async trasContestar(metodo: string, ruta: string, cuerpo?: unknown): Promise<void> {
    for (let intento = 0; ; intento++) {
      try {
        await this.pedir(metodo, `/webhooks/${this.cfg.app}/${ruta}`, { cuerpo, conToken: false });
        return;
      } catch (error) {
        if (!(error instanceof ErrorDiscord) || error.estado !== 404 || intento >= REINTENTOS) throw error;
        await this.pausa(intento);
      }
    }
  }

  // --- Canales y voz -----------------------------------------------------------------------------

  /** Crea una sala de voz, siempre sin límite de gente. No se repite a ciegas: podría salir doble. */
  crearVoz(nombre: string, categoria: string, posicion: number | null): Promise<Canal> {
    return this.pedir<Canal>('POST', `/guilds/${this.cfg.servidor}/channels`, {
      cuerpo: { name: nombre, type: 2, parent_id: categoria, ...(posicion === null ? {} : { position: posicion }) },
      repetible: false,
    });
  }

  async borrarCanal(canal: string): Promise<void> {
    await this.siExiste(this.pedir('DELETE', `/channels/${canal}`));
  }

  canales(): Promise<Canal[]> {
    return this.pedir<Canal[]>('GET', `/guilds/${this.cfg.servidor}/channels`);
  }

  /** Lleva a alguien a otra sala. Falso si ya no está en voz. */
  async mover(usuario: string, canal: string): Promise<boolean> {
    try {
      await this.pedir('PATCH', `/guilds/${this.cfg.servidor}/members/${usuario}`, { cuerpo: { channel_id: canal } });
      return true;
    } catch (error) {
      if (error instanceof ErrorDiscord && error.codigo === Codigo.NO_ESTA_EN_VOZ) return false;
      throw error;
    }
  }

  /** En qué canal de voz está alguien, preguntando a Discord. */
  async vozDe(usuario: string): Promise<string | null> {
    try {
      const estado = await this.pedir<EstadoVoz>('GET', `/guilds/${this.cfg.servidor}/voice-states/${usuario}`);
      return estado.channel_id;
    } catch (error) {
      if (error instanceof ErrorDiscord && error.estado === 404) return null;
      throw error;
    }
  }

  // --- Gente y roles -----------------------------------------------------------------------------

  /** Los siguientes a ese id. Hace falta tener encendido «Server Members Intent». */
  miembros(desde: string): Promise<Miembro[]> {
    return this.pedir<Miembro[]>('GET', `/guilds/${this.cfg.servidor}/members?limit=${PAGINA_DE_MIEMBROS}&after=${desde}`);
  }

  roles(): Promise<Rol[]> {
    return this.pedir<Rol[]>('GET', `/guilds/${this.cfg.servidor}/roles`);
  }

  async ponerRol(usuario: string, rol: string, motivo: string): Promise<void> {
    await this.pedir('PUT', `/guilds/${this.cfg.servidor}/members/${usuario}/roles/${rol}`, { motivo });
  }

  async quitarRol(usuario: string, rol: string, motivo: string): Promise<void> {
    await this.pedir('DELETE', `/guilds/${this.cfg.servidor}/members/${usuario}/roles/${rol}`, { motivo });
  }

  gateway(): Promise<PuertaGateway> {
    return this.pedir<PuertaGateway>('GET', '/gateway/bot');
  }

  /** La aplicación del bot. En sus marcas están los permisos que se encienden en el portal. */
  aplicacion(): Promise<{ flags: number }> {
    return this.pedir<{ flags: number }>('GET', '/applications/@me');
  }

  // -----------------------------------------------------------------------------------------------

  /** Borrar algo que ya no está es haberlo borrado. */
  private async siExiste(peticion: Promise<unknown>): Promise<void> {
    try {
      await peticion;
    } catch (error) {
      if (!(error instanceof ErrorDiscord) || error.estado !== 404) throw error;
    }
  }

  private async pedir<T = unknown>(metodo: string, ruta: string, peticion: Peticion = {}): Promise<T> {
    const { cuerpo, repetible = metodo !== 'POST', conToken = true, motivo } = peticion;
    const grupo = `${metodo} ${ruta.replace(/\?.*|(\/(?:messages|members|voice-states|roles)\/)[^/?]+/g, (_, antes) => (antes ? `${antes}_` : ''))}`;
    // El token de una interacción sirve para contestar por el bot: no debe acabar en los registros.
    const visible = `${metodo} ${ruta.replace(/(\/webhooks\/\d+\/)[^/]+/, '$1…')}`;

    for (let intento = 0; ; intento++) {
      await this.esperarTurno(grupo, visible);
      const quedanIntentos = intento < REINTENTOS;

      let respuesta: Response;
      try {
        respuesta = await fetch(this.cfg.api + ruta, {
          method: metodo,
          headers: {
            'User-Agent': 'DiscordBot (https://workers.cloudflare.com, 1.0)',
            ...(conToken ? { Authorization: `Bot ${this.token}` } : {}),
            ...(cuerpo === undefined ? {} : { 'Content-Type': 'application/json' }),
            ...(motivo ? { 'X-Audit-Log-Reason': encodeURIComponent(motivo) } : {}),
          },
          ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }),
          signal: AbortSignal.timeout(LIMITE_PETICION),
        });
      } catch (error) {
        if (!repetible || !quedanIntentos) throw new ErrorDiscord(0, 0, visible, String(error));
        await this.pausa(intento);
        continue;
      }

      if (respuesta.status === 429) {
        // Discord no ha hecho nada con la petición, así que se puede repetir siempre.
        const aviso = await leerJson<{ retry_after?: number; global?: boolean; code?: number }>(respuesta);
        // Este tope es de los mensajes viejos, no de la ruta: a los demás no hay por qué hacerlos esperar.
        if (aviso?.code === Codigo.DEMASIADAS_EDICIONES) throw new ErrorDiscord(429, aviso.code, visible, 'mensaje viejo');
        // Si corta la red de Discord antes de llegar a su API, no hay JSON: la espera va solo en la cabecera.
        const segundos = aviso?.retry_after ?? (Number(respuesta.headers.get('Retry-After')) || 1);
        const espera = Math.ceil(segundos * 1000);
        if (aviso?.global) this.esperaGlobal = Date.now() + espera;
        else this.esperas.set(grupo, Date.now() + espera);
        if (!quedanIntentos) throw new ErrorDiscord(429, 0, visible, `espera de ${espera} ms`, espera);
        continue;
      }

      this.anotarLimite(grupo, respuesta.headers);

      if (respuesta.status >= 500 && repetible && quedanIntentos) {
        await respuesta.body?.cancel();
        await this.pausa(intento);
        continue;
      }

      if (!respuesta.ok) {
        const error = await leerJson<{ code?: number; message?: string }>(respuesta);
        throw new ErrorDiscord(respuesta.status, error?.code ?? 0, visible, error?.message ?? '');
      }

      if (respuesta.status === 204) return undefined as T;
      return respuesta.json<T>();
    }
  }

  /** Si lo que manda esperar Discord es demasiado, falla sin llegar a llamar: insistir solo empeora las cosas. */
  private async esperarTurno(grupo: string, visible: string): Promise<void> {
    for (;;) {
      const hasta = Math.max(this.esperas.get(grupo) ?? 0, this.esperaGlobal);
      const falta = hasta - Date.now();
      if (falta <= 0) {
        this.esperas.delete(grupo);
        return;
      }
      if (falta > ESPERA_MAXIMA) throw new ErrorDiscord(429, 0, visible, `espera de ${falta} ms`, falta);
      await scheduler.wait(falta);
    }
  }

  /** Si esta respuesta gasta la última llamada permitida, la siguiente espera en vez de chocar. */
  private anotarLimite(grupo: string, cabeceras: Headers): void {
    if (cabeceras.get('X-RateLimit-Remaining') !== '0') return;
    const segundos = Number(cabeceras.get('X-RateLimit-Reset-After'));
    if (!(segundos > 0)) return;
    const ahora = Date.now();
    if (this.esperas.size > 200) for (const [clave, hasta] of this.esperas) if (hasta <= ahora) this.esperas.delete(clave);
    this.esperas.set(grupo, ahora + Math.min(segundos * 1000, ESPERA_MAXIMA));
  }

  private pausa(intento: number): Promise<void> {
    return scheduler.wait(this.cfg.ms.reintento * 2 ** intento);
  }
}

async function leerJson<T>(respuesta: Response): Promise<T | null> {
  try {
    return await respuesta.json<T>();
  } catch {
    return null;
  }
}
