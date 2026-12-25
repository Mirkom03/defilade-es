import { QUE_ES, SITIO } from '@/contenido';
import { destacados, parches } from '@/lib/parches';
import { BASE, JUEGO, meta, ORGANIZACION } from '@/lib/sitio';
import { Bandos } from '@/piezas/Bandos';
import { Discord } from '@/piezas/Discord';
import { Manual } from '@/piezas/Manual';
import { Datos, Marco } from '@/piezas/Pagina';
import { Parche } from '@/piezas/Parche';
import { Paro } from '@/piezas/Paro';
import { Portada } from '@/piezas/Portada';
import { QueEs } from '@/piezas/QueEs';

export const metadata = meta('/', 'Defilade en español: guía, parches traducidos y Discord',
  'Guía de Defilade en español con números, los parches traducidos y un Discord para jugar con gente de España y Latinoamérica.');

export default function Inicio() {
  const [ultimo, ...antes] = parches().filter((p) => p.version || /actualización|update/i.test(p.nombre));
  return (
    <Marco>
      <Datos de={[
        { '@type': 'WebSite', '@id': `${BASE}/#web`, name: SITIO.nombre, url: BASE, inLanguage: 'es', publisher: { '@id': ORGANIZACION['@id'] }, about: { '@id': JUEGO['@id'] } },
        ORGANIZACION, JUEGO,
        { '@type': 'FAQPage', mainEntity: QUE_ES.map(({ p, r }) => ({ '@type': 'Question', name: p, acceptedAnswer: { '@type': 'Answer', text: r.replaceAll('`', '') } })) },
      ]} />
      <Portada />
      <Paro />
      <Manual />
      <Bandos />
      <Parche ultimo={ultimo} cambios={destacados(ultimo)} antes={antes.slice(0, 5)} />
      <Discord />
      <QueEs />
    </Marco>
  );
}
