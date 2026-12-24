/**
 * El rol que lleva cada uno solo por estar en el servidor: Soldado la gente y Bots los bots. Se pone al entrar y,
 * por si alguien entró con el bot caído o Discord falló en ese momento, también en un repaso: al empezar cada
 * sesión, cuando cambian los roles del servidor y cada hora.
 */

import type { RolElegible } from './config';
import { Codigo, ErrorDiscord, PAGINA_DE_MIEMBROS } from './discord';
import type { Nucleo } from './nucleo';
import { fallo } from './registro';
import type { Roles } from './roles';
import type { Miembro } from './tipos';

/** Cada vez que suena la alarma. Discord deja poner pocos roles a la vez, y de ahí salen también los que la gente elige. */
const POR_LATIDO = 10;
const REINTENTO = 5 * 60_000;

export class Altas {
  /** A quién le falta el suyo. Si el bot se reinicia se pierde, y el repaso los vuelve a encontrar. */
  private readonly faltan = new Map<string, RolElegible>();
  /** Con quién se ha negado Discord. Con ellos no se vuelve a probar hasta el próximo repaso. */
  private readonly negados = new Map<string, RolElegible>();
  /** Los roles que lleva el propio bot. Nulo si todavía no se sabe. */
  private mios: readonly string[] | null = null;
  private sinLista = false;
  private quedan = POR_LATIDO;
  private ocupado = false;
  private proximoRepaso = 0;

  constructor(
    private readonly n: Nucleo,
    private readonly roles: Roles,
  ) {}

  /** Por qué hay alguien sin el suyo, si es que Discord no deja dárselo. */
  get problema(): string | null {
    const { rolSoldado, rolBots } = this.n.cfg;
    const problemas = [rolSoldado, rolBots].flatMap((rol) => this.pegaDe(rol) ?? []);
    if (this.sinLista) problemas.push('Discord no me deja ver la lista de gente para repasar los roles');
    return problemas.join(' · ') || null;
  }

  private pegaDe(rol: RolElegible): string | null {
    if (!this.roles.vale(rol)) return `falta el rol ${rol.nombre} en el servidor`;
    if (!this.alcanza(rol)) return `el rol ${rol.nombre} está por encima del mío en la lista y no lo puedo dar`;
    const cuantos = [...this.negados.values()].filter((uno) => uno === rol).length;
    return cuantos ? `Discord no me deja dar el rol ${rol.nombre} a ${cuantos}` : null;
  }

  /** Solo se pueden dar los roles que estén por debajo del más alto del bot. Si no se sabe, o van a la par, se prueba. */
  private alcanza(rol: RolElegible): boolean {
    return !this.mios || this.roles.puesto(rol.id) <= Math.max(0, ...this.mios.map((id) => this.roles.puesto(id)));
  }

  /** Alguien acaba de entrar en el servidor. */
  alEntrar(miembro: Miembro): void {
    this.mirar(miembro);
    this.seguir();
  }

  olvidar(usuario: string): void {
    this.faltan.delete(usuario);
    this.negados.delete(usuario);
  }

  /** Puede haber alguien sin el suyo: con la próxima alarma se mira todo el servidor. */
  pronto(): void {
    this.proximoRepaso = 0;
  }

  /** Lo llama la alarma mientras Discord deja ver quién entra. */
  alLatir(): void {
    this.quedan = POR_LATIDO;
    this.seguir();
  }

  private seguir(): void {
    if (this.ocupado || (!this.faltan.size && Date.now() < this.proximoRepaso)) return;
    this.ocupado = true;
    this.n.despues('roles de entrada', this.trabajar().finally(() => (this.ocupado = false)));
  }

  private async trabajar(): Promise<void> {
    if (Date.now() >= this.proximoRepaso) await this.repasar();
    await this.poner();
  }

  private async repasar(): Promise<void> {
    this.proximoRepaso = Date.now() + this.n.cfg.ms.repaso;
    try {
      let desde = '0';
      let pagina: Miembro[];
      do {
        pagina = await this.n.api.miembros(desde);
        for (const uno of pagina) this.mirar(uno);
        desde = pagina.at(-1)?.user?.id ?? desde;
      } while (pagina.length === PAGINA_DE_MIEMBROS);
    } catch (error) {
      this.sinLista = true;
      this.proximoRepaso = Date.now() + REINTENTO;
      throw error;
    }
    this.sinLista = false;
    for (const usuario of this.negados.keys()) if (!this.faltan.has(usuario)) this.negados.delete(usuario);
  }

  /** Lo apunta si le falta el suyo. */
  private mirar({ user, roles, pending }: Miembro): void {
    if (!user) return;
    if (user.id === this.n.cfg.app) this.mios = roles;
    const rol = user.bot ? this.n.cfg.rolBots : this.n.cfg.rolSoldado;
    // Quien aún tiene que aceptar las normas de entrada no está dentro del todo: le toca en otro repaso.
    if (!pending && !roles.includes(rol.id)) this.faltan.set(user.id, rol);
  }

  /** De uno en uno y sin pasarse: los que no quepan, con la próxima alarma. */
  private async poner(): Promise<void> {
    await this.roles.preparar();
    for (const [usuario, rol] of this.faltan) {
      if (this.quedan === 0) return;
      this.faltan.delete(usuario);
      // No es cosa de esta persona: cuando arreglen el rol, el repaso la vuelve a encontrar.
      if (!this.roles.vale(rol) || !this.alcanza(rol)) continue;
      this.quedan--;
      try {
        await this.n.api.ponerRol(usuario, rol.id, 'Lo lleva todo el que entra');
        this.negados.delete(usuario);
      } catch (error) {
        if (!(error instanceof ErrorDiscord) || error.pasajero) {
          // Discord no contesta: a la cola, y se sigue con la próxima alarma.
          this.faltan.set(usuario, rol);
          throw error;
        }
        // Se ha ido entre medias.
        if (error.codigo === Codigo.MIEMBRO_DESCONOCIDO) continue;
        this.negados.set(usuario, rol);
        fallo('roles de entrada: Discord se niega con alguien', error, { rol: rol.nombre });
      }
    }
  }
}
