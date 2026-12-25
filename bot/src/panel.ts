/** Los dos mensajes fijos: el panel de #buscar-partida y el de #bienvenida. */

import { ErrorDiscord } from './discord';
import type { Fijos } from './fijos';
import type { Nucleo } from './nucleo';
import type { Salas } from './salas';
import type { Vista } from './tipos';
import * as vistas from './vistas';

export class Paneles {
  private temporizador = false;
  private mirado = 0;
  /** Por qué el panel no está al día, si no lo está. */
  problema: string | null = null;

  constructor(
    private readonly n: Nucleo,
    private readonly fijos: Fijos,
    private readonly salas: Salas,
    /** Con el panel cambian también los mensajes privados de los que esperan. */
    private readonly alCambiar: () => void,
  ) {}

  /** Junta los cambios de un par de segundos en una sola edición. */
  cambia(): void {
    if (this.temporizador) return;
    this.temporizador = true;
    setTimeout(() => {
      this.temporizador = false;
      this.n.despues('panel', this.poner());
      this.alCambiar();
    }, this.n.cfg.ms.panel);
  }

  /**
   * Al arrancar y cada cinco minutos: lo edita aunque no haya cambiado, por si lo han borrado a mano. Con más de
   * una hora, cada edición cuenta para el tope de Discord, así que se mira de tarde en tarde.
   */
  repasar(): Promise<void> {
    const ahora = Date.now();
    const cada = this.fijos.esViejo('panel') ? this.n.cfg.ms.mensajeViejo / 2 : 0;
    if (ahora - this.mirado < cada) return this.poner();
    this.mirado = ahora;
    return this.poner(true);
  }

  /** Lo que se quedó sin cambiar porque Discord fallaba o mandaba esperar. */
  insistir(ahora: number): void {
    if (this.fijos.atrasado('panel', ahora)) this.n.despues('panel', this.poner());
  }

  /** `/panel`: lo quita de donde esté y lo pone otra vez al final del canal. */
  mudar(): Promise<void> {
    return this.anotar(this.fijos.mudar('panel', this.n.cfg.canalPartidas, () => this.vista()));
  }

  /** El de #bienvenida: si ya está se edita, nunca se duplica. */
  bienvenida(): Promise<void> {
    return this.fijos.poner('puerta', this.n.cfg.canalBienvenida, () => vistas.puerta(this.n.cfg), { comprobar: true });
  }

  private poner(comprobar = false): Promise<void> {
    return this.anotar(this.fijos.poner('panel', this.n.cfg.canalPartidas, () => this.vista(), { caduca: true, comprobar }));
  }

  /** Que `/salud` diga si el panel que ve la gente se ha quedado viejo. */
  private async anotar(trabajo: Promise<void>): Promise<void> {
    try {
      await trabajo;
      this.problema = null;
    } catch (error) {
      const codigo = error instanceof ErrorDiscord ? ` (${error.estado || 'sin respuesta'})` : '';
      this.problema = `Discord no deja poner al día el panel${codigo}`;
      throw error;
    }
  }

  private vista(): Vista {
    return vistas.panel(this.n.cfg, this.n.base.cola(), this.salas.enMarcha(), (usuario) => this.n.presencia.canalDe(usuario));
  }
}
