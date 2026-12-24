/** La cola de búsqueda: apuntarse, retar, emparejar y buscar sustituto cuando falta alguien. */

import type { Jugador, Sala } from './base';
import { Codigo, ErrorDiscord, VIDA_DEL_TOKEN } from './discord';
import type { Fijos } from './fijos';
import { elegirEmparejado, MODOS, modoParaDos, type EnCola, type IdModo } from './modos';
import { Aviso, type Nucleo } from './nucleo';
import type { Roles } from './roles';
import type { Salas } from './salas';
import type { Persona, Vista } from './tipos';
import { Turnos } from './turnos';
import * as vistas from './vistas';

/** Mensajes privados que se cambian de una vez cuando alguien entra o sale de la cola. */
const MAXIMO_AL_DIA = 15;

/** El último mensaje de búsqueda que tiene delante alguien, y que solo ve esa persona. */
interface Privado {
  token: string;
  hasta: number;
  contenido: string;
}

/** Una sala recién abierta, o gente que entra en una que ya estaba. */
interface Novedad {
  sala: number;
  estrena: boolean;
  nuevos: EnCola[];
}

export class Partidas {
  private readonly privados: Map<string, Privado>;
  private readonly turnos = new Turnos();

  constructor(
    private readonly n: Nucleo,
    private readonly fijos: Fijos,
    private readonly salas: Salas,
    private readonly roles: Roles,
  ) {
    // Los de antes de un reinicio siguen delante de la gente: hay que poder cambiarlos.
    this.privados = new Map(n.base.privados().map(({ usuario, token, hasta }) => [usuario, { token, hasta, contenido: '' }]));
  }

  recordarPrivado(usuario: string, token: string): void {
    const ahora = Date.now();
    for (const [otro, uno] of this.privados) if (uno.hasta <= ahora) this.olvidarPrivado(otro);
    const hasta = ahora + VIDA_DEL_TOKEN;
    this.privados.set(usuario, { token, hasta, contenido: '' });
    this.n.base.guardarPrivado(usuario, token, hasta);
  }

  private olvidarPrivado(usuario: string): void {
    this.privados.delete(usuario);
    this.n.base.quitarPrivado(usuario);
  }

  /** Cómo está alguien ahora mismo: en partida, buscando o sin hacer nada. */
  vista(usuario: string, nueva = false, nota?: string): Vista {
    const vista = this.componer(usuario, nueva, nota);
    const privado = this.privados.get(usuario);
    if (privado) privado.contenido = JSON.stringify(vista.componentes);
    return vista;
  }

  private componer(usuario: string, nueva: boolean, nota: string | undefined): Vista {
    const { base, cfg } = this.n;
    const sala = base.partidaDe(usuario);
    if (sala) return vistas.enPartida(cfg, sala, usuario, nueva, nota);
    return vistas.buscar({
      yo: base.enCola(usuario),
      otros: base.cola().filter((uno) => uno.usuario !== usuario),
      huecos: this.salas.huecos().map(({ modo, nombre }) => ({ modo, sala: nombre })),
      nota,
    });
  }

  async buscar(quien: Persona, modos: IdModo[]): Promise<Vista> {
    const { base, cfg, api } = this.n;
    if (await this.yaJuega(quien.id)) return this.vista(quien.id);

    const ahora = Date.now();
    const previa = base.enCola(quien.id);
    base.ponerEnCola({
      usuario: quien.id,
      nombre: quien.nombre,
      modos,
      desde: previa?.desde ?? ahora,
      caduca: ahora + cfg.ms.busqueda,
    });

    const jugando = await this.emparejar(quien.id);
    if (!jugando) {
      const uno = base.enCola(quien.id);
      const rol = this.roles.busqueda;
      if (uno?.aviso && rol) {
        const { aviso } = uno;
        const cambiar = (): Promise<void> => api.editar(cfg.canalPartidas, aviso, vistas.avisoDeBusqueda(uno, rol.id));
        this.n.despues('cambiar aviso', this.turnos.en(`aviso:${aviso}`, cambiar));
      } else this.n.despues('avisar', this.avisar());
    }
    return this.vista(quien.id, jugando);
  }

  /** También pasa por aquí quien pulsa dos veces: se espera a que la sala del primer toque esté abierta. */
  private async yaJuega(usuario: string): Promise<boolean> {
    const sala = this.n.base.partidaDe(usuario);
    if (sala) await this.salas.abrir(sala.id);
    return sala !== null;
  }

