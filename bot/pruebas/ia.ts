/** Hace de Workers AI en las pruebas: pasa el pedido al simulador y devuelve lo que diga, con la forma de verdad. */

import { WorkerEntrypoint } from 'cloudflare:workers';

export default class Ia extends WorkerEntrypoint<{ SIMULADOR: string }> {
  override fetch(): Response {
    return new Response('ia de mentira');
  }

  async run(modelo: string, entrada: unknown, opciones: unknown): Promise<unknown> {
    const respuesta = await fetch(`${this.env.SIMULADOR}/ia`, {
      method: 'POST',
      body: JSON.stringify({ modelo, entrada, opciones }),
    });
    if (!respuesta.ok) throw new Error('4006: you have used up your daily free allocation of 10,000 neurons');
    const { salida } = await respuesta.json<{ salida: string }>();
    return { choices: [{ message: { role: 'assistant', content: salida } }], usage: { prompt_tokens: 1, completion_tokens: 1 } };
  }
}
