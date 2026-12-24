/**
 * Las salas de voz: abrirlas, repartir a la gente por equipos, volver a juntarla y borrarlas cuando
 * sobran. Ninguna lleva límite de gente. Solo se borra lo que está apuntado en la tabla `canales`,
 * que es lo que ha creado el bot; las salas fijas del servidor no aparecen ahí nunca.
 *
 * La base dice cómo tiene que quedar cada sala y `acomodar` pone Discord así. Si el bot se reinicia
 * a medias, la alarma lo termina.
 */

import type { Alineado, CambiosSala, EnVoz, Equipo, Jugador, Papel, Sala } from './base';
import { Codigo, ErrorDiscord, momentoDe } from './discord';
import type { Fijos } from './fijos';
import { MODOS, nombreLibre, sortear, type IdModo } from './modos';
import { Aviso, type Nucleo } from './nucleo';
import { fallo } from './registro';
import { lista, recortar } from './textos';
import { VOZ, type Canal, type Persona, type Vista } from './tipos';
import { Turnos } from './turnos';
import * as vistas from './vistas';

const TODAS: readonly Papel[] = [0, 1, 2];
const LAS_DE_EQUIPO: readonly Papel[] = [1, 2];
const NOMBRE_CREAR = '🆕┃Crear sala';
/** En los ajustes, en lugar del id: un admin ha borrado «Crear sala» y no hay que volver a ponerla. */
const QUITADA = 'quitada';

const clave = (id: number): string => `sala:${id}`;
const tarjeta = (canal: string): string => `tarjeta:${canal}`;

/** Alguien a quien Discord no ha dejado cambiar de sala. */
interface Quieto {
  quien: Jugador;
  error: unknown;
}

function equipoCorto(equipos: readonly Alineado[]): Equipo {
  return vistas.delEquipo(equipos, 1).length <= vistas.delEquipo(equipos, 2).length ? 1 : 2;
}

function repartir(gente: readonly Jugador[], actuales: readonly Alineado[] = []): Alineado[] {
  const antes = gente.map((uno) => actuales.find((otro) => otro.usuario === uno.usuario)?.equipo);
  const conocidos = antes.every((equipo) => equipo !== undefined) ? antes : undefined;
  const equipos = sortear(gente.length, conocidos);
  return gente.map((uno, i) => ({ usuario: uno.usuario, nombre: uno.nombre, equipo: equipos[i] === 1 ? 1 : 2 }));
}

function sinPermiso(quietos: readonly Quieto[]): boolean {
  return quietos.some(({ error }) => error instanceof ErrorDiscord && error.estado === 403);
}

export class Salas {
  private readonly turnos = new Turnos();
  private readonly porRepintar = new Set<number>();
  private readonly borrando = new Set<number>();
  private readonly cambiando = new Set<number>();
  /** Quien llega tarde a unos equipos ya separados recibe el aviso una vez, no cada vez que entra. */
  private readonly avisados = new Set<string>();
  /** Al juntarlas no se pudo mover a todos. Ya lo saben: no se les arrastra más tarde sin que lo pidan. */
  private readonly sinInsistir = new Set<number>();

  constructor(
    private readonly n: Nucleo,
    private readonly fijos: Fijos,
  ) {}

  // --- Consultas ----------------------------------------------------------------------------------------

  dentro(sala: Sala, papeles: readonly Papel[] = TODAS): EnVoz[] {
    return this.n.presencia.en(papeles.flatMap((papel) => sala.canales[papel] ?? []));
  }

  /** Partidas a las que les falta gente y a las que tiene sentido mandarla. */
  huecos(): (Sala & { modo: IdModo })[] {
    return this.n.base
      .salas()
      .filter(
        (sala): sala is Sala & { modo: IdModo } =>
          sala.modo !== null &&
          sala.abierta &&
          !sala.terminada &&
          sala.vaciaDesde === null &&
          sala.jugadores.length > 0 &&
          sala.jugadores.length < MODOS[sala.modo].max &&
          !this.borrando.has(sala.id),
      );
  }

