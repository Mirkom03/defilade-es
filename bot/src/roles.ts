/**
 * Los roles que la gente se pone sola. Solo existen los de la lista cerrada de la configuración, y
 * los intocables no se tocan ni aunque alguien los metiera ahí por error.
 */

import type { Menu, RolElegible } from './config';
import { ErrorDiscord } from './discord';
import { Aviso, type Nucleo } from './nucleo';
import { esBando, type Bando } from './rangos';
import { fallo } from './registro';
import { lista } from './textos';
import type { Persona, Rol } from './tipos';
import { Turnos } from './turnos';

const MENUS: readonly Menu[] = ['bando', 'avisos'];
const ROL_DE_BUSQUEDA = 'Avisos de partida';
const ADMINISTRADOR = 1n << 3n;
const GESTIONAR_SERVIDOR = 1n << 5n;
/** Lo que tarda en no hacer falta recordar un cambio: para entonces Discord ya lo manda en cada toque. */
const MEMORIA = 30_000;

export interface CambioDeRoles {
  /** Con lo que se queda esa persona. */
  lleva: Set<string>;
  /** Explicación si algo no se ha podido. */
  aviso?: string;
}

export function esMenu(valor: string | undefined): valor is Menu {
  return MENUS.includes(valor as Menu);
}

export class Roles {
  /** Los roles que existen en el servidor y su puesto en la lista. Nulo si todavía no se sabe. */
  private existen: Map<string, number> | null = null;
  private readonly turnos = new Turnos();
  /** Cambios de hace un momento: con dos toques seguidos, el segundo llega con los roles de antes. */
  private readonly recientes = new Map<string, { roles: Map<string, boolean>; hasta: number }>();

  constructor(private readonly n: Nucleo) {}

  // --- Qué roles hay ---------------------------------------------------------------------------------

  actualizar(roles: readonly Rol[]): void {
    this.existen = new Map(roles.map((rol) => [rol.id, rol.position]));
  }

  /** Han cambiado uno: puede que de puesto. */
  cambiado(rol: Rol): void {
    this.existen?.set(rol.id, rol.position);
  }

  puesto(id: string): number {
    return this.existen?.get(id) ?? 0;
  }

  olvidar(): void {
    this.existen = null;
  }

  async preparar(): Promise<void> {
    if (this.existen) return;
    try {
      this.actualizar(await this.n.api.roles());
    } catch (error) {
      // Sin la lista se da por hecho que están todos; si falta alguno, Discord lo dirá al ponerlo.
      fallo('roles: no se pueden leer', error);
    }
  }

  /** Está en el servidor y no es de los intocables. */
  vale(rol: RolElegible): boolean {
    const intocable = this.n.cfg.roles.intocables.some((uno) => uno.id === rol.id);
    return rol.id !== '' && !intocable && (this.existen?.has(rol.id) ?? true);
  }

  menus(): Record<Menu, RolElegible[]> {
    const { bando, avisos } = this.n.cfg.roles;
    return { bando: bando.filter((rol) => this.vale(rol)), avisos: avisos.filter((rol) => this.vale(rol)) };
  }

  /** Los de la configuración que no están en el servidor. */
  faltan(): string[] {
    const { roles, rolSoldado, rolBots } = this.n.cfg;
    return [rolSoldado, rolBots, ...roles.bando, ...roles.avisos].filter((rol) => !this.vale(rol)).map((rol) => rol.nombre);
  }

  /** Al que se menciona cuando alguien busca partida. */
  get busqueda(): RolElegible | null {
    return this.menus().avisos.find((rol) => rol.nombre === ROL_DE_BUSQUEDA) ?? null;
  }

  // --- Qué lleva cada uno ------------------------------------------------------------------------------

  lleva(quien: Pick<Persona, 'id' | 'roles'>): Set<string> {
    const roles = new Set(quien.roles);
    const reciente = this.recientes.get(quien.id);
    if (reciente && reciente.hasta > Date.now()) {
      for (const [rol, puesto] of reciente.roles) puesto ? roles.add(rol) : roles.delete(rol);
    }
    return roles;
  }

  /** El bando que cuenta para el rango. Con varios puestos, sigue siendo el que ya contaba. */
  bandoDe(roles: ReadonlySet<string>, anterior: Bando | null): Bando | null {
    const suyos = this.n.cfg.roles.bando.filter((rol) => roles.has(rol.id)).map((rol) => rol.nombre).filter(esBando);
    return suyos.find((bando) => bando === anterior) ?? suyos[0] ?? null;
  }

