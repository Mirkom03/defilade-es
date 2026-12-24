/** El resultado de una partida: lo dice uno, lo confirma otro del equipo contrario y suma puntos. */

import type { Alineado, Equipo, Propuesta, Sala } from './base';
import { ErrorDiscord } from './discord';
import { Aviso, type Nucleo } from './nucleo';
import { PUNTOS_DERROTA, PUNTOS_VICTORIA, rangoDe } from './rangos';
import type { Salas } from './salas';
import type { Persona, Vista } from './tipos';
import * as vistas from './vistas';

export class Resultados {
  constructor(
    private readonly n: Nucleo,
    private readonly salas: Salas,
  ) {}

  preguntar(quien: Persona, sala: Sala): Vista {
    this.equiposDe(quien, sala);
    return vistas.quienGana(sala);
  }

  proponer(quien: Persona, sala: Sala, gana: Equipo): Vista {
    const { base, api } = this.n;
    const equipos = this.equiposDe(quien, sala);
    const coop = vistas.tipoDeResultado(sala) === 'coop';
    const previa = sala.propuesta;

    // Si ya lo había dicho alguien del otro lado, los dos coinciden: queda confirmado.
    if (previa?.gana === gana && this.confirma(coop, previa, quien.id)) {
      this.cerrar(sala, coop, previa);
      return vistas.nota('Coincide con lo que ya habían dicho: resultado confirmado.');
    }

    const propuesta: Propuesta = { gana, por: quien.id, equipos, canal: null, mensaje: null };
    base.cambiarSala(sala.id, { propuesta, ronda: sala.ronda + 1 });
    if (previa?.canal && previa.mensaje) this.n.despues('quitar propuesta vieja', api.borrarMensaje(previa.canal, previa.mensaje));

    const actual = base.sala(sala.id) as Sala;
    this.n.despues('pedir confirmación', this.pedirConfirmacion(actual, coop, propuesta));
    this.n.despues('mensaje de la sala', this.salas.pintar(sala.id));
    return vistas.resultadoApuntado(actual);
  }

  confirmar(quien: Persona, sala: Sala | null, ronda: number, si: boolean): void {
    const propuesta = sala?.propuesta;
    if (!sala || !propuesta || sala.ronda !== ronda) throw new Aviso('Eso ya está resuelto.');
    const coop = vistas.tipoDeResultado(sala) === 'coop';
    if (!this.confirma(coop, propuesta, quien.id)) {
      throw new Aviso(coop ? 'Lo tiene que confirmar otro de la partida.' : 'Lo tiene que confirmar alguien del otro equipo.');
    }
    if (si) {
      this.cerrar(sala, coop, propuesta);
      return;
    }
    this.n.base.cambiarSala(sala.id, { propuesta: null });
    this.n.despues('sin acuerdo', this.anunciar(sala, propuesta, vistas.sinAcuerdo()));
    this.n.despues('mensaje de la sala', this.salas.pintar(sala.id));
  }

  /** Quién cuenta para el resultado. En co-op van todos en el mismo lado. */
  private equiposDe(quien: Persona, sala: Sala): Alineado[] {
    const tipo = vistas.tipoDeResultado(sala);
    if (!tipo) throw new Aviso('Primero hay que hacer equipos: pulsa **Separar equipos**.');
    if (sala.terminada) throw new Aviso('Esta partida ya tiene resultado. Para otra, pulsa **Revancha**.');
    const equipos = tipo === 'coop' ? sala.jugadores.map((uno): Alineado => ({ ...uno, equipo: 1 })) : sala.equipos;
    if (!equipos.some((uno) => uno.usuario === quien.id)) throw new Aviso('El resultado lo ponen los que juegan.');
    const solo = tipo === 'coop' ? equipos.length < 2 : !vistas.delEquipo(equipos, 1).length || !vistas.delEquipo(equipos, 2).length;
    if (solo) throw new Aviso('Falta gente: no hay nadie que pueda confirmar el resultado.');
    return equipos;
  }

  private confirma(coop: boolean, propuesta: Propuesta, usuario: string): boolean {
    return vistas.puedenConfirmar(coop, propuesta.por, propuesta.equipos).some((uno) => uno.usuario === usuario);
  }

  /** Mención a quien tiene que confirmar, en la sala donde esté su equipo. */
  private async pedirConfirmacion(sala: Sala, coop: boolean, propuesta: Propuesta): Promise<void> {
    const { base, api } = this.n;
    const rival = vistas.puedenConfirmar(coop, propuesta.por, propuesta.equipos)[0]?.equipo;
    const canal = (!coop && sala.separada && rival && sala.canales[rival]) || sala.canales[0];
    if (!canal) return;
    const mensaje = await api.publicar(canal, vistas.pideConfirmar(sala));
    const ahora = base.sala(sala.id);
    if (ahora?.propuesta && ahora.ronda === sala.ronda) {
      base.cambiarSala(sala.id, { propuesta: { ...ahora.propuesta, canal, mensaje } });
    } else {
      // Lo han resuelto desde el mensaje de la sala mientras este salía.
      await api.borrarMensaje(canal, mensaje);
    }
  }

  private cerrar(sala: Sala, coop: boolean, { gana, equipos }: Propuesta): void {
    const { base } = this.n;
    const ahora = Date.now();
    const ascensos: vistas.Ascenso[] = [];
    base.transaccion(() => {
      for (const uno of equipos) {
        const antes = base.soldado(uno.usuario);
        const ganador = uno.equipo === gana;
        const puntos = ganador ? PUNTOS_VICTORIA : PUNTOS_DERROTA;
        base.sumarPartida(uno, puntos, ganador, ahora);
        if (!antes?.bando) continue;
        const rango = rangoDe(antes.bando, antes.puntos + puntos).nombre;
        if (rango !== rangoDe(antes.bando, antes.puntos).nombre) ascensos.push({ usuario: uno.usuario, rango });
      }
      base.cambiarSala(sala.id, { terminada: true, abierta: false, propuesta: null, resultado: { gana, equipos } });
    });
    const propuesta = sala.propuesta as Propuesta;
    this.n.despues('resultado', this.anunciar(sala, propuesta, vistas.resultadoConfirmado(coop, gana, equipos, ascensos)));
    this.n.despues('mensaje de la sala', this.salas.pintar(sala.id));
    this.n.panelCambia();
  }

  /** Convierte la pregunta en su respuesta. Si la pregunta ya no está, lo dice en la sala común. */
  private async anunciar(sala: Sala, { canal, mensaje }: Propuesta, vista: Vista): Promise<void> {
    if (canal && mensaje) {
      try {
        await this.n.api.editar(canal, mensaje, vista);
        return;
      } catch (error) {
        if (!(error instanceof ErrorDiscord) || error.estado !== 404) throw error;
      }
    }
    await this.salas.decir(sala.id, vista);
  }
}