  /** Lo que sale en «En partida»: partidas en marcha y salas a mano con gente. */
  enMarcha(): { sala: Sala; dentro: number }[] {
    return this.n.base
      .salas()
      .filter((sala) => sala.canales[0] && !sala.terminada && !this.borrando.has(sala.id))
      .map((sala) => ({ sala, dentro: this.dentro(sala).length }))
      .filter(({ sala, dentro }) => (sala.modo === null ? dentro > 0 : sala.jugadores.length > 0));
  }

  /** Los botones de una sala son de quien la juega; en las abiertas a mano, de quien está dentro. */
  puedeTocar(quien: Persona, sala: Sala): boolean {
    const juega = [...sala.jugadores, ...sala.equipos].some((uno) => uno.usuario === quien.id);
    if (juega || sala.modo !== null) return juega;
    return sala.duenio === quien.id || this.dentro(sala).some((uno) => uno.usuario === quien.id) || this.n.aCiegas();
  }

  /** Si se ofrece «Separar equipos»: nunca en un 1v1, siempre en las salas a mano. */
  private separable(sala: Sala): boolean {
    if (sala.modo === null) return true;
    const modo = MODOS[sala.modo];
    if (modo.max === 2) return false;
    if (modo.enfrentados) return modo.min > 2 || sala.jugadores.length > 2;
    return this.repartibles(sala).length >= 4;
  }

  /** A quién se reparte: en una partida, a quien la juega; en una sala a mano, a quien esté dentro. */
  private repartibles(sala: Sala): Jugador[] {
    const dentro = this.dentro(sala);
    if (sala.modo === null) return dentro;
    if (MODOS[sala.modo].enfrentados) return sala.jugadores;
    // CO-OP y Sandbox no llevan equipos de antemano: entra también quien se haya sumado en la sala.
    return [...sala.jugadores, ...dentro.filter((uno) => !sala.jugadores.some((otro) => otro.usuario === uno.usuario))];
  }

  // --- Plazas. Sin esperas: se usan dentro de una transacción ---------------------------------------------

  reservar(modo: IdModo, jugadores: readonly Jugador[], ahora: number): number {
    const { base } = this.n;
    const id = base.crearSala({
      nombre: nombreLibre(new Set(base.salas().map((sala) => sala.nombre))),
      modo,
      duenio: null,
      anfitrion: jugadores[0]?.usuario ?? null,
      abierta: jugadores.length < MODOS[modo].max,
      creada: ahora,
    });
    for (const uno of jugadores) base.darPlaza(id, uno);
    if (MODOS[modo].enfrentados) base.ponerEquipos(id, repartir(jugadores));
    return id;
  }

  /** Mete a alguien en un hueco. Si había equipos, va al que tenga menos gente. */
  ocupar(sala: Sala & { modo: IdModo }, jugador: Jugador, ahora: number): void {
    const { base } = this.n;
    base.darPlaza(sala.id, jugador);
    if (MODOS[sala.modo].enfrentados || sala.equipos.length) {
      base.ponerEquipo(sala.id, { usuario: jugador.usuario, nombre: jugador.nombre, equipo: equipoCorto(sala.equipos) });
    }
    base.cambiarSala(sala.id, {
      abierta: sala.jugadores.length + 1 < MODOS[sala.modo].max,
      propuesta: null,
      // Si aún no ha entrado nadie, el recién llegado también tiene su tiempo para llegar.
      ...(sala.usada ? {} : { creada: ahora }),
    });
  }

  liberar(id: number, usuario: string): void {
    const { base } = this.n;
    base.quitarPlaza(id, usuario);
    const sala = base.sala(id);
    if (!sala) return;
    base.cambiarSala(id, {
      abierta: sala.jugadores.length > 0,
      propuesta: null,
      ...(sala.anfitrion === usuario ? { anfitrion: sala.jugadores[0]?.usuario ?? null } : {}),
    });
  }

