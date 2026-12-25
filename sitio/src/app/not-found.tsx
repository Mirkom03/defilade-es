import Link from 'next/link';
import { Marco, Titular } from '@/piezas/Pagina';

export default function NoEsta() {
  return (
    <Marco>
      <Titular h1="Aquí no hay nada"><p>La página ha cambiado de sitio o el enlace está mal escrito.</p><Link className="enlace" href="/manual">Ir al manual</Link></Titular>
    </Marco>
  );
}
