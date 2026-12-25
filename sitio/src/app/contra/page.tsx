import Link from 'next/link';
import { AMENAZAS, BANDOS, MANUAL, miles } from '@/contenido';
import { meta, migas } from '@/lib/sitio';
import { Juntos } from '@/piezas/Juntos';
import { Datos, Fuentes, LlamadaDiscord, Marco, Titular } from '@/piezas/Pagina';

export const metadata = meta('/contra', 'Con qué se para cada cosa en Defilade: tanque, helicóptero, dron…',
  'Con qué parar un tanque, un blindado, un helicóptero, un dron FPV, la artillery o una trench llena en Defilade, con cada bando y su precio.');

const COMO: Record<string, string> = {
  tanque: 'Cómo parar un tanque', blindado: 'Cómo parar un blindado', helicoptero: 'Cómo derribar un helicóptero', dron: 'Cómo parar un dron FPV',
  artillery: 'Cómo aguantar la artillery', trench: 'Cómo asaltar una trench llena',
};

export default function PaginaContra() {
  return (
    <Marco>
      <Datos de={[migas([['Con qué lo paro', '/contra']])]} />
      <Titular h1="Con qué se para cada cosa"><p>Busca lo que se te viene encima y mira la columna de tu bando. Arriba, lo que mejor funciona.</p></Titular>
      <nav className="contra-ir" aria-label="Ir a">
        {AMENAZAS.map((a) => <a key={a.id} href={`#${a.id}`}>{a.nombre}</a>)}
      </nav>
      {AMENAZAS.map((a) => (
        <section key={a.id} id={a.id} className="contra">
          <h2>{COMO[a.id]}</h2>
          <p className="contra-que"><Juntos>{a.titular}</Juntos></p>
          <div className="contra-bandos">
            {BANDOS.map((b) => (
              <div key={b}>
                <h3><i className="chapa" data-de={b} />{b}</h3>
                <ol>
                  {a.respuestas[b].map((r) => (
                    <li key={r.con}>
                      <h4>{r.con}</h4>
                      <p className="contra-datos">
                        {r.golpes ? <><b>{r.golpes.frente} / {r.golpes.lado} / {r.golpes.detras}</b> impactos: frente, lado, detrás</> : <><b>{r.cifra?.valor}</b> <Juntos>{r.cifra?.que ?? ''}</Juntos></>}
                        <br />{r.precio === null ? 'No cuesta supply' : `${miles(r.precio)} de supply`}{r.alcance && <>, {r.alcance}</>}
                      </p>
                      <p><Juntos>{r.nota}</Juntos></p>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
          <p><Link className="enlace" href={a.mas}>Entero en el manual: {MANUAL.find((m) => m.url === a.mas)?.titulo}</Link></p>
        </section>
      ))}
      <div className="suelto"><Fuentes /></div>
      <LlamadaDiscord />
    </Marco>
  );
}