  // --- Abrir ------------------------------------------------------------------------------------------------

  /**
   * Crea la sala en Discord y deja dentro su mensaje, que es el que avisa a los jugadores. Vuelve en
   * cuanto se puede entrar. Si Discord falla de paso, la alarma lo sigue intentando.
   */
  abrir(id: number, recuperando = false): Promise<void> {
    return this.turnos.en(clave(id), async () => {
      const { base, api, cfg } = this.n;
      const sala = base.sala(id);
      if (!sala || sala.canales[0]) return;
      try {
        await this.crearCanal(sala, 0, recuperando ? sala.creada : null);
      } catch (error) {
        fallo('salas: no se puede abrir', error);
        if (error instanceof ErrorDiscord && error.pasajero) return;
        base.borrarSala(id);
        this.n.panelCambia();
        if (sala.modo) this.n.despues('avisar sin sala', api.publicar(cfg.canalPartidas, vistas.sinSala(sala)));
        throw new Aviso('Discord no me deja abrir la sala. Quedad en una de las fijas y avisad a un Admin.');
      }
      this.n.panelCambia();
      this.n.despues('mensaje de la sala', this.pintar(id));
    });
  }

  private async crearCanal(sala: Sala, papel: Papel, rescatarDesde: number | null): Promise<void> {
    const { api, base, cfg } = this.n;
    const nombre = vistas.nombreDeCanal(sala, papel);
    // Las de equipo comparten puesto con la común: a igual puesto, Discord las pone justo debajo.
    const crear = (): Promise<Canal> => api.crearVoz(nombre, cfg.categoriaSalas, papel === 0 ? null : sala.posicion);

    const inicio = Date.now();
    let canal = rescatarDesde === null ? null : await this.rescatar(nombre, rescatarDesde);
    if (!canal) {
      try {
        canal = await crear();
      } catch (error) {
        // Sin respuesta no se sabe si llegó a crearla: se mira antes de pedirla otra vez.
        if (!(error instanceof ErrorDiscord) || !error.pasajero) throw error;
        await scheduler.wait(cfg.ms.reintento);
        canal = (await this.rescatar(nombre, inicio)) ?? (await crear());
      }
    }
    base.guardarCanal(canal.id, sala.id, papel);
    if (papel === 0 && canal.position !== undefined) base.cambiarSala(sala.id, { posicion: canal.position });
  }

  /** Busca una sala que se creó justo antes de un corte y no llegó a apuntarse. */
  private async rescatar(nombre: string, desde: number | null): Promise<Canal | null> {
    const { api, base, cfg } = this.n;
    const apuntadas = new Set(base.canalesPropios());
    const canales = await api.canales();
    return (
      canales.find(
        (canal) =>
          canal.type === VOZ &&
          canal.parent_id === cfg.categoriaSalas &&
          canal.name === nombre &&
          !apuntadas.has(canal.id) &&
          (desde === null || momentoDe(canal.id) >= desde - 5_000),
      ) ?? null
    );
  }

  // --- Salas a mano -------------------------------------------------------------------------------------------

  /** La sala de alguien: la que ya tenga abierta o una nueva. */
  propia(quien: Jugador): Promise<{ id: number; canal: string; yaEstaba: boolean }> {
    return this.turnos.en(`propia:${quien.usuario}`, async () => {
      const { base } = this.n;
      const actual = base.salaDeDuenio(quien.usuario);
      const suya = actual && !this.borrando.has(actual.id) ? actual : null;
      const id =
        suya?.id ??
        base.crearSala({
          nombre: `Sala de ${recortar(quien.nombre, 60)}`,
          modo: null,
          duenio: quien.usuario,
          anfitrion: null,
          abierta: false,
          creada: Date.now(),
        });
      await this.abrir(id, suya !== null);
      const canal = base.sala(id)?.canales[0];
      if (!canal) throw new Aviso('Discord está tardando en abrir la sala. Prueba otra vez en un momento.');
      return { id, canal, yaEstaba: suya !== null };
    });
  }

