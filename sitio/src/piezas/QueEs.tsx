import { QUE_ES, SITIO } from '@/contenido';
import { LogoSteam } from '@/componentes/Logos';
import { Juntos } from './Juntos';
import { Clip, PararClips } from './Clip';

const [juego, ...otras] = QUE_ES;

export function QueEs() {
  return (
    <section className="quees" aria-labelledby="quees-titulo">
      <div className="quees-clips">
        <Clip id="collapse" ancho={600} alto={338} alt="Una casa nevada que se viene abajo entre el polvo" />
        <Clip id="ammo" ancho={560} alto={314} alt="Unos soldados descargando un vehículo en la nieve" />
        <Clip id="ric" ancho={640} alto={360} alt="Una explosión al lado de un tanque y de los soldados que lo siguen" />
        <Clip id="medic" ancho={560} alto={314} alt="Dos soldados dentro de una trench y otro que llega corriendo con una camilla" />
        <PararClips />
      </div>
      <div className="quees-texto">
        <h2 id="quees-titulo">{juego.p}</h2>
        <p className="quees-juego"><Juntos>{juego.r}</Juntos></p>
        <a className="boton boton-linea" href={SITIO.steam}>
          <LogoSteam />
          Defilade en Steam
        </a>
        {otras.map(({ p, r }) => (
          <div className="quees-otra" key={p}>
            <h3>{p}</h3>
            <p><Juntos>{r}</Juntos></p>
          </div>
        ))}
      </div>
    </section>
  );
}
