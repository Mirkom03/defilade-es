/**
 * El bot. Un solo objeto por servidor que lo sabe todo: quién busca, qué salas hay y quién está en
 * ellas. Al ir todo por aquí, dos personas que pulsan a la vez se atienden una detrás de otra.
 *
 * Una alarma lo despierta cada medio minuto: mantiene viva la conexión con Discord, da de baja las
 * búsquedas caducadas y borra las salas que sobran.
 */

import { DurableObject } from 'cloudflare:workers';
import { Altas } from './altas';
import { Base, type Equipo, type Sala } from './base';
import { Bienvenida } from './bienvenida';
import { paraPublicar } from './componentes';
import { leerConfig, type Config } from './config';
import { Discord, ErrorDiscord, VIDA_DEL_TOKEN } from './discord';
import { Dudas, type Ia } from './dudas';
import { Fijos } from './fijos';
import { Gateway } from './gateway';
import { buscarFicha, sugerir } from './manual';
import { modosElegidos } from './modos';
import { Aviso, type Nucleo } from './nucleo';
import { Paneles } from './panel';
import { Partidas } from './partidas';
import { Presencia } from './presencia';
import { esBando, rangoDe } from './rangos';
import { fallo } from './registro';
import { Resultados } from './resultados';
import { esMenu, Roles } from './roles';
import { Salas } from './salas';
import { nombreDe, personaDe } from './textos';
import {
  Marca,
  TipoInteraccion,
  TipoRespuesta,
  type Canal,
  type EstadoVoz,
  type Interaccion,
  type Miembro,
  type Persona,
  type Respuesta,
  type Rol,
  type Usuario,
  type Vista,
} from './tipos';
import * as vistas from './vistas';

/** Discord da 3 segundos para contestar. Si a los 2 no está, se le dice «estoy en ello» y se edita después. */
const PLAZO = 2_000;
const DIA = 24 * 60 * 60_000;
/** Sin gateway hay que preguntar persona a persona: como mucho estas por repaso. */
const PREGUNTAS_POR_REPASO = 15;

/**
 * Cómo se contesta a un toque:
 * - `nuevo`: mensaje aparte que solo ve quien lo ha pulsado.
 * - `cambia`: cambia el mensaje privado en el que estaba el botón.
 * - `publico`: mensaje que ve todo el canal.
 * - `callado`: no contesta nada; lo que tenga que cambiar cambia solo. Solo habla si no se puede.
 */
type Forma = 'nuevo' | 'cambia' | 'publico' | 'callado';

interface Accion {
  forma: Forma;
  hacer: () => Vista | void | Promise<Vista | void>;
  /** Es la vista de búsqueda: se guarda para cambiarla sola cuando encuentre partida. */
  recordar?: boolean;
}

interface Hecho {
  vista: Vista | undefined;
  /** Es una explicación de por qué no: no debe pisar el mensaje que ya había. */
  aparte: boolean;
}

export interface Salud {
  gateway: string;
  ultimo_latido: string | null;
  ve_quien_entra: boolean;
  buscando: number;
  salas: number;
  roles_que_faltan: string[];
  problema: string | null;
}