  /** El canal «Crear sala»: quien entra en él recibe una sala propia. */
  get canalCrear(): string | null {
    const guardado = this.n.cfg.crearSala || this.n.base.ajuste('crear_sala');
    return guardado && guardado !== QUITADA ? guardado : null;
  }

  /** Pone el canal «Crear sala» si no está. Con `aunqueSeQuitara`, también si alguien lo borró. */
  prepararCrear(aunqueSeQuitara = false): Promise<void> {
    return this.turnos.en('crear', async () => {
      const { api, base, cfg } = this.n;
      if (cfg.crearSala) return;
      const guardado = base.ajuste('crear_sala');
      if (guardado && (guardado !== QUITADA || !aunqueSeQuitara)) return;
      const canal = (await this.rescatar(NOMBRE_CREAR, null)) ?? (await api.crearVoz(NOMBRE_CREAR, cfg.categoriaSalas, null));
      base.guardarAjuste('crear_sala', canal.id);
    });
  }

  private async atenderCrear(quien: Jugador): Promise<void> {
    const turno = `atender:${quien.usuario}`;
    if (this.turnos.ocupado(turno)) return;
    await this.turnos.en(turno, async () => {
      const { id, canal } = await this.propia(quien);
      const espera = this.n.presencia.canalDe(quien.usuario) === this.canalCrear;
      if (espera && (await this.llevar(quien, canal))) return;
      // Se ha ido antes de que estuviera lista: si no la ha estrenado nadie, fuera.
      if (this.n.base.sala(id)?.usada === false) await this.borrar(id);
    });
  }

  // --- Separar y juntar ------------------------------------------------------------------------------------------

  /** Una sala para cada equipo, y cada uno a la suya. Si dos lo pulsan a la vez, el segundo no hace nada. */
  separar(id: number): Promise<void> {
    return this.turnos.en(clave(id), async () => {
      const { base } = this.n;
      const sala = base.sala(id);
      if (!sala || sala.separada) return;
      const gente = this.repartibles(sala);
      if (gente.length < 2) throw new Aviso('Para separar equipos tenéis que ser al menos dos dentro de la sala.');

      // Se respetan los equipos que ya haya si son justo los que están; si no, se sortea.
      const valen = sala.equipos.length === gente.length && gente.every((uno) => sala.equipos.some((otro) => otro.usuario === uno.usuario));
      base.transaccion(() => {
        if (!valen) base.ponerEquipos(id, repartir(gente));
        base.cambiarSala(id, { separada: true, equiposVaciosDesde: Date.now(), equiposUsados: false });
      });
      this.quejarseAlSeparar(await this.acomodar(id));
    });
  }

  /** Todos de vuelta a la común, y fuera las de equipo que se queden vacías. */
  juntar(id: number): Promise<void> {
    return this.turnos.en(clave(id), async () => {
      const { base } = this.n;
      const sala = base.sala(id);
      if (!sala || !vistas.siguenSeparados(sala)) return;
      base.cambiarSala(id, { separada: false, equiposVaciosDesde: null, equiposUsados: false });
      this.sinInsistir.delete(id);
      const quietos = await this.acomodar(id);
      if (!quietos.length) return;
      const comun = `<#${sala.canales[0]}>`;
      throw new Aviso(
        sinPermiso(quietos)
          ? `No tengo permiso para moveros de sala. Volved vosotros a ${comun} y avisad a un Admin. Las de equipo se cierran cuando no quede nadie dentro.`
          : `Discord no me ha dejado traer a ${lista(quietos.map(({ quien }) => `<@${quien.usuario}>`))}. Su sala sigue abierta: vuelve a pulsar **Juntar a todos** o que entren en ${comun}.`,
      );
    });
  }

