/** El saludo a cada uno que entra en el servidor. Apagado: uno por persona llenaba #general. Se enciende con `/ajustes`. */

import type { Nucleo } from './nucleo';
import type { Miembro } from './tipos';
import * as vistas from './vistas';

/** Discord puede reenviar altas viejas al reanudar: solo cuentan las de hace nada. */
const RECIENTE = 10 * 60_000;
const NO_REPETIR = 24 * 60 * 60_000;
/** Si entra gente en avalancha, el canal no se llena de saludos. */
const MAXIMO_POR_MINUTO = 10;

export class Bienvenida {
  private ultimas: number[] = [];

  constructor(private readonly n: Nucleo) {}

  get encendida(): boolean {
    return this.n.base.ajuste('bienvenida') === 'si';
  }

  encender(si: boolean): void {
    this.n.base.guardarAjuste('bienvenida', si ? 'si' : null);
  }

  async atender(miembro: Miembro): Promise<void> {
    const usuario = miembro.user;
    const ahora = Date.now();
    if (!usuario || usuario.bot || !this.encendida) return;
    if (miembro.joined_at && ahora - Date.parse(miembro.joined_at) > RECIENTE) return;
    if (!this.n.base.estrenarBienvenida(usuario.id, ahora, ahora - NO_REPETIR)) return;

    this.ultimas = this.ultimas.filter((momento) => ahora - momento < 60_000);
    if (this.ultimas.length >= MAXIMO_POR_MINUTO) return;
    this.ultimas.push(ahora);
    await this.n.api.publicar(this.n.cfg.canalSaludo, vistas.bienvenida(usuario.id));
  }
}
