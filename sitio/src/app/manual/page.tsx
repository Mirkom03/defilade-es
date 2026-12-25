import Link from 'next/link';
import { MANUAL } from '@/contenido';
import { GUIAS, unidades } from '@/lib/guias';
import { BASE, meta, migas } from '@/lib/sitio';
import { Juntos } from '@/piezas/Juntos';
import { Datos, Fuentes, LlamadaDiscord, Marco, Titular } from '@/piezas/Pagina';
import { Precios } from '@/piezas/Precios';

const TITULO = 'Guía de Defilade en español: el manual con números';
const QUE = 'Guía de Defilade en español: squads, trenches, tanques, defences, drones y supply. Con precios, alcances y cuándo no comprar cada cosa.';
export const metadata = meta('/manual', TITULO, QUE);

export default function PaginaManual() {
  return (
    <Marco>
      <Datos de={[
        { '@type': 'ItemList', name: TITULO, itemListElement: GUIAS.map((g, i) => ({ '@type': 'ListItem', position: i + 1, name: g.titulo, url: `${BASE}/manual/${g.slug}` })) },
        migas([['Manual', '/manual']]),
      ]} />
      <Titular h1="El manual de Defilade" foto={{ src: '/juego/07-snow-trench.jpg', alt: 'Una trench en zigzag cavada en la nieve, vista desde arriba' }}>
        <p>Ocho guías en español con los nombres del juego en inglés, tal como salen en pantalla.</p>
      </Titular>
      <ul className="indice indice-manual">
        {MANUAL.map(({ titulo, url, cifra, que, texto }) => (
          <li key={url}>
            <h2><Link href={url}>{titulo}</Link></h2>
            <p className="indice-cifra"><span className="cifra">{cifra}</span> <span className="indice-que"><Juntos>{que}</Juntos></span></p>
            <p className="indice-texto"><Juntos>{texto}</Juntos></p>
          </li>
        ))}
      </ul>
      <Precios unidades={unidades()} />
      <div className="suelto"><Fuentes /></div>
      <LlamadaDiscord />
    </Marco>
  );
}