  private quejarseAlSeparar(quietos: readonly Quieto[]): void {
    if (!quietos.length) return;
    throw new Aviso(
      sinPermiso(quietos)
        ? 'No tengo permiso para moveros de sala. Entrad vosotros en la de vuestro equipo y avisad a un Admin.'
        : `Discord no me ha dejado mover a ${lista(quietos.map(({ quien }) => `<@${quien.usuario}>`))}. Las salas ya están: solo falta entrar en la de su equipo.`,
    );
  }

  /** Nuevo sorteo. Si ya están separados, cada uno pasa a la sala que le toque ahora. */
  async cambiarEquipos(id: number): Promise<void> {
    if (this.cambiando.has(id)) return;
    this.cambiando.add(id);
    try {
      await this.turnos.en(clave(id), async () => {
        const { base } = this.n;
        const sala = base.sala(id);
        if (!sala) return;
        const gente = this.repartibles(sala);
        if (gente.length < 2) throw new Aviso('Para sortear equipos tenéis que ser al menos dos dentro de la sala.');
        base.transaccion(() => {
          base.ponerEquipos(id, repartir(gente, sala.equipos));
          base.cambiarSala(id, { propuesta: null });
        });
        this.quejarseAlSeparar(await this.acomodar(id));
      });
    } finally {
      this.cambiando.delete(id);
    }
  }

  /** Pone Discord como dice la base: las salas que tocan y cada uno en la suya. Devuelve a quién no ha podido mover. */
  private async acomodar(id: number, recuperando = false): Promise<Quieto[]> {
    const { base } = this.n;
    let sala = base.sala(id);
    if (!sala) return [];

    let quietos: Quieto[] = [];
    if (sala.separada) {
      const actual = sala;
      const faltan = LAS_DE_EQUIPO.filter((papel) => !actual.canales[papel]);
      const desde = recuperando ? (actual.equiposVaciosDesde ?? actual.creada) : null;
      const creadas = await Promise.allSettled(faltan.map((papel) => this.crearCanal(actual, papel, desde)));
      const fallida = creadas.find((una) => una.status === 'rejected');
      if (fallida) {
        // Media separación no sirve: se vuelve a la común y se quita la que haya salido.
        fallo('salas: no se pueden separar', fallida.reason);
        base.cambiarSala(id, { separada: false, equiposVaciosDesde: null });
        await this.acomodar(id);
        throw new Aviso('Discord no me ha dejado abrir las salas de equipo. Seguís todos en la común; prueba otra vez en un momento.');
      }
      sala = base.sala(id);
      if (!sala) return [];
      const { equipos, canales } = sala;
      quietos = await this.llevarATodos(sala, (uno) => {
        // Quien no tiene equipo ha venido a mirar: se queda donde está.
        const equipo = equipos.find((otro) => otro.usuario === uno.usuario)?.equipo;
        return equipo && canales[equipo];
      });
    } else if (vistas.siguenSeparados(sala)) {
      const { canales } = sala;
      if (!this.sinInsistir.has(id)) quietos = await this.llevarATodos(sala, () => canales[0]);
      if (quietos.length) this.sinInsistir.add(id);
      await this.quitarVacias(id);
      this.olvidarAvisados(id);
    }
    this.marcar(id);
    await this.pintar(id);
    return quietos;
  }

  /** Mueve a la vez a los que están en las salas de la partida. Devuelve a los que Discord no ha dejado mover. */
  private async llevarATodos(sala: Sala, destinoDe: (uno: EnVoz) => string | undefined): Promise<Quieto[]> {
    const quietos: Quieto[] = [];
    await Promise.all(
      this.dentro(sala).map(async (uno) => {
        const destino = destinoDe(uno);
        if (!destino || destino === uno.canal) return;
        try {
          await this.llevar(uno, destino);
        } catch (error) {
          fallo('salas: no se puede mover', error);
          quietos.push({ quien: uno, error });
        }
      }),
    );
    return quietos;
  }

