/**
 * La conexión permanente con Discord. Da los eventos que no llegan por HTTP: quién entra y sale de
 * las salas de voz y quién llega al servidor. Si se cae, se reanuda por donde iba; si no se puede,
 * empieza una sesión nueva. El bot sigue emparejando aunque esto esté caído.
 */

import type { Base } from './base';
import type { Config } from './config';
import type { Discord } from './discord';
import { fallo, registrar } from './registro';

const INTENTS = { SERVIDOR: 1 << 0, MIEMBROS: 1 << 1, VOZ: 1 << 7 } as const;

const Op = {
  EVENTO: 0,
  LATIDO: 1,
  IDENTIFICAR: 2,
  ESTADO: 3,
  REANUDAR: 6,
  RECONECTAR: 7,
  SESION_NO_VALIDA: 9,
  HOLA: 10,
  LATIDO_RECIBIDO: 11,
} as const;

/** Cerrar con 1000 o 1001 borra la sesión. Con cualquier otro código se puede reanudar. */
const CIERRE_PARA_REANUDAR = 4000;
const ESPERA_MAXIMA = 120_000;
/** Si la dirección para reanudar no contesta en estos intentos (medio minuto), se empieza una sesión nueva. */
const INTENTOS_DE_REANUDAR = 5;
/** Discord da 1.000 inicios de sesión al día y, si se gastan, cambia el token. Muy lejos de ahí se para. */
const RESERVA_DE_SESIONES = 100;

/** Cierres que no se arreglan insistiendo. */
const SIN_ARREGLO: Record<number, string> = {
  4004: 'Discord no acepta el token',
  4010: 'shard no válido',
  4011: 'hace falta repartir en shards',
  4012: 'versión de la API no válida',
  4013: 'intents no válidos',
};
const INTENT_NO_PERMITIDO = 4014;
const PIDEN_SESION_NUEVA = [4007, 4009];
/** Cómo sale «Server Members Intent» en las marcas de la aplicación: bots verificados y sin verificar. */
const MIEMBROS_ENCENDIDO = (1 << 14) | (1 << 15);

interface Trama {
  op: number;
  d: unknown;
  s: number | null;
  t: string | null;
}

interface Sesion {
  id: string;
  url: string;
  /** Se abrió con permiso para ver quién llega. Al reanudarla sigue como empezó. */
  miembros: boolean;
}

export interface SaludGateway {
  estado: 'conectado' | 'conectando' | 'caido' | 'parado';
  ultimoLatido: number | null;
  /** Discord manda las altas de gente nueva. Falso si el permiso está apagado en su portal. */
  recibeAltas: boolean;
  problema: string | null;
}

export interface Oyente {
  /** `repetido`: es de lo que Discord reenvía al reanudar, puede que ya se atendiera. */
  alEvento(tipo: string, datos: unknown, repetido: boolean): void;
  /** Se ha terminado de reanudar: lo de la voz vuelve a estar al día. */
  alReanudar(): void;
}

export class Gateway {
  private ws: WebSocket | null = null;
  private conectando = false;
  private listo = false;
  private reanudando = false;
  private secuencia: number | null;
  private sesion: Sesion | null = null;
  private intervalo = 41_250;
  private latidoSinRespuesta = false;
  private ultimoLatido: number | null = null;
  private caidas = 0;
  private proximoIntento = 0;
  private sinMiembros = false;
  private problema: string | null = null;
  private parado = false;
  private texto = '';
  private textoEnviado = '';
  /** Discord ha avisado de que el servidor no está disponible. */
  private servidorCaido = false;
  /**
   * Desde cuándo no se sabe seguro quién está en voz. Nulo solo después de que Discord mande la foto completa del
   * servidor o acabe de repetir lo que faltaba: estar conectado no basta.
   */
  sinFotoDesde: number | null = Date.now();

  constructor(
    private readonly cfg: Config,
    private readonly token: string,
    private readonly base: Base,
    private readonly api: Discord,
    private readonly oyente: Oyente,
  ) {
    const guardada = base.ajuste('sesion');
    if (guardada) this.sesion = JSON.parse(guardada) as Sesion;
    this.sinMiembros = this.sesion?.miembros === false;
    const secuencia = base.ajuste('secuencia');
    this.secuencia = secuencia === null ? null : Number(secuencia);
  }

  salud(): SaludGateway {
    const estado = this.parado ? 'parado' : this.listo ? 'conectado' : this.ws || this.conectando ? 'conectando' : 'caido';
    return { estado, ultimoLatido: this.ultimoLatido, recibeAltas: this.listo && !this.sinMiembros, problema: this.problema };
  }

  /** Cada cuánto hay que llamar a `latir` para que Discord no corte. */
  cadaCuanto(): number {
    return Math.min(this.cfg.ms.latido, this.intervalo * 0.75);
  }

