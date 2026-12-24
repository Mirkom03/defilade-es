/**
 * Los mensajes que el bot mantiene al día en su sitio: el panel, el de #bienvenida y el de cada sala.
 *
 * Discord pone un tope a las ediciones de los mensajes de más de una hora, y no dice cuál. Por eso, cuando uno
 * ronda esa edad, el siguiente cambio sale en un mensaje nuevo, sin sonar, y el viejo se borra. Todo queda
 * apuntado antes de pedirlo: si el bot se reinicia a medias, ni se pierde el nuevo ni se queda el viejo.
 */

import { mencionados } from './componentes';
import { Codigo, ErrorDiscord, momentoDe, nuevoNonce } from './discord';
import type { Nucleo } from './nucleo';
import { fallo } from './registro';
import type { Vista } from './tipos';
import { Turnos } from './turnos';

/** Lo que se tarda en volver a probar un borrado que Discord no permite. */
const OTRO_RATO = 10 * 60_000;

interface Opciones {
  /** La primera vez que sale, menciona a quien diga la vista. Las demás, nunca. */
  avisa?: boolean;
  /** Cambiarlo por otro cuando se hace viejo. Si no, solo cuando Discord ya no deja editarlo. */
  caduca?: boolean;
  /** Editarlo aunque no cambie nada: es como se nota que alguien lo ha borrado. */
  comprobar?: boolean;
}

export class Fijos {
  private readonly turnos = new Turnos();
  /** Los que no están al día porque Discord ha fallado de paso, y desde cuándo se puede volver a probar. */
  private readonly atrasados = new Map<string, number>();

  constructor(private readonly n: Nucleo) {}

  /** Deja el mensaje como diga `pintar`, que se llama al llegarle el turno para que salga lo último. */
  poner(clave: string, canal: string, pintar: () => Vista, opciones: Opciones = {}): Promise<void> {
    return this.enTurno(clave, async () => {
      const { api, base } = this.n;
      const vista = pintar();
      const contenido = JSON.stringify(vista.componentes);
      const actual = base.fijo(clave);
      // Con un nonce apuntado se quedó una publicación a medias: hay que terminarla.
      if (!actual?.mensaje || actual.nonce || actual.canal !== canal) {
        return this.publicar(clave, canal, vista, !(opciones.avisa && !actual?.mensaje));
      }

      const cambia = actual.contenido !== contenido;
      if (!cambia && !opciones.comprobar) return;
      if (cambia && opciones.caduca && this.esViejo(clave)) return this.publicar(clave, canal, vista, true);
      try {
        await api.editar(canal, actual.mensaje, vista);
      } catch (error) {
        const codigo = error instanceof ErrorDiscord ? error.codigo : 0;
        // No deja editarlo, así que sigue ahí. Si ya enseña lo que toca, está bien como está.
        if (codigo === Codigo.DEMASIADAS_EDICIONES && !cambia) return;
        if (codigo !== Codigo.DEMASIADAS_EDICIONES && codigo !== Codigo.MENSAJE_DESCONOCIDO) throw error;
        return this.publicar(clave, canal, vista, true);
      }
      if (cambia) base.guardarFijo(clave, { ...actual, contenido });
    });
  }

  /** Lo quita de donde esté y lo pone otra vez al final del canal. */
  mudar(clave: string, canal: string, pintar: () => Vista): Promise<void> {
    return this.enTurno(clave, () => this.publicar(clave, canal, pintar(), true));
  }

  esViejo(clave: string): boolean {
    const mensaje = this.n.base.fijo(clave)?.mensaje;
    return mensaje != null && Date.now() - momentoDe(mensaje) >= this.n.cfg.ms.mensajeViejo;
  }

  /** Se quedó sin poner al día y ya se puede volver a intentar. */
  atrasado(clave: string, ahora: number): boolean {
    return (this.atrasados.get(clave) ?? Infinity) <= ahora;
  }

  /** Borra los mensajes que ya sobran. Los que Discord no deje siguen apuntados para la próxima. */
  async barrer(): Promise<void> {
    const { api, base } = this.n;
    const ahora = Date.now();
    await Promise.all(
      base.sobras(ahora).map(async ({ mensaje, canal }) => {
        try {
          await api.borrarMensaje(canal, mensaje);
          base.quitarSobra(mensaje);
        } catch (error) {
          fallo('mensajes: no se puede borrar', error);
          const pasajero = error instanceof ErrorDiscord && error.pasajero;
          base.apuntarSobra(mensaje, canal, ahora + (pasajero ? error.espera : OTRO_RATO));
        }
      }),
    );
  }

  private enTurno(clave: string, tarea: () => Promise<void>): Promise<void> {
    return this.turnos.en(clave, async () => {
      this.atrasados.delete(clave);
      try {
        await tarea();
      } catch (error) {
        if (error instanceof ErrorDiscord && error.pasajero) this.atrasados.set(clave, Date.now() + error.espera);
        throw error;
      }
    });
  }

  /** Publica uno nuevo y, solo cuando ya está, retira el que hubiera. */
  private async publicar(clave: string, canal: string, vista: Vista, callado: boolean): Promise<void> {
    const { api, base } = this.n;
    const viejo = base.fijo(clave);
    const nonce = viejo?.nonce ?? nuevoNonce();
    base.guardarFijo(clave, { canal: viejo?.canal ?? canal, mensaje: viejo?.mensaje ?? null, contenido: viejo?.contenido ?? null, nonce });
    const mensaje = await api.publicar(canal, vista, { nonce, callado });

    // Sin mencionar a nadie, Discord no manda los nombres que tiene que pintar: van en la primera edición. Y con el
    // nonce de otro intento puede haber devuelto el mensaje de entonces, que no decía lo mismo.
    const repasar = viejo?.nonce != null || (callado && mencionados(vista).length > 0);
    const contenido = JSON.stringify(vista.componentes);
    base.transaccion(() => {
      base.guardarFijo(clave, { canal, mensaje, contenido: repasar ? null : contenido, nonce: null });
      if (viejo?.mensaje && viejo.mensaje !== mensaje) base.apuntarSobra(viejo.mensaje, viejo.canal, 0);
    });
    if (viejo?.mensaje) await this.barrer();
    if (!repasar) return;
    await api.editar(canal, mensaje, vista);
    base.guardarFijo(clave, { canal, mensaje, contenido, nonce: null });
  }
}