  /** Fuera las de equipo en las que no quede nadie. Borrar una con gente dentro los echaría de la voz. */
  private async quitarVacias(id: number): Promise<void> {
    const sala = this.n.base.sala(id);
    if (!sala || !this.n.vozFiable()) return;
    const vacias = LAS_DE_EQUIPO.filter((papel) => !this.dentro(sala, [papel]).length);
    await Promise.all(vacias.flatMap((papel) => sala.canales[papel] ?? []).map((canal) => this.quitarCanal(canal)));
  }

  private async llevar(quien: Jugador, canal: string): Promise<boolean> {
    const { api, presencia } = this.n;
    const version = presencia.version(quien.usuario);
    const movido = await api.mover(quien.usuario, canal);
    // Si mientras tanto ha llegado un aviso de Discord, ese es más nuevo que esto.
    if (presencia.version(quien.usuario) === version) {
      presencia.poner(quien.usuario, quien.nombre, movido ? canal : null);
      const sala = this.n.base.salaDeCanal(canal);
      if (sala) this.marcar(sala.sala);
    }
    return movido;
  }

  // --- Lo que cuenta Discord ------------------------------------------------------------------------------------------

  /** Alguien ha entrado, salido o cambiado de canal de voz. */
  alMoverse(quien: Jugador, antes: string | null, ahora: string | null): void {
    const { base } = this.n;
    const de = antes ? base.salaDeCanal(antes) : null;
    const a = ahora ? base.salaDeCanal(ahora) : null;
    if (a?.papel === 0 && de?.sala !== a.sala) this.alLlegar(a.sala, quien);
    for (const id of new Set([de?.sala, a?.sala])) if (id !== undefined) this.hayMovimiento(id);
    if (ahora !== null && ahora === this.canalCrear) this.n.despues('crear sala', this.atenderCrear(quien));
  }

  /** Llega a la común con los equipos ya separados: hay que decirle a qué sala va. */
  private alLlegar(id: number, quien: Jugador): void {
    const { base, api } = this.n;
    const sala = base.sala(id);
    const comun = sala?.canales[0];
    if (!sala?.separada || !comun) return;

    let suyo = sala.equipos.find((uno) => uno.usuario === quien.usuario);
    if (!suyo) {
      // En una partida por equipos juega quien dice la base; los demás vienen a mirar.
      if (sala.modo && MODOS[sala.modo].enfrentados) return;
      suyo = { usuario: quien.usuario, nombre: quien.nombre, equipo: equipoCorto(sala.equipos) };
      base.ponerEquipo(id, suyo);
    }

    const canal = sala.canales[suyo.equipo];
    const marca = `${id}:${quien.usuario}`;
    if (!canal || this.avisados.has(marca)) return;
    this.avisados.add(marca);
    this.n.despues('decir equipo', api.publicar(comun, vistas.tuEquipo(suyo, canal)));
  }

  /** Alguien ha borrado un canal a mano, o es el eco de uno que ha borrado el bot. */
  alBorrarse(canal: string): void {
    const { base, cfg } = this.n;
    if (canal === this.canalCrear && !cfg.crearSala) {
      base.guardarAjuste('crear_sala', QUITADA);
      return;
    }
    const suyo = base.salaDeCanal(canal);
    if (!suyo) return;
    base.quitarCanal(canal);
    const sala = base.sala(suyo.sala);
    if (!sala || this.borrando.has(sala.id)) return;
    if (suyo.papel !== 0) {
      if (sala.separada) this.n.despues('juntar', this.juntar(sala.id));
    } else if (!this.dentro(sala).length) {
      this.n.despues('cerrar sala', this.borrar(sala.id));
    }
  }

  /** Discord acaba de mandar la foto completa del servidor, con sus canales, o de repetir lo que faltaba. */
  alPonerseAlDia(existen: ReadonlySet<string> | null): void {
    const { base } = this.n;
    if (existen) {
      const faltan = [...base.canalesPropios(), this.canalCrear].filter((canal) => canal !== null && !existen.has(canal));
      if (faltan.length) this.n.despues('canales que faltan', this.darPorBorrados(faltan as string[]));
    }
    for (const sala of base.salas()) this.hayMovimiento(sala.id);
    this.atenderEspera();
  }

