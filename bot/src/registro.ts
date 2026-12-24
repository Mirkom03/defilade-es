/** Registros en JSON, para poder filtrarlos en el panel de Cloudflare. Nunca llevan claves ni textos de la gente. */

export function registrar(que: string, datos: Record<string, unknown> = {}): void {
  console.log(JSON.stringify({ que, ...datos }));
}

export function fallo(que: string, error: unknown, datos: Record<string, unknown> = {}): void {
  const mensaje = error instanceof Error ? error.message : String(error);
  console.error(JSON.stringify({ que, error: mensaje, ...datos }));
}
