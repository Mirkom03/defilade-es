import { Texto } from '@/componentes/Texto';

/** Número y unidad no se separan al partir la línea: «3,6 m», «50 %», «20 s». */
export const juntos = (t: string) => t.replace(/(\d) (?=(?:m|s|men|hombres)\b|%|× )/g, '$1\u00a0');

/** <Texto>, con los números pegados a su unidad. */
export function Juntos({ children }: { children: string }) {
  return <Texto>{juntos(children)}</Texto>;
}