  /** La foto puede ser de un momento antes de que el bot creara la sala: antes de olvidarla se pregunta. */
  private async darPorBorrados(faltan: readonly string[]): Promise<void> {
    const canales = new Set((await this.n.api.canales()).map((canal) => canal.id));
    for (const canal of faltan) if (!canales.has(canal)) this.alBorrarse(canal);
  }

  private atenderEspera(): void {
    const crear = this.canalCrear;
    if (crear) for (const uno of this.n.presencia.en([crear])) this.n.despues('crear sala', this.atenderCrear(uno));
  }

  private hayMovimiento(id: number): void {
    this.marcar(id);
    this.repintar(id);
    this.n.panelCambia();
  }

  // --- Limpieza -----------------------------------------------------------------------------------------------------------

  /** Apunta desde cuándo está vacía. Cuentan las tres salas: la común no sobra mientras haya gente en las de equipo. */
  private marcar(id: number, ahora = Date.now()): void {
    const sala = this.n.base.sala(id);
    if (!sala) return;
    const enEquipos = this.dentro(sala, LAS_DE_EQUIPO).length;
    const cambios: CambiosSala = {};

    if (enEquipos + this.dentro(sala, [0]).length > 0) {
      if (!sala.usada) cambios.usada = true;
      if (sala.vaciaDesde !== null) cambios.vaciaDesde = null;
    } else if (sala.usada && sala.vaciaDesde === null) cambios.vaciaDesde = ahora;

    if (sala.separada) {
      if (enEquipos > 0) {
        if (!sala.equiposUsados) cambios.equiposUsados = true;
        if (sala.equiposVaciosDesde !== null) cambios.equiposVaciosDesde = null;
      } else if (sala.equiposVaciosDesde === null) cambios.equiposVaciosDesde = ahora;
    }
    this.n.base.cambiarSala(id, cambios);
  }

  /** Repaso de la alarma: borra lo que sobra y termina lo que se quedara a medias. */
  revisar(ahora: number): void {
    const { salaVacia, salaSinEstrenar } = this.n.cfg.ms;
    const fiable = this.n.vozFiable();
    // Sin saber seguro quién está en voz no se da nada por vacío: ni se borra ni se junta.
    const pasado = (desde: number | null, espera: number): boolean => fiable && desde !== null && ahora - desde >= espera;

    for (const { id } of this.n.base.salas()) {
      if (this.turnos.ocupado(clave(id))) continue;
      this.marcar(id, ahora);
      const sala = this.n.base.sala(id);
      if (!sala) continue;
      const sobra = sala.usada
        ? pasado(sala.vaciaDesde, salaVacia)
        : pasado(sala.creada, salaSinEstrenar) || (sala.modo !== null && !sala.jugadores.length);
      const aMedias = sala.separada ? !sala.canales[1] || !sala.canales[2] : vistas.siguenSeparados(sala);
      const atrasada = TODAS.some((papel) => this.fijos.atrasado(tarjeta(sala.canales[papel] ?? ''), ahora));

      if (sobra) this.n.despues('borrar sala', this.borrar(id));
      else if (!sala.canales[0]) this.n.despues('abrir sala', this.abrir(id, true));
      else if (sala.separada && pasado(sala.equiposVaciosDesde, sala.equiposUsados ? salaVacia : salaSinEstrenar)) {
        this.n.despues('juntar', this.juntar(id));
      } else if (aMedias) this.n.despues('terminar sala', this.turnos.en(clave(id), () => this.acomodar(id, true)));
      else if (atrasada) this.n.despues('mensaje de la sala', this.pintar(id));
    }
    this.atenderEspera();
  }

