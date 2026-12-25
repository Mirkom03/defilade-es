/** Láminas del manual hechas con datos: las formas y los anchos de trench, a escala en metros, y los alcances. */

type P = [number, number];
const camino = (p: P[]) => `M${p.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}`;
const serpiente: P[] = Array.from({ length: 131 }, (_, i) => { const x = -2 + i * 0.2; return [x, 8 + 1.9 * Math.sin((2 * Math.PI * (x - 1.2)) / 11.2)]; });

/** Las mismas medidas con las que se dibujaron las láminas del Discord. El enemigo está arriba. */
export const FORMAS: Record<string, string> = {
  'ZIG-ZAG': camino([[-6, 9.5], [2.4, 9.5], [5.4, 6.5], [11.6, 6.5], [14.6, 9.5], [20.8, 9.5], [23.8, 6.5], [28, 6.5]]),
  SQUARE: camino([[-6, 9.4], [0.9, 9.4], [0.9, 6.4], [4.9, 6.4], [4.9, 9.4], [8.9, 9.4], [8.9, 6.4], [12.9, 6.4], [12.9, 9.4], [16.9, 9.4], [16.9, 6.4], [20.9, 6.4], [20.9, 9.4], [28, 9.4]]),
  SAWTOOTH: camino(Array.from({ length: 10 }, (_, i): P => [-6.95 + 3.65 * i, i % 2 ? 9.7 : 6.3])),
  BAYS: `${camino([[-4, 9], [28, 9]])}${[3.4, 10.95, 18.5].map((x) => camino([[x, 9], [x, 6.6]])).join('')}`,
  SNAKE: camino(serpiente),
  STRAIGHT: camino([[-4, 8.1], [28, 8.1]]),
  'AS DRAWN': 'M-2 9.2C1 9.6 2.6 9 3.8 7.2S6 4.9 7.2 4.9 9.9 6 10.1 8.6 11.4 10.8 13 10.5 15.8 8.8 16.6 7.2 19 6.4 24 6.6',
  RING: 'M11 4.1a3.9 3.9 0 1 1 0 7.8a3.9 3.9 0 1 1 0-7.8',
};

export function Forma({ de }: { de: string }) {
  return (
    <svg className="forma" viewBox="0 2.6 22 10.6" role="img" aria-label={`Dibujo de la trench ${de}, con el enemigo arriba`}>
      <path className="forma-tierra" d={FORMAS[de]} />
      <path className="forma-hueco" d={FORMAS[de]} />
    </svg>
  );
}

/** Ancho en metros. Los que se ponen de un clic, con su planta. */
export const TIPOS: Record<string, number | 'pozo' | 'refugio'> = { FIRE: 1.65, COMMS: 1.35, SAP: 1.25, PIT: 'pozo', DUGOUT: 'refugio' };

export function Tipo({ de }: { de: string }) {
  const t = TIPOS[de];
  return (
    <svg className="forma" viewBox="0 0 10 5" role="img" aria-label={`${de} a escala, con un hombre dentro`}>
      {typeof t === 'number' && <><path className="forma-tierra" style={{ strokeWidth: t + 0.9 }} d="M-2 2.5H12" /><path className="forma-hueco" style={{ strokeWidth: t }} d="M-2 2.5H12" /></>}
      {t === 'pozo' && <circle className="forma-planta" cx="5" cy="2.5" r="1.45" />}
      {t === 'refugio' && <rect className="forma-planta" x="3" y="1" width="4" height="3" />}
      <ellipse className="forma-hombre" cx="5" cy="2.5" rx="0.3" ry="0.22" />
    </svg>
  );
}

// nombre, desde, hasta, [hasta con ventaja, cuándo]
const ALCANCES: [string, number, number, [number, string]?][] = [
  ['Cohete (`ROCKET`)', 11, 58, [90, 'a un vehículo parado']], ['Ametralladora del BTR-80', 0, 98], ['Cañón de tanque contra hombres', 0, 115],
  ['MANPADS TEAM', 26, 160, [208, 'desde una azotea']], ['TOS-1A', 50, 188], ['Misil de M2A3 y BMP', 18, 194],
  ['ATGM TEAM', 32, 200, [400, 'desde la azotea de un bloque de pisos']], ['FLAKPANZER', 9, 230], ['MORTAR SECTION', 42, 250], ['KUB', 44, 260],
  ['Tanque contra vehículos', 0, 264], ['GRAD', 45, 272], ['KATYUSHA', 38, 272], ['M119', 72, 520],
];
const MAXIMO = 520;

export function Alcances() {
  return (
    <figure className="alcances">
      <figcaption>Alcance de cada arma en Skirmish RTS, en metros. El hueco de la izquierda es donde no puede disparar.</figcaption>
      <table>
        <thead className="solo-voz"><tr><th scope="col">Arma</th><th scope="col">Alcance</th></tr></thead>
        <tbody>
          {ALCANCES.map(([nombre, desde, hasta, extra]) => (
            <tr key={nombre}>
              <th scope="row">{nombre.replaceAll('`', '')}</th>
              <td>
                <span className="barra" aria-hidden="true">
                  {extra && <i className="barra-extra" style={{ left: `${(desde / MAXIMO) * 100}%`, width: `${((extra[0] - desde) / MAXIMO) * 100}%` }} />}
                  <i style={{ left: `${(desde / MAXIMO) * 100}%`, width: `${((hasta - desde) / MAXIMO) * 100}%` }} />
                </span>
                <span className="barra-dato"><b>{desde ? `${desde}–${hasta}` : hasta}</b>{extra && <> ({extra[0]} {extra[1]})</>}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