  /** Lo llama la alarma: late si está conectado y, si no, intenta volver. */
  latir(ahora: number): void {
    if (!this.ws) {
      this.asegurar(ahora);
      return;
    }
    if (this.latidoSinRespuesta) {
      // Discord no contestó al anterior: la conexión está muerta aunque parezca abierta.
      this.cortar('sin respuesta al latido');
      return;
    }
    if (this.listo) {
      this.enviarLatido();
      this.enviarTexto();
    }
    this.guardarSecuencia();
  }

  /** Abre la conexión si no la hay y ya toca. */
  asegurar(ahora: number): void {
    if (this.ws || this.conectando || this.parado || ahora < this.proximoIntento) return;
    this.conectando = true;
    void this.conectar()
      .catch((error: unknown) => {
        fallo('gateway: no conecta', error);
        this.programarVuelta();
      })
      .finally(() => {
        this.conectando = false;
      });
  }

  /** El perro guardián lo prueba otra vez aunque se hubiera dado por imposible. */
  insistir(): void {
    if (this.parado) {
      this.parado = false;
      this.proximoIntento = 0;
    }
    this.asegurar(Date.now());
    if (this.listo && this.sinMiembros) {
      this.recuperarMiembros().catch((error: unknown) => fallo('gateway: permiso de miembros', error));
    }
  }

  /** Si ya han encendido el permiso en el portal, se empieza una sesión nueva: la de ahora no lo coge. */
  private async recuperarMiembros(): Promise<void> {
    const { flags } = await this.api.aplicacion();
    if (!(flags & MIEMBROS_ENCENDIDO) || !this.sinMiembros) return;
    this.sinMiembros = false;
    this.olvidarSesion();
    this.cortar('ya tiene permiso para ver quién llega');
  }

  /** Lo que se lee bajo el nombre del bot en la lista de gente. */
  ponerTexto(texto: string): void {
    this.texto = texto;
  }

  private async conectar(): Promise<void> {
    let url = this.sesion?.url;
    if (!url) {
      const puerta = await this.api.gateway();
      const { remaining, reset_after } = puerta.session_start_limit;
      if (remaining < RESERVA_DE_SESIONES) {
        this.problema = 'casi sin inicios de sesión por hoy';
        this.proximoIntento = Date.now() + reset_after;
        return;
      }
      url = puerta.url;
    }

    const ws = new WebSocket(`${url.replace(/\/+$/, '')}/?v=10&encoding=json`);
    this.ws = ws;
    this.listo = false;
    this.latidoSinRespuesta = false;

    // Cada oyente mira que siga siendo la conexión actual: las viejas pueden hablar tarde.
    ws.addEventListener('message', (evento) => {
      if (this.ws !== ws || typeof evento.data !== 'string') return;
      try {
        this.alLlegar(JSON.parse(evento.data) as Trama);
      } catch (error) {
        fallo('gateway: evento', error);
      }
    });
    ws.addEventListener('close', (evento) => {
      if (this.ws === ws) this.alCerrarse(evento.code);
    });
    ws.addEventListener('error', () => {
      if (this.ws === ws) this.alCerrarse(1006);
    });
    // Aceptar la conexión y no decir nada más también es estar caído.
    setTimeout(() => {
      if (this.ws !== ws || this.listo) return;
      this.problema = 'Discord acepta la conexión, pero no contesta';
      this.cortar('no llega a estar lista');
    }, this.cfg.ms.conectar);
  }

  private alLlegar(trama: Trama): void {
    if (trama.s !== null && trama.s !== undefined) this.secuencia = trama.s;

    switch (trama.op) {
      case Op.HOLA:
        this.intervalo = (trama.d as { heartbeat_interval: number }).heartbeat_interval;
        if (this.sesion) this.reanudar(this.sesion.id);
        else this.identificar();
        return;
      case Op.LATIDO_RECIBIDO:
        this.latidoSinRespuesta = false;
        this.ultimoLatido = Date.now();
        return;
      case Op.LATIDO:
        this.enviarLatido();
        return;
      case Op.RECONECTAR:
        this.cortar('Discord pide reconectar');
        return;
      case Op.SESION_NO_VALIDA:
        if (trama.d !== true) this.olvidarSesion();
        this.cortar('sesión no válida');
        return;
      case Op.EVENTO:
        this.alEvento(trama.t ?? '', trama.d);
        return;
    }
  }

