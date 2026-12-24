/** Firma Ed25519 de las interacciones. Discord prueba con firmas malas: hay que contestar 401. */

const claves = new Map<string, Promise<CryptoKey>>();

function deHex(hex: string): Uint8Array<ArrayBuffer> | null {
  if (hex.length % 2 !== 0 || !/^[0-9a-f]*$/i.test(hex)) return null;
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

export async function firmaValida(
  clavePublica: string,
  firma: string | null,
  momento: string | null,
  cuerpo: Uint8Array,
): Promise<boolean> {
  if (!firma || !momento) return false;
  const bytesFirma = deHex(firma);
  const bytesClave = deHex(clavePublica);
  if (bytesFirma?.length !== 64 || bytesClave?.length !== 32) return false;

  let clave = claves.get(clavePublica);
  if (!clave) {
    clave = crypto.subtle.importKey('raw', bytesClave, { name: 'Ed25519' }, false, ['verify']);
    claves.set(clavePublica, clave);
  }

  const cabecera = new TextEncoder().encode(momento);
  const mensaje = new Uint8Array(cabecera.length + cuerpo.length);
  mensaje.set(cabecera);
  mensaje.set(cuerpo, cabecera.length);
  return crypto.subtle.verify({ name: 'Ed25519' }, await clave, bytesFirma, mensaje);
}
