/**
 * Quién está en cada canal de voz. Se guarda en la base porque al reanudar la sesión del gateway
 * Discord no lo repite: sin esto, tras un reinicio todas las salas parecerían vacías.
 */

import type { Base, EnVoz } from './base';

export class Presencia {
  private readonly gente: Map<string, EnVoz>;
  private readonly noticias = new Map<string, number>();

  constructor(private readonly base: Base) {
    this.gente = new Map(base.voz().map((uno) => [uno.usuario, uno]));
  }

  canalDe(usuario: string): string | null {
    return this.gente.get(usuario)?.canal ?? null;
  }

  /**
   * Cambia cada vez que se sabe algo de alguien. Si al volver de una llamada a Discord es otra, lo que
   * contesta esa llamada ya es viejo. Mirar solo el canal no basta: puede haberse ido y haber vuelto.
   */
  version(usuario: string): number {
    return this.noticias.get(usuario) ?? 0;
  }

  en(canales: readonly string[]): EnVoz[] {
    return [...this.gente.values()].filter((uno) => canales.includes(uno.canal));
  }

  /** Apunta dónde está alguien y devuelve dónde estaba. Si no se ha movido, no escribe. */
  poner(usuario: string, nombre: string, canal: string | null): string | null {
    const antes = this.canalDe(usuario);
    this.noticias.set(usuario, this.version(usuario) + 1);
    if (canal === null) {
      if (antes !== null) {
        this.gente.delete(usuario);
        this.base.quitarVoz(usuario);
      }
    } else if (antes !== canal) {
      const uno = { usuario, nombre, canal };
      this.gente.set(usuario, uno);
      this.base.guardarVoz(uno);
    }
    return antes;
  }

  /** La foto completa que manda Discord al empezar una sesión nueva. */
  reemplazar(actual: readonly EnVoz[]): void {
    const siguen = new Set(actual.map((uno) => uno.usuario));
    for (const usuario of [...this.gente.keys()]) if (!siguen.has(usuario)) this.poner(usuario, '', null);
    for (const uno of actual) this.poner(uno.usuario, uno.nombre, uno.canal);
  }
}