  dejar(quien: Persona): Vista {
    const fuera = this.n.base.sacarDeCola(quien.id);
    if (fuera) this.terminarBusqueda(fuera, false);
    this.n.panelCambia();
    return this.vista(quien.id);
  }

  /** Se ha ido del servidor: ni busca, ni juega, ni ocupa sitio en ningún equipo. */
  olvidar(usuario: string): void {
    const { base } = this.n;
    this.olvidarPrivado(usuario);
    const fuera = base.sacarDeCola(usuario);
    if (fuera) this.terminarBusqueda(fuera, false);
    const salas = base.salasCon(usuario);
    for (const id of salas) this.salas.liberar(id, usuario);
    if (!fuera && !salas.length) return;
    this.n.despues(
      'cubrir su hueco',
      this.emparejar(null).finally(() => {
        for (const id of salas) {
          this.salas.cerrarSiSobra(id);
          this.n.despues('mensaje de la sala', this.salas.pintar(id));
        }
      }),
    );
  }

  /** Botón «Jugar»: partida directa con alguien que está buscando. */
  async retar(quien: Persona, rival: string): Promise<Vista> {
    const { base } = this.n;
    if (await this.yaJuega(quien.id)) return this.vista(quien.id);
    if (rival === quien.id) return this.vista(quien.id, false, 'Ese eres tú. Espera a que aparezca alguien o elige a otro.');
    const otro = base.enCola(rival);
    if (!otro) return this.vista(quien.id, false, 'Esa persona ya no está buscando.');

    const yo = base.enCola(quien.id);
    const comunes = otro.modos.filter((modo) => yo?.modos.includes(modo));
    const modo = modoParaDos(comunes.length ? comunes : otro.modos);
    const ahora = Date.now();
    const reto = base.transaccion((): Novedad => {
      base.sacarDeCola(otro.usuario);
      base.sacarDeCola(quien.id);
      const propio = yo ?? { usuario: quien.id, nombre: quien.nombre, modos: [modo], desde: ahora, caduca: ahora, aviso: null };
      return { sala: this.salas.reservar(modo, [otro, propio], ahora), estrena: true, nuevos: [otro, propio] };
    });
    await this.montar(reto, quien.id);
    // Si el modo pide más gente, puede que en la cola ya la haya.
    await this.emparejar(null);
    return this.vista(quien.id, true);
  }

  // --- Falta alguien, salir y revancha ---------------------------------------------------------------------

  quienFalta(quien: Persona, sala: Sala): Vista {
    const ausentes = this.ausentes(sala).filter((uno) => uno.usuario !== quien.id);
    if (!ausentes.length) throw new Aviso('No falta nadie: están todos dentro de la sala.');
    return vistas.quienFalta(sala, ausentes);
  }

  async sinVenir(sala: Sala, ausente: string): Promise<Vista> {
    const uno = sala.jugadores.find((otro) => otro.usuario === ausente);
    if (!uno) throw new Aviso('Esa persona ya no está en la partida.');
    if (!this.ausentes(sala).includes(uno)) throw new Aviso('Acaba de llegar: ya está dentro de la sala.');

    this.salas.liberar(sala.id, ausente);
    await this.emparejar(null);
    this.n.despues('mensaje de la sala', this.salas.pintar(sala.id));

    const ahora = this.n.base.sala(sala.id)?.jugadores ?? [];
    const suplente = ahora.find((otro) => !sala.jugadores.some((antes) => antes.usuario === otro.usuario));
    if (suplente) return vistas.nota(`Hueco cubierto: entra <@${suplente.usuario}>, que estaba buscando.`);
    const modo = sala.modo ? MODOS[sala.modo].nombre : '';
    return vistas.nota(`Hueco abierto. El siguiente que busque **${modo}** entra en esta sala.`);
  }

  async salir(quien: Persona, id: number): Promise<Vista> {
    const { base } = this.n;
    if (base.partidaDe(quien.id)?.id === id) {
      this.salas.liberar(id, quien.id);
      await this.emparejar(null);
      this.salas.cerrarSiSobra(id);
      this.n.despues('mensaje de la sala', this.salas.pintar(id));
    }
    return this.vista(quien.id);
  }

