import { Fragment } from 'react';

/** Pinta los nombres del juego: «usa el `AT TEAM`» → usa el <b class="juego">AT TEAM</b>. El estilo de .juego lo pone cada diseño. */
export function Texto({ children }: { children: string }) {
  return children.split(/`([^`]+)`/).map((trozo, i) =>
    i % 2 ? <b key={i} className="juego">{trozo}</b> : <Fragment key={i}>{trozo}</Fragment>,
  );
}
