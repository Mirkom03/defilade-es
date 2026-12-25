'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { Unidad } from '@/lib/guias';

const llano = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Todas las unidades con su precio. Sin JavaScript se ve entera; con él, además se filtra. */
export function Precios({ unidades }: { unidades: Unidad[] }) {
  const [texto, setTexto] = useState('');
  const vistas = unidades.filter((u) => llano(`${u.nombre} ${u.precio} ${u.de}`).includes(llano(texto.trim())));
  return (
    <section className="precios" aria-labelledby="precios-titulo">
      <h2 id="precios-titulo">Cuánto cuesta cada cosa</h2>
      <p>En supply. Con dos cifras sueltas, la primera es lo que paga BLUFOR o REDFOR y la segunda, REBELS.</p>
      <label htmlFor="precios-busca">Busca una unidad o un bando</label>
      <input id="precios-busca" type="search" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="AT TEAM, REBELS…" autoComplete="off" />
      <p className="solo-voz" role="status">{texto && `${vistas.length} resultados`}</p>
      <table>
        <thead><tr><th scope="col">Nombre en el juego</th><th scope="col">Precio</th><th scope="col">Dónde se explica</th></tr></thead>
        <tbody>
          {vistas.map((u) => (
            <tr key={u.url}><th scope="row"><Link href={u.url}>{u.nombre}</Link></th><td>{u.precio}</td><td>{u.de}</td></tr>
          ))}
        </tbody>
      </table>
      {!vistas.length && <p>No hay nada con ese nombre. Los nombres van en inglés, como en el juego.</p>}
    </section>
  );
}
