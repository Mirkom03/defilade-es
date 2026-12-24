/** Lo que comparten todas las piezas del bot. Lo monta `sargento.ts`. */

import type { Base } from './base';
import type { Config } from './config';
import type { Discord } from './discord';
import type { Presencia } from './presencia';

export interface Nucleo {
  readonly cfg: Config;
  readonly base: Base;
  readonly api: Discord;
  readonly presencia: Presencia;
  /** Trabajo que sigue después de contestar. Si falla, se registra y no rompe nada más. */
  despues(que: string, trabajo: Promise<unknown>): void;
  /** Ha cambiado algo de lo que sale en el panel. */
  panelCambia(): void;
  /** Se sabe seguro quién está en voz. Mientras no, no se borra ninguna sala: puede haber alguien dentro. */
  vozFiable(): boolean;
  /** Lleva un rato sin saberse: hay que preguntar a Discord persona a persona. */
  aCiegas(): boolean;
}

/** Algo que no se puede hacer, con el texto que tiene que leer quien lo ha pedido. */
export class Aviso extends Error {
  override readonly name = 'Aviso';
}
