'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';

const consulta = '(prefers-reduced-motion: reduce)';
const escucha = (avisa: () => void) => {
  const m = matchMedia(consulta);
  m.addEventListener('change', avisa);
  return () => m.removeEventListener('change', avisa);
};

/** El botón de parar vale para todos los clips, así que lo elegido vive fuera de cada uno. */
let eleccion: boolean | null = null;
const oyentes = new Set<() => void>();
const oye = (f: () => void) => { oyentes.add(f); return () => { oyentes.delete(f); }; };
const elige = (corren: boolean) => { eleccion = corren; oyentes.forEach((f) => f()); };

function useCorren() {
  const quieto = useSyncExternalStore(escucha, () => matchMedia(consulta).matches, () => true);
  const dicho = useSyncExternalStore(oye, () => eleccion, () => null);
  return dicho ?? !quieto;
}

type Props = { id: string; ancho: number; alto: number; alt: string };

/** Clip del juego fundido con la página. Debajo va su fotograma; el vídeo solo se descarga y corre mientras está a la vista. */
export function Clip({ id, ancho, alto, alt }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const corren = useCorren();
  const [visto, setVisto] = useState(false);

  useEffect(() => {
    const v = video.current;
    if (!v || !corren) return;
    const ojo = new IntersectionObserver(([e]) => (e.isIntersecting ? v.play().catch(() => {}) : v.pause()), { threshold: 0.3 });
    ojo.observe(v);
    return () => { ojo.disconnect(); v.pause(); };
  }, [corren]);

  return (
    <div className="clip fundida" data-clip={id} data-visto={visto || undefined}>
      <Image src={`/clips/${id}.jpg`} alt={alt} width={ancho} height={alto} sizes="(max-width: 860px) 100vw, 600px" quality={85} />
      <video ref={video} src={`/clips/${id}.mp4`} width={ancho} height={alto} onPlaying={() => setVisto(true)} muted loop playsInline preload="none" aria-hidden tabIndex={-1} />
    </div>
  );
}

export function PararClips() {
  const corren = useCorren();
  return (
    <button className="clips-parar" type="button" onClick={() => elige(!corren)}>
      {corren ? 'Parar los vídeos' : 'Mover los vídeos'}
    </button>
  );
}
