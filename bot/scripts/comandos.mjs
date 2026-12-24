// Los comandos del servidor, como los pide Discord. Los registra `instalar.mjs`.

const TEXTO = 3;
const SI_O_NO = 5;
const PERSONA = 6;

// Quien no pueda gestionar mensajes ni los ve. Además, el bot comprueba el rol al recibirlos.
const SOLO_MODERACION = String(1 << 13);

export const COMANDOS = [
  { name: 'buscar', description: 'Busca partida o mira quién busca ahora' },
  { name: 'sala', description: 'Abre una sala de voz para ti y los tuyos' },
  { name: 'roles', description: 'Elige bando y de qué quieres que te avise' },
  {
    name: 'soldado',
    description: 'Rango, partidas y racha',
    options: [{ type: PERSONA, name: 'quien', description: 'Para ver el de otra persona' }],
  },
  { name: 'ranking', description: 'Los diez con más puntos' },
  {
    name: 'ficha',
    description: 'Qué hace una unidad, una trench o una defensa',
    options: [
      { type: TEXTO, name: 'nombre', description: 'MG TEAM, ZIG-ZAG, BUNKER…', required: true, autocomplete: true, max_length: 100 },
    ],
  },
  {
    name: 'duda',
    description: 'Pregunta algo del juego y te contesto con el manual',
    options: [{ type: TEXTO, name: 'pregunta', description: '¿Cómo paro un tanque?', required: true, min_length: 3, max_length: 300 }],
  },
  {
    name: 'panel',
    description: 'Vuelve a poner los mensajes fijos',
    default_member_permissions: SOLO_MODERACION,
    options: [
      {
        type: TEXTO,
        name: 'donde',
        description: 'Solo uno de los dos',
        choices: [
          { name: 'buscar-partida', value: 'partidas' },
          { name: 'bienvenida', value: 'bienvenida' },
        ],
      },
    ],
  },
  {
    name: 'ajustes',
    description: 'Enciende o apaga el saludo a los que entran',
    default_member_permissions: SOLO_MODERACION,
    options: [{ type: SI_O_NO, name: 'bienvenida', description: 'Saludar a cada uno que entra' }],
  },
];