  /** Otra con la misma gente. Quien se haya ido a otra partida o esté buscando deja su hueco. */
  async revancha(id: number): Promise<void> {
    const { base } = this.n;
    const sala = base.sala(id);
    if (!sala?.terminada) return;
    base.transaccion(() => {
      base.cambiarSala(id, { terminada: false, resultado: null, propuesta: null });
      if (!sala.modo) return;
      const siguen = sala.jugadores.filter((uno) => !base.enCola(uno.usuario));
      const seVan = [...sala.jugadores, ...sala.equipos].filter((uno) => !siguen.some((otro) => otro.usuario === uno.usuario));
      for (const uno of seVan) base.quitarPlaza(id, uno.usuario);
      base.cambiarSala(id, {
        abierta: siguen.length > 0 && siguen.length < MODOS[sala.modo].max,
        ...(siguen.some((uno) => uno.usuario === sala.anfitrion) ? {} : { anfitrion: siguen[0]?.usuario ?? null }),
      });
    });
    await this.emparejar(null);
    await this.salas.pintar(id);
  }

  private ausentes(sala: Sala): Jugador[] {
    // Sin gateway no se sabe quién ha llegado: que lo digan ellos.
    if (this.n.aCiegas()) return sala.jugadores;
    const dentro = this.salas.dentro(sala);
    return sala.jugadores.filter((uno) => !dentro.some((otro) => otro.usuario === uno.usuario));
  }

  caducar(ahora: number): void {
    const caducados = this.n.base.sacarCaducados(ahora);
    for (const uno of caducados) this.terminarBusqueda(uno, false);
    if (caducados.length) this.n.panelCambia();
  }

  // --- Emparejar ----------------------------------------------------------------------------------------------

  /**
   * Junta a todos los que se pueda. Las decisiones se toman de una vez, sin esperas, así que dos
   * búsquedas simultáneas no pueden quedarse con la misma persona. Verdadero si `quien` ya juega.
   */
  private async emparejar(quien: string | null): Promise<boolean> {
    const novedades = this.n.base.transaccion(() => this.decidir());
    this.n.panelCambia();
    const suya = novedades.find((una) => una.nuevos.some((uno) => uno.usuario === quien));
    for (const una of novedades) if (una !== suya) this.n.despues('montar partida', this.montar(una, null));
    if (suya) await this.montar(suya, quien);
    return suya !== undefined;
  }

  private decidir(): Novedad[] {
    const { base } = this.n;
    const novedades: Novedad[] = [];
    const ahora = Date.now();
    for (;;) {
      const cola = base.cola();
      const nueva = elegirEmparejado(cola);
      if (nueva) {
        for (const uno of nueva.jugadores) base.sacarDeCola(uno.usuario);
        novedades.push({ sala: this.salas.reservar(nueva.modo, nueva.jugadores, ahora), estrena: true, nuevos: nueva.jugadores });
        continue;
      }
      // Nadie completa una nueva: a ver si alguno cabe en una que ya está en marcha.
      const hueco = this.salas.huecos().flatMap((sala) => {
        const uno = cola.find((otro) => otro.modos.includes(sala.modo));
        return uno ? [{ sala, uno }] : [];
      })[0];
      if (!hueco) return novedades;
      base.sacarDeCola(hueco.uno.usuario);
      this.salas.ocupar(hueco.sala, hueco.uno, ahora);
      novedades.push({ sala: hueco.sala.id, estrena: false, nuevos: [hueco.uno] });
    }
  }

  /** Lleva a Discord lo decidido: abre la sala, avisa dentro y cambia los mensajes privados. */
  private async montar({ sala: id, estrena, nuevos }: Novedad, quien: string | null): Promise<void> {
    for (const uno of nuevos) this.terminarBusqueda(uno, true);
    try {
      if (estrena) await this.salas.abrir(id);
      else {
        const sala = this.n.base.sala(id);
        if (sala) for (const uno of nuevos) this.n.despues('anunciar', this.salas.decir(id, vistas.entraEnPartida(sala, uno)));
        this.n.despues('mensaje de la sala', this.salas.pintar(id));
      }
    } finally {
      for (const uno of nuevos) if (uno.usuario !== quien) this.refrescarPrivado(uno.usuario, true);
    }
  }

  // --- Mensajes privados ------------------------------------------------------------------------------------------

