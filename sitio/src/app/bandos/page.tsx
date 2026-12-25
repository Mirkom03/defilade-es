import { meta, migas } from '@/lib/sitio';
import { Bandos } from '@/piezas/Bandos';
import { Datos, LlamadaDiscord, Marco, Titular } from '@/piezas/Pagina';

export const metadata = meta('/bandos', 'Bandos de Defilade: BLUFOR, REDFOR y REBELS comparados',
  'En qué se diferencian los tres bandos de Defilade, qué tiene cada uno a favor y en contra, y cómo se juega con BLUFOR, REDFOR y REBELS.');

export default function PaginaBandos() {
  return (
    <Marco className="pagina-bandos">
      <Datos de={[migas([['Bandos', '/bandos']])]} />
      <Titular h1="Qué bando elegir en Defilade">
        <p>BLUFOR llega más lejos con la artillery, REDFOR machaca una zona entera y REBELS saca el doble de infantería por el mismo dinero.</p>
      </Titular>
      <Bandos />
      <LlamadaDiscord />
    </Marco>
  );
}