  private alEvento(tipo: string, datos: unknown): void {
    if (tipo === 'READY') {
      const { session_id, resume_gateway_url } = datos as { session_id: string; resume_gateway_url: string };
      this.sesion = { id: session_id, url: resume_gateway_url, miembros: !this.sinMiembros };
      this.base.guardarAjuste('sesion', JSON.stringify(this.sesion));
      this.alConectar();
      return;
    }
    if (tipo === 'RESUMED') {
      this.alConectar();
      if (!this.servidorCaido) this.sinFotoDesde = null;
      this.oyente.alReanudar();
      return;
    }
    if (tipo === 'GUILD_CREATE' || tipo === 'GUILD_DELETE') {
      const { id, unavailable } = datos as { id: string; unavailable?: boolean };
      if (id === this.cfg.servidor) {
        this.servidorCaido = tipo === 'GUILD_DELETE' || unavailable === true;
        if (this.servidorCaido) this.sinFotoDesde ??= Date.now();
        // Una foto repetida al reanudar es de antes: vale lo que haya cuando termine.
        else if (!this.reanudando) this.sinFotoDesde = null;
      }
    }
    this.oyente.alEvento(tipo, datos, this.reanudando);
  }

  private alConectar(): void {
    registrar('gateway: conectado', { reanudado: this.reanudando });
    this.listo = true;
    this.reanudando = false;
    this.caidas = 0;
    this.problema = this.sinMiembros
      ? 'sin permiso para ver quién llega (Server Members Intent): ni saludo ni doy los roles de entrada'
      : null;
    this.textoEnviado = '';
    this.guardarSecuencia();
    this.enviarLatido();
    this.enviarTexto();
  }

  private identificar(): void {
    this.reanudando = false;
    this.secuencia = null;
    this.enviar(Op.IDENTIFICAR, {
      token: this.token,
      intents: INTENTS.SERVIDOR | INTENTS.VOZ | (this.sinMiembros ? 0 : INTENTS.MIEMBROS),
      properties: { os: 'linux', browser: 'sargento', device: 'sargento' },
    });
  }

  private reanudar(sesion: string): void {
    this.reanudando = true;
    this.enviar(Op.REANUDAR, { token: this.token, session_id: sesion, seq: this.secuencia });
  }

  private enviarLatido(): void {
    this.latidoSinRespuesta = true;
    this.enviar(Op.LATIDO, this.secuencia);
  }

  private enviarTexto(): void {
    if (!this.listo || this.texto === this.textoEnviado) return;
    this.textoEnviado = this.texto;
    const actividades = this.texto ? [{ name: 'Custom Status', type: 4, state: this.texto }] : [];
    this.enviar(Op.ESTADO, { since: null, activities: actividades, status: 'online', afk: false });
  }

  private enviar(op: number, d: unknown): void {
    try {
      this.ws?.send(JSON.stringify({ op, d }));
    } catch (error) {
      fallo('gateway: envío', error);
      this.cortar('no se puede enviar');
    }
  }

  private cortar(motivo: string): void {
    const ws = this.ws;
    registrar('gateway: corto', { motivo });
    this.alCerrarse(CIERRE_PARA_REANUDAR);
    try {
      ws?.close(CIERRE_PARA_REANUDAR, 'reconecto');
    } catch {
      // Ya estaba cerrada.
    }
  }

  private alCerrarse(codigo: number): void {
    this.ws = null;
    this.listo = false;
    this.reanudando = false;
    this.latidoSinRespuesta = false;
    this.sinFotoDesde ??= Date.now();
    this.guardarSecuencia();
    registrar('gateway: cerrado', { codigo });

    const sinArreglo = SIN_ARREGLO[codigo];
    if (sinArreglo) {
      this.problema = sinArreglo;
      this.parado = true;
      this.olvidarSesion();
      return;
    }
    if (codigo === INTENT_NO_PERMITIDO) {
      this.sinMiembros = true;
      this.olvidarSesion();
    }
    if (PIDEN_SESION_NUEVA.includes(codigo)) this.olvidarSesion();
    this.programarVuelta();
  }

  /** La primera vuelta es casi inmediata; si sigue sin ir, cada vez espera más. */
  private programarVuelta(): void {
    if (this.sesion && this.caidas >= INTENTOS_DE_REANUDAR) this.olvidarSesion();
    const espera = Math.min(this.cfg.ms.reintento * 2 ** this.caidas, ESPERA_MAXIMA) * (0.5 + Math.random() / 2);
    this.caidas++;
    this.proximoIntento = Date.now() + espera;
    // Si el objeto se reinicia antes, de volver se encarga la alarma.
    setTimeout(() => this.asegurar(Date.now()), espera + 5);
  }

  private olvidarSesion(): void {
    this.sesion = null;
    this.secuencia = null;
    this.base.guardarAjuste('sesion', null);
    this.base.guardarAjuste('secuencia', null);
  }

  private guardarSecuencia(): void {
    if (this.secuencia === null) return;
    const valor = String(this.secuencia);
    if (this.base.ajuste('secuencia') !== valor) this.base.guardarAjuste('secuencia', valor);
  }
}