  manda(quien: Persona): boolean {
    if (quien.permisos & (ADMINISTRADOR | GESTIONAR_SERVIDOR)) return true;
    return this.n.cfg.roles.intocables.some((rol) => rol.manda && quien.roles.includes(rol.id));
  }

  // --- Cambios -----------------------------------------------------------------------------------------

  /** Deja a alguien con los roles de ese menú que ha marcado, y solo con esos. */
  async elegir(quien: Persona, menu: Menu, elegidos: readonly string[]): Promise<CambioDeRoles> {
    await this.preparar();
    const opciones = this.menus()[menu];
    const permitidos = new Set(opciones.map((rol) => rol.id));
    // El menú solo enseña lo permitido, pero quien decide es esto.
    if (elegidos.some((id) => !permitidos.has(id))) throw new Aviso('Ese rol no se puede elegir. No he cambiado nada.');
    return this.cambiar(quien, opciones, new Set(elegidos), 'Lo ha elegido en el menú de roles');
  }

  /** Botón de bando: se queda con ese y suelta los otros dos. */
  async ponerBando(quien: Persona, bando: Bando): Promise<CambioDeRoles> {
    await this.preparar();
    const opciones = this.menus().bando;
    const elegido = opciones.find((rol) => rol.nombre === bando);
    if (!elegido) throw new Aviso(`El rol ${bando} no está en el servidor. Avisa a un Admin.`);
    return this.cambiar(quien, opciones, new Set([elegido.id]), 'Ha elegido bando con el botón');
  }

  /** Pone o quita el rol al que se menciona cuando alguien busca. */
  async alternarAvisos(quien: Persona): Promise<{ puesto: boolean; aviso?: string }> {
    await this.preparar();
    const rol = this.busqueda;
    if (!rol) throw new Aviso(`El rol ${ROL_DE_BUSQUEDA} no está en el servidor. Avisa a un Admin.`);
    const poner = !this.lleva(quien).has(rol.id);
    const cambio = await this.cambiar(quien, [rol], new Set(poner ? [rol.id] : []), 'Botón de avisos');
    return { puesto: cambio.lleva.has(rol.id), ...(cambio.aviso ? { aviso: cambio.aviso } : {}) };
  }

  private cambiar(quien: Persona, opciones: readonly RolElegible[], quiere: ReadonlySet<string>, motivo: string): Promise<CambioDeRoles> {
    return this.turnos.en(quien.id, async () => {
      const lleva = this.lleva(quien);
      const cambios = opciones.filter((rol) => lleva.has(rol.id) !== quiere.has(rol.id));
      const fallidos: { rol: RolElegible; error: unknown }[] = [];

      await Promise.all(
        cambios.map(async (rol) => {
          const poner = quiere.has(rol.id);
          try {
            if (poner) await this.n.api.ponerRol(quien.id, rol.id, motivo);
            else await this.n.api.quitarRol(quien.id, rol.id, motivo);
            if (poner) lleva.add(rol.id);
            else lleva.delete(rol.id);
            this.recordar(quien.id, rol.id, poner);
          } catch (error) {
            fallidos.push({ rol, error });
          }
        }),
      );

      if (!fallidos.length) return { lleva };
      for (const { rol, error } of fallidos) fallo('roles: no se puede cambiar', error, { rol: rol.nombre });
      return { lleva, aviso: this.explicar(fallidos) };
    });
  }

  private explicar(fallidos: readonly { rol: RolElegible; error: unknown }[]): string {
    const nombres = lista(fallidos.map(({ rol }) => `**${rol.nombre}**`));
    const sinPermiso = fallidos.every(({ error }) => error instanceof ErrorDiscord && error.estado === 403);
    return sinPermiso
      ? `⚠️ No puedo cambiarte ${nombres}: en la lista de roles del servidor, el mío está por debajo. Avisa a un Admin para que lo suba.`
      : `⚠️ Discord no me ha dejado cambiarte ${nombres}. Prueba otra vez en un momento.`;
  }

  private recordar(usuario: string, rol: string, puesto: boolean): void {
    const ahora = Date.now();
    for (const [clave, uno] of this.recientes) if (uno.hasta <= ahora) this.recientes.delete(clave);
    const suyos = this.recientes.get(usuario)?.roles ?? new Map<string, boolean>();
    suyos.set(rol, puesto);
    this.recientes.set(usuario, { roles: suyos, hasta: ahora + MEMORIA });
  }
}
