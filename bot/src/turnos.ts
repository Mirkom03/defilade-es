/** Una cosa detrás de otra para cada clave. Es lo que evita que dos toques a la vez dupliquen nada. */
export class Turnos {
  private readonly ultimo = new Map<string, Promise<void>>();

  ocupado(clave: string): boolean {
    return this.ultimo.has(clave);
  }

  async en<T>(clave: string, tarea: () => Promise<T>): Promise<T> {
    const anterior = this.ultimo.get(clave) ?? Promise.resolve();
    const mia = anterior.then(tarea);
    const fin = mia.then(
      () => undefined,
      () => undefined,
    );
    this.ultimo.set(clave, fin);
    try {
      return await mia;
    } finally {
      if (this.ultimo.get(clave) === fin) this.ultimo.delete(clave);
    }
  }
}