  /** Los que esperan ven quién llega y quién se va: si no, su mensaje seguiría diciendo que no hay nadie. */
  alDia(): void {
    for (const uno of this.n.base.cola().slice(0, MAXIMO_AL_DIA)) this.refrescarPrivado(uno.usuario, false);
  }

  private refrescarPrivado(usuario: string, nueva: boolean): void {
    if (!this.privados.has(usuario)) return;
    this.n.despues('mensaje privado', this.turnos.en(usuario, () => this.cambiarPrivado(usuario, nueva)));
  }

  private async cambiarPrivado(usuario: string, nueva: boolean): Promise<void> {
    for (let pisado = false; ; pisado = true) {
      const privado = this.privados.get(usuario);
      if (!privado || privado.hasta <= Date.now()) return;
      const antes = privado.contenido;
      const vista = this.vista(usuario, nueva);
      const enviado = privado.contenido;
      if (enviado === antes && !pisado) return;
      try {
        await this.n.api.editarOriginal(privado.token, vista);
      } catch (error) {
        if (!(error instanceof ErrorDiscord) || error.estado !== 404) throw error;
        // Ha cerrado el mensaje: no hay nada que cambiar.
        if (this.privados.get(usuario) === privado) this.olvidarPrivado(usuario);
        return;
      }
      // Si ha pulsado algo mientras tanto, esto puede haber quedado encima de lo nuevo: se repite con lo de ahora.
      if (this.privados.get(usuario) === privado && privado.contenido === enviado) return;
    }
  }

  // --- Aviso al rol ----------------------------------------------------------------------------------------------

  /**
   * Menciona al rol por quien más lleve buscando sin que se haya avisado. Como mucho sale uno cada media hora: a
   * quien le pille en medio le toca después, si sigue buscando. Por eso también pasa por aquí la alarma.
   */
  avisar(): Promise<void> {
    // De uno en uno: dos a la vez elegirían a la misma persona, y uno de los dos avisos se quedaría sin cerrar.
    return this.turnos.en('avisar', () => this.avisarDeUno());
  }

  private async avisarDeUno(): Promise<void> {
    const { base, cfg, api } = this.n;
    const rol = this.roles.busqueda;
    const ahora = Date.now();
    const ultimo = Number(base.ajuste('ultimo_aviso') ?? 0);
    if (!rol || ahora - ultimo < cfg.ms.entreAvisos) return;
    const uno = base.cola().find((otro) => !otro.aviso);
    if (!uno) return;

    // Se apunta antes de publicar: si buscan dos a la vez, solo sale uno.
    base.guardarAjuste('ultimo_aviso', String(ahora));
    let mensaje: string;
    try {
      mensaje = await api.publicar(cfg.canalPartidas, vistas.avisoDeBusqueda(uno, rol.id));
    } catch (error) {
      // Si es que Discord no deja, no se insiste hasta que vuelva a tocar.
      if (error instanceof ErrorDiscord && error.pasajero) base.guardarAjuste('ultimo_aviso', String(ultimo));
      throw error;
    }
    // Puede haber encontrado partida mientras se publicaba.
    if (base.enCola(uno.usuario)) base.guardarAviso(uno.usuario, mensaje);
    else this.terminarBusqueda({ ...uno, aviso: mensaje }, base.partidaDe(uno.usuario) !== null);
  }

  /** Su aviso cuenta cómo ha acabado y se borra al cabo de un rato: si desapareciera, quien lo vio no entendería nada. */
  private terminarBusqueda(uno: EnCola, juega: boolean): void {
    const { aviso } = uno;
    if (aviso) this.n.despues('cerrar aviso', this.turnos.en(`aviso:${aviso}`, () => this.cerrarAviso(uno, aviso, juega)));
  }

  private async cerrarAviso(uno: EnCola, mensaje: string, juega: boolean): Promise<void> {
    const { api, base, cfg } = this.n;
    const ahora = Date.now();
    base.apuntarSobra(mensaje, cfg.canalPartidas, ahora + cfg.ms.busqueda);
    try {
      await api.editar(cfg.canalPartidas, mensaje, vistas.avisoTerminado(uno, juega));
    } catch (error) {
      // No se puede cambiar: mejor ninguno que uno que dice que sigue buscando.
      base.apuntarSobra(mensaje, cfg.canalPartidas, ahora);
      await this.fijos.barrer();
      if (!(error instanceof ErrorDiscord) || error.codigo !== Codigo.DEMASIADAS_EDICIONES) throw error;
    }
  }
}