export class Sargento extends DurableObject<Env> {
  private readonly cfg: Config;
  private readonly base: Base;
  private readonly api: Discord;
  private readonly presencia: Presencia;
  private readonly gateway: Gateway;
  private readonly fijos: Fijos;
  private readonly roles: Roles;
  private readonly salas: Salas;
  private readonly partidas: Partidas;
  private readonly resultados: Resultados;
  private readonly paneles: Paneles;
  private readonly bienvenida: Bienvenida;
  private readonly altas: Altas;
  private readonly dudas: Dudas;
  private readonly nucleo: Nucleo;
  /** Respuestas que se quedaron en «está pensando…» al reiniciarse el bot. */
  private aMedias: { token: string; hasta: number }[];
  private arrancado = false;
  private preguntando = false;
  private turnoDePregunta = 0;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.cfg = leerConfig(env);
    this.base = new Base(ctx.storage);
    this.base.migrar();
    // Por si se guardó desde un fichero, con su marca de inicio o su salto de línea.
    const token = env.DISCORD_TOKEN.replace(/^\uFEFF/, '').trim();
    this.api = new Discord(this.cfg, token);
    this.presencia = new Presencia(this.base);
    this.nucleo = {
      cfg: this.cfg,
      base: this.base,
      api: this.api,
      presencia: this.presencia,
      despues: (que, trabajo) => ctx.waitUntil(trabajo.catch((error: unknown) => fallo(que, error))),
      panelCambia: () => this.paneles.cambia(),
      vozFiable: () => this.gateway.sinFotoDesde === null,
      aCiegas: () => this.gateway.sinFotoDesde !== null && Date.now() - this.gateway.sinFotoDesde > this.cfg.ms.sinGateway,
    };
    this.aMedias = this.base.pendientes();
    this.fijos = new Fijos(this.nucleo);
    this.roles = new Roles(this.nucleo);
    this.salas = new Salas(this.nucleo, this.fijos);
    this.partidas = new Partidas(this.nucleo, this.salas, this.roles);
    this.resultados = new Resultados(this.nucleo, this.salas);
    this.paneles = new Paneles(this.nucleo, this.fijos, this.salas, () => this.partidas.alDia());
    this.bienvenida = new Bienvenida(this.nucleo);
    this.altas = new Altas(this.nucleo, this.roles);
    this.dudas = new Dudas(this.nucleo, env.AI as unknown as Ia);
    this.gateway = new Gateway(this.cfg, token, this.base, this.api, {
      alEvento: (tipo, datos, repetido) => this.alEvento(tipo, datos, repetido),
      alReanudar: () => this.salas.alPonerseAlDia(null),
    });
    void ctx.blockConcurrencyWhile(() => this.ponerAlarma());
  }

  // --- Lo que llama el Worker ---------------------------------------------------------------------------------

  /** Perro guardián, cada cinco minutos: aunque el objeto se hubiera quedado dormido, esto lo pone en marcha. */
  async despertar(): Promise<void> {
    this.arrancado = false;
    this.arrancar();
    this.gateway.insistir();
    await this.ponerAlarma();
  }

  salud(): Salud {
    this.arrancar();
    const { estado, ultimoLatido, recibeAltas, problema } = this.gateway.salud();
    const problemas = [problema, this.paneles.problema, this.altas.problema].filter((uno) => uno !== null);
    return {
      gateway: estado,
      ultimo_latido: ultimoLatido === null ? null : new Date(ultimoLatido).toISOString(),
      ve_quien_entra: recibeAltas,
      buscando: this.base.cola().length,
      salas: this.base.salas().length,
      roles_que_faltan: this.roles.faltan(),
      problema: problemas.join(' · ') || null,
    };
  }

  async interaccion(i: Interaccion): Promise<Respuesta> {
    this.arrancar();
    if (i.type === TipoInteraccion.AUTOCOMPLETAR) {
      const escrito = String(i.data?.options?.find((una) => una.name === 'nombre')?.value ?? '');
      return { type: TipoRespuesta.AUTOCOMPLETAR, data: { choices: sugerir(escrito) } };
    }
    const quien = personaDe(i);
    if (!quien) return this.responder('nuevo', vistas.nota('Esto solo funciona dentro del servidor.'));
    const accion = i.type === TipoInteraccion.COMANDO ? this.comando(i, quien) : this.toque(i, quien);
    if (accion.recordar) this.partidas.recordarPrivado(quien.id, i.token);
    return this.atender(i, accion);
  }

  // --- Alarma ----------------------------------------------------------------------------------------------------

  override async alarm(): Promise<void> {
    const ahora = Date.now();
    // Lo primero, la siguiente: pase lo que pase después, el objeto vuelve a despertarse.
    await this.ctx.storage.setAlarm(ahora + this.gateway.cadaCuanto());
    try {
      this.arrancar();
      const buscando = this.base.cola().length;
      this.gateway.ponerTexto(buscando ? `${buscando} buscando partida` : '#buscar-partida');
      this.gateway.latir(ahora);
      if (this.gateway.salud().recibeAltas) this.altas.alLatir();
      this.partidas.caducar(ahora);
      this.salas.revisar(ahora);
      this.paneles.insistir(ahora);
      this.nucleo.despues('avisar', this.partidas.avisar());
      this.nucleo.despues('mensajes que sobran', this.fijos.barrer());
      if (this.nucleo.aCiegas()) this.nucleo.despues('preguntar por la voz', this.preguntarPorLaVoz());
      this.purgar(ahora);
    } catch (error) {
      fallo('alarma', error);
    }
  }

  private async ponerAlarma(): Promise<void> {
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + this.gateway.cadaCuanto());
  }

  /** La primera vez que se usa tras un reinicio, y en cada pasada del perro guardián. */
  private arrancar(): void {
    if (this.arrancado) return;
    this.arrancado = true;
    this.gateway.asegurar(Date.now());
    this.nucleo.despues('roles', this.roles.preparar());
    this.nucleo.despues('crear sala', this.salas.prepararCrear());
    this.nucleo.despues('panel', this.paneles.repasar());
    for (const { token, hasta } of this.aMedias) {
      this.base.quitarPendiente(token);
      if (hasta <= Date.now()) continue;
      const nota = vistas.nota('Me he reiniciado justo cuando iba a contestar. Vuelve a pedírmelo.');
      this.nucleo.despues('contestar tras reiniciar', this.api.editarOriginal(token, nota));
    }
    this.aMedias = [];
  }

  /** Con el gateway caído, lo único que queda es preguntar uno a uno dónde está la gente de las salas. */
  private async preguntarPorLaVoz(): Promise<void> {
    if (this.preguntando) return;
    this.preguntando = true;
    try {
      const gente = this.salas.sospechosos();
      const desde = gente.length ? this.turnoDePregunta % gente.length : 0;
      for (const uno of [...gente.slice(desde), ...gente.slice(0, desde)].slice(0, PREGUNTAS_POR_REPASO)) {
        this.turnoDePregunta++;
        const version = this.presencia.version(uno.usuario);
        let canal: string | null;
        try {
          canal = await this.api.vozDe(uno.usuario);
        } catch (error) {
          // No saber dónde está uno no impide preguntar por los demás. Si es que Discord no contesta, en otro momento.
          fallo('voz: no se sabe dónde está alguien', error);
          if (error instanceof ErrorDiscord && error.pasajero) return;
          continue;
        }
        if (this.presencia.version(uno.usuario) !== version) continue;
        const antes = this.presencia.poner(uno.usuario, uno.nombre, canal);
        if (antes === canal) continue;
        if (this.base.enCola(uno.usuario)) this.nucleo.panelCambia();
        this.salas.alMoverse(uno, antes, canal);
      }
    } finally {
      this.preguntando = false;
    }
  }

  private purgar(ahora: number): void {
    const hoy = String(Math.floor(ahora / DIA));
    if (this.base.ajuste('purga') === hoy) return;
    this.base.guardarAjuste('purga', hoy);
    this.base.purgar(ahora - 2 * DIA);
  }

  // --- Lo que cuenta Discord ------------------------------------------------------------------------------------------

  private alEvento(tipo: string, datos: unknown, repetido: boolean): void {
    switch (tipo) {
      case 'GUILD_CREATE':
        this.alVerServidor(datos as ServidorCompleto);
        return;
      case 'VOICE_STATE_UPDATE': {
        const { user_id, channel_id, guild_id, member } = datos as EstadoVoz;
        if (guild_id !== this.cfg.servidor || member?.user?.bot) return;
        const nombre = member?.user ? nombreDe(member.user, member) : 'Soldado';
        const antes = this.presencia.poner(user_id, nombre, channel_id);
        // Silenciarse o compartir pantalla también llega por aquí, pero no es moverse. Y lo que Discord
        // repite al reanudar puede ser viejo: se espera a que termine y se mira cómo ha quedado.
        if (antes !== channel_id && this.base.enCola(user_id)) this.nucleo.panelCambia();
        if (antes !== channel_id && !repetido) this.salas.alMoverse({ usuario: user_id, nombre }, antes, channel_id);
        return;
      }
      case 'GUILD_MEMBER_ADD': {
        const miembro = datos as Miembro & { guild_id: string };
        if (miembro.guild_id !== this.cfg.servidor) return;
        // Cada cosa por su lado: que falle una no quita la otra.
        this.altas.alEntrar(miembro);
        this.nucleo.despues('bienvenida', this.bienvenida.atender(miembro));
        return;
      }
      case 'GUILD_MEMBER_REMOVE': {
        const { guild_id, user } = datos as { guild_id: string; user: Usuario };
        if (guild_id !== this.cfg.servidor) return;
        const antes = this.presencia.poner(user.id, '', null);
        if (antes !== null) this.salas.alMoverse({ usuario: user.id, nombre: '' }, antes, null);
        this.partidas.olvidar(user.id);
        this.altas.olvidar(user.id);
        return;
      }
      case 'CHANNEL_DELETE':
        this.salas.alBorrarse((datos as Canal).id);
        return;
      case 'GUILD_ROLE_CREATE':
      case 'GUILD_ROLE_DELETE':
        this.roles.olvidar();
        this.nucleo.despues('roles', this.roles.preparar());
        this.altas.pronto();
        return;
      case 'GUILD_ROLE_UPDATE':
        this.roles.cambiado((datos as { role: Rol }).role);
        this.altas.pronto();
        return;
    }
  }

  private alVerServidor(servidor: ServidorCompleto): void {
    if (servidor.id !== this.cfg.servidor || servidor.unavailable) return;
    this.roles.actualizar(servidor.roles);
    const miembros = new Map(servidor.members.map((uno) => [uno.user?.id, uno]));
    this.presencia.reemplazar(
      servidor.voice_states.flatMap(({ user_id, channel_id, member }) => {
        const miembro = member ?? miembros.get(user_id);
        if (!channel_id || miembro?.user?.bot) return [];
        return [{ usuario: user_id, nombre: miembro?.user ? nombreDe(miembro.user, miembro) : 'Soldado', canal: channel_id }];
      }),
    );
    this.nucleo.panelCambia();
    this.salas.alPonerseAlDia(new Set(servidor.channels.map((canal) => canal.id)));
    this.altas.pronto();
  }

  // --- Comandos ------------------------------------------------------------------------------------------------------------

  private comando(i: Interaccion, quien: Persona): Accion {
    const opcion = (nombre: string): string | number | boolean | undefined =>
      i.data?.options?.find((una) => una.name === nombre)?.value;

    switch (i.data?.name) {
      case 'buscar':
        return { forma: 'nuevo', recordar: true, hacer: () => this.partidas.vista(quien.id) };
      case 'sala':
        return { forma: 'nuevo', hacer: () => this.abrirSala(quien) };
      case 'roles':
        return { forma: 'nuevo', hacer: () => this.verRoles(quien) };
      case 'soldado':
        return { forma: 'publico', hacer: () => this.soldadoDe(i, quien, opcion('quien')) };
      case 'ranking':
        return { forma: 'publico', hacer: () => vistas.ranking(this.base.ranking(10)) };
      case 'ficha': {
        const bloque = buscarFicha(String(opcion('nombre') ?? ''));
        if (bloque) return { forma: 'publico', hacer: () => vistas.ficha(bloque.texto) };
        return { forma: 'nuevo', hacer: () => vistas.nota('No tengo ficha de eso. Escribe un nombre y elige de la lista.') };
      }
      case 'duda': {
        const duda = this.dudas.preguntar(quien, String(opcion('pregunta') ?? ''));
        return 'ya' in duda ? { forma: 'nuevo', hacer: () => duda.ya } : { forma: 'publico', hacer: () => duda.luego };
      }
      case 'panel':
        return { forma: 'nuevo', hacer: () => this.publicarPaneles(quien, opcion('donde')) };
      case 'ajustes':
        return { forma: 'nuevo', hacer: () => this.ajustar(quien, opcion('bienvenida')) };
      default:
        return { forma: 'nuevo', hacer: () => vistas.nota('Ese comando ya no existe.') };
    }
  }

  private async abrirSala(quien: Persona): Promise<Vista> {
    const { canal, yaEstaba } = await this.salas.propia({ usuario: quien.id, nombre: quien.nombre });
    return vistas.salaPropia(this.cfg, canal, yaEstaba);
  }

  private async verRoles(quien: Persona): Promise<Vista> {
    await this.roles.preparar();
    return vistas.roles(this.roles.menus(), this.roles.lleva(quien));
  }

  /** `/soldado`: el propio o, si se elige a alguien, el suyo. */
  private soldadoDe(i: Interaccion, quien: Persona, otro: string | number | boolean | undefined): Vista {
    if (typeof otro !== 'string' || otro === quien.id) return this.miSoldado(quien);
    const usuario = i.data?.resolved?.users?.[otro];
    const miembro = i.data?.resolved?.members?.[otro];
    if (!usuario || !miembro) throw new Aviso('Esa persona no está en el servidor.');
    if (usuario.bot) throw new Aviso('Los bots no juegan.');
    const historial = this.base.soldado(otro);
    const bando = this.roles.bandoDe(new Set(miembro.roles), historial?.bando ?? null);
    return vistas.soldado({ id: otro, nombre: nombreDe(usuario, miembro), avatar: usuario.avatar ?? null }, bando, historial, false);
  }

  private miSoldado(quien: Persona): Vista {
    this.apuntarBando(quien, this.roles.lleva(quien));
    const historial = this.base.soldado(quien.id);
    return vistas.soldado(quien, historial?.bando ?? null, historial, true);
  }

  /** El ranking enseña el rango sin preguntar a Discord, así que el bando se guarda cuando se ve. */
  private apuntarBando(quien: Persona, lleva: ReadonlySet<string>): void {
    const antes = this.base.soldado(quien.id)?.bando ?? null;
    this.base.anotarBando(quien.id, quien.nombre, this.roles.bandoDe(lleva, antes));
  }

  private exigirMando(quien: Persona): void {
    if (!this.roles.manda(quien)) throw new Aviso('Eso es cosa de Admin y Moderador.');
  }

  private async publicarPaneles(quien: Persona, donde: string | number | boolean | undefined): Promise<Vista> {
    this.exigirMando(quien);
    const { canalPartidas, canalBienvenida } = this.cfg;
    const encargos = [
      ...(donde === 'bienvenida' ? [] : [{ canal: canalPartidas, trabajo: this.paneles.mudar() }]),
      ...(donde === 'partidas' ? [] : [{ canal: canalBienvenida, trabajo: this.paneles.bienvenida() }]),
    ];
    if (donde === undefined) this.nucleo.despues('crear sala', this.salas.prepararCrear(true));
    const lineas = await Promise.all(
      encargos.map(async ({ canal, trabajo }) => {
        try {
          await trabajo;
          return `✅ <#${canal}>`;
        } catch (error) {
          fallo('panel', error);
          return `⚠️ <#${canal}>: Discord no me deja. Mira si puedo ver ese canal y escribir en él.`;
        }
      }),
    );
    return vistas.nota(`Mensajes fijos:\n${lineas.join('\n')}`);
  }

  private ajustar(quien: Persona, saludar: string | number | boolean | undefined): Vista {
    this.exigirMando(quien);
    if (typeof saludar === 'boolean') this.bienvenida.encender(saludar);
    return vistas.nota(
      this.bienvenida.encendida ? `Saludo a los que entran en <#${this.cfg.canalSaludo}>.` : 'No saludo a los que entran.',
    );
  }

  // --- Botones y desplegables ----------------------------------------------------------------------------------------------------

  private toque(i: Interaccion, quien: Persona): Accion {
    const [que = '', uno = '', dos = '', tres = ''] = (i.data?.custom_id ?? '').split(':');
    const elegidos = i.data?.values ?? [];
    // En un mensaje privado se cambia ese mismo mensaje; desde uno público se abre uno privado.
    const enPrivado = ((i.message?.flags ?? 0) & Marca.EFIMERO) !== 0;
    const forma: Forma = enPrivado ? 'cambia' : 'nuevo';

    switch (que) {
      case 'buscar':
        return { forma, recordar: true, hacer: () => this.partidas.vista(quien.id) };
      case 'modos':
        return {
          forma,
          recordar: true,
          hacer: () => {
            const modos = modosElegidos(elegidos);
            if (!modos.length) throw new Aviso('Marca al menos un modo.');
            return this.partidas.buscar(quien, modos);
          },
        };
      case 'dejar':
        return {
          forma,
          recordar: enPrivado,
          hacer: () => {
            const buscaba = this.base.enCola(quien.id) !== null;
            const vista = this.partidas.dejar(quien);
            // Desde el panel, con decirlo basta. Si ya juega, lo que toca es enseñarle su partida.
            if (enPrivado || this.base.partidaDe(quien.id)) return vista;
            return vistas.nota(buscaba ? 'Hecho: ya no sales en la lista.' : 'No estabas en la lista.');
          },
        };
      case 'jugar':
      case 'jugar-otro':
        return { forma, recordar: true, hacer: () => this.partidas.retar(quien, uno || (elegidos[0] ?? '')) };
      case 'salir':
        return { forma, recordar: true, hacer: () => this.partidas.salir(quien, Number(uno)) };

      case 'sala':
        return { forma, hacer: () => this.abrirSala(quien) };
      case 'separar':
        return { forma: 'callado', hacer: () => this.salas.separar(this.salaDe(quien, uno).id) };
      case 'juntar':
        return { forma: 'callado', hacer: () => this.salas.juntar(this.salaDe(quien, uno).id) };
      case 'equipos':
        return { forma: 'callado', hacer: () => this.salas.cambiarEquipos(this.salaDe(quien, uno).id) };
      case 'falta':
        return { forma, hacer: () => this.partidas.quienFalta(quien, this.salaDe(quien, uno)) };
      case 'falta-quien':
        return { forma, hacer: () => this.partidas.sinVenir(this.salaDe(quien, uno), elegidos[0] ?? '') };

      case 'resultado':
        return { forma, hacer: () => this.resultados.preguntar(quien, this.salaDe(quien, uno)) };
      case 'gana':
        return { forma, hacer: () => this.resultados.proponer(quien, this.salaDe(quien, uno), (dos === '1' ? 1 : 2) satisfies Equipo) };
      case 'confirma':
        return {
          forma: 'callado',
          hacer: () => this.resultados.confirmar(quien, this.base.sala(Number(uno)), Number(dos), tres === 'si'),
        };
      case 'revancha':
        return { forma: 'callado', hacer: () => this.partidas.revancha(this.salaDe(quien, uno).id) };

      case 'soldado':
        return { forma, hacer: () => this.miSoldado(quien) };
      case 'avisos':
        return { forma, hacer: () => this.alternarAvisos(quien) };
      case 'roles':
        return { forma, hacer: () => this.verRoles(quien) };
      case 'rol':
        return { forma, hacer: () => this.elegirRoles(quien, uno, elegidos) };
      case 'bando':
        return { forma, hacer: () => this.elegirBando(quien, uno, enPrivado) };

      default:
        return { forma: 'nuevo', hacer: () => vistas.nota('Ese botón ya no vale. Mira si hay un mensaje más nuevo.') };
    }
  }

  private salaDe(quien: Persona, id: string): Sala {
    const sala = this.base.sala(Number(id));
    if (!sala) throw new Aviso('Esa sala ya no existe.');
    if (!this.salas.puedeTocar(quien, sala) && !this.roles.manda(quien)) {
      throw new Aviso(sala.modo ? 'Eso lo tocan los que juegan esta partida.' : 'Entra en la sala para usar sus botones.');
    }
    return sala;
  }

  private async alternarAvisos(quien: Persona): Promise<Vista> {
    const { puesto, aviso } = await this.roles.alternarAvisos(quien);
    if (aviso) return vistas.nota(aviso);
    return vistas.nota(
      puesto
        ? '🔔 Avisos puestos: te menciono cuando alguien busque partida, como mucho una vez cada media hora.'
        : '🔕 Avisos quitados: ya no te menciono cuando alguien busque partida.',
    );
  }

  private async elegirRoles(quien: Persona, menu: string, elegidos: readonly string[]): Promise<Vista> {
    if (!esMenu(menu)) throw new Aviso('Ese menú ya no existe.');
    const { lleva, aviso } = await this.roles.elegir(quien, menu, elegidos);
    if (menu === 'bando') this.apuntarBando(quien, lleva);
    return vistas.roles(this.roles.menus(), lleva, aviso);
  }

  private async elegirBando(quien: Persona, bando: string, enPrivado: boolean): Promise<Vista> {
    if (!esBando(bando)) throw new Aviso('Ese bando no existe.');
    const { lleva, aviso } = await this.roles.ponerBando(quien, bando);
    this.apuntarBando(quien, lleva);
    if (aviso) return vistas.nota(aviso);
    // Desde «Mi soldado» se vuelve a enseñar, ya con su rango.
    if (enPrivado) return this.miSoldado(quien);
    const puntos = this.base.soldado(quien.id)?.puntos ?? 0;
    return vistas.nota(`Eres de **${bando}**. Tu rango: **${rangoDe(bando, puntos).nombre}**.`);
  }

  // --- Contestar -------------------------------------------------------------------------------------------------------------------------

  private async atender(i: Interaccion, accion: Accion): Promise<Respuesta> {
    const { forma } = accion;
    const trabajo = this.hacer(accion);
    const aTiempo = await Promise.race([trabajo, scheduler.wait(PLAZO).then(() => null)]);
    if (aTiempo) return this.responder(aTiempo.aparte ? 'nuevo' : forma, aTiempo.vista);

    // Con estas dos, «la respuesta original» es el mensaje del botón: una explicación no debe pisarlo.
    const sobreElMensaje = forma === 'cambia' || forma === 'callado';
    if (!sobreElMensaje) this.base.apuntarPendiente(i.token, Date.now() + VIDA_DEL_TOKEN);
    this.nucleo.despues(
      'contestar tarde',
      trabajo.then(({ vista, aparte }) => {
        if (!vista) return undefined;
        if (aparte && sobreElMensaje) return this.api.seguimiento(i.token, vista);
        if (aparte && forma === 'publico') return this.api.contestarEnPrivado(i.token, vista);
        return this.api.editarOriginal(i.token, vista);
      }).finally(() => this.base.quitarPendiente(i.token)),
    );
    if (sobreElMensaje) return { type: TipoRespuesta.DIFERIR_EDICION };
    return { type: TipoRespuesta.DIFERIR_MENSAJE, data: { flags: forma === 'nuevo' ? Marca.EFIMERO : 0 } };
  }

  /** Pase lo que pase hay algo que enseñar: nadie se queda con «la interacción ha fallado». */
  private async hacer(accion: Accion): Promise<Hecho> {
    try {
      return { vista: (await accion.hacer()) ?? undefined, aparte: false };
    } catch (error) {
      if (error instanceof Aviso) return { vista: vistas.nota(error.message), aparte: true };
      fallo('interacción', error);
      return { vista: vistas.nota('Algo ha fallado por mi lado. Prueba otra vez en un momento.'), aparte: true };
    }
  }

  private responder(forma: Forma, vista: Vista | undefined): Respuesta {
    if (!vista) return { type: TipoRespuesta.DIFERIR_EDICION };
    if (forma === 'cambia') return { type: TipoRespuesta.EDITAR, data: paraPublicar(vista) };
    return { type: TipoRespuesta.MENSAJE, data: paraPublicar(vista, forma === 'nuevo') };
  }
}

interface ServidorCompleto {
  id: string;
  unavailable?: boolean;
  channels: Canal[];
  roles: Rol[];
  members: Miembro[];
  voice_states: EstadoVoz[];
}