  /** Gente que puede estar en alguna sala del bot. Sin gateway, es a quien hay que preguntar dónde está. */
  sospechosos(): Jugador[] {
    const { base, presencia } = this.n;
    const gente = new Map<string, Jugador>();
    for (const uno of presencia.en(base.canalesPropios())) gente.set(uno.usuario, uno);
    for (const sala of base.salas()) for (const uno of [...sala.jugadores, ...sala.equipos]) gente.set(uno.usuario, uno);
    return [...gente.values()];
  }

  /** Quita ahora mismo la sala de una partida en la que no queda nadie, sin esperar a que caduque. */
  cerrarSiSobra(id: number): void {
    const sala = this.n.base.sala(id);
    if (sala?.modo && !sala.jugadores.length && !this.dentro(sala).length) this.n.despues('cerrar sala', this.borrar(id));
  }

  private borrar(id: number): Promise<void> {
    return this.turnos.en(clave(id), async () => {
      const { base } = this.n;
      const sala = base.sala(id);
      // Entre que se decide y le toca el turno puede haber entrado alguien.
      if (!sala || this.dentro(sala).length) return;
      // Y si no se sabe quién hay, puede haberlo sin que se vea: la limpieza volverá a mirar.
      if (!this.n.vozFiable() && TODAS.some((papel) => sala.canales[papel])) return;
      this.borrando.add(id);
      try {
        // Desde ya, a sus jugadores no les cuenta como partida en curso.
        if (!sala.terminada) base.cambiarSala(id, { terminada: true });
        await Promise.all(LAS_DE_EQUIPO.flatMap((papel) => sala.canales[papel] ?? []).map((canal) => this.quitarCanal(canal)));
        if (sala.canales[0]) await this.quitarCanal(sala.canales[0]);
        base.borrarSala(id);
        this.olvidarAvisados(id);
        this.sinInsistir.delete(id);
      } finally {
        this.borrando.delete(id);
      }
      this.n.panelCambia();
    });
  }

  private async quitarCanal(canal: string): Promise<void> {
    await this.n.api.borrarCanal(canal);
    this.n.base.quitarCanal(canal);
  }

  private olvidarAvisados(id: number): void {
    for (const marca of this.avisados) if (marca.startsWith(`${id}:`)) this.avisados.delete(marca);
  }

  // --- Mensajes fijos de la sala ------------------------------------------------------------------------------------------------

  /** Dentro de un momento, para que diez entradas seguidas sean una sola edición. */
  private repintar(id: number): void {
    if (this.porRepintar.has(id)) return;
    this.porRepintar.add(id);
    setTimeout(() => {
      this.porRepintar.delete(id);
      this.n.despues('mensaje de la sala', this.pintar(id));
    }, this.n.cfg.ms.panel);
  }

  /** Pone al día el mensaje de la común y el de cada equipo. */
  pintar(id: number): Promise<void> {
    return this.turnos.en(`mensaje:${id}`, async () => {
      const sala = this.n.base.sala(id);
      if (!sala || this.borrando.has(id)) return;
      const estado: vistas.EstadoSala = {
        sala,
        dentro: new Set(this.dentro(sala).map((uno) => uno.usuario)),
        separable: this.separable(sala),
      };
      await Promise.all(
        TODAS.map(async (papel) => {
          const canal = sala.canales[papel];
          if (!canal) return;
          const pintar = (): Vista => (papel === 0 ? vistas.tarjetaComun(estado) : vistas.tarjetaEquipo(estado, papel));
          try {
            await this.fijos.poner(tarjeta(canal), canal, pintar, { avisa: true, caduca: true });
          } catch (error) {
            // Han borrado el canal entero: ya no hay dónde ponerlo.
            if (!(error instanceof ErrorDiscord) || error.codigo !== Codigo.CANAL_DESCONOCIDO) throw error;
          }
        }),
      );
    });
  }

  /** Mensaje suelto en el chat de la sala común. */
  async decir(id: number, vista: Vista): Promise<void> {
    const canal = this.n.base.sala(id)?.canales[0];
    if (canal) await this.n.api.publicar(canal, vista);
  }
}
