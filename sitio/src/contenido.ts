// Contenido común de la portada. Sale del manual (../manual/*.md) y de los parches traducidos (../parches/*.json).
// Regla: los nombres del juego van en inglés, tal como salen en pantalla, entre `acentos graves`.
// Quien maquete los pinta con <Texto> (src/componentes/Texto.tsx), que convierte `X` en <b class="juego">X</b>.

export const SITIO = {
  nombre: 'Defilade en Español',
  invitacion: 'https://discord.gg/PEBnyZyJfb',
  steam: 'https://store.steampowered.com/app/5246700/Defilade/',
  discordOficial: 'https://discord.gg/ZnqM9fcaAp',
  webOficial: 'https://defiladerts.com/',
  version: '0.1.261',
};

export const PORTADA = {
  h1: 'Defilade en español',
  entradilla:
    'Con qué se mata cada cosa, qué hace cada squad y los parches traducidos. Y un Discord para encontrar con quién jugar.',
  cta: 'Entrar en el Discord',
  cta2: 'Leer el manual',
};

export const MENU = [
  { texto: 'Con qué lo paro', url: '/contra' },
  { texto: 'Manual', url: '/manual' },
  { texto: 'Bandos', url: '/bandos' },
  { texto: 'Parches', url: '/parches' },
  { texto: 'Discord', url: '/discord' },
];

export type Bando = 'BLUFOR' | 'REDFOR' | 'REBELS';
export const BANDOS: Bando[] = ['BLUFOR', 'REDFOR', 'REBELS'];

/** Impactos que hacen falta según por dónde le des. */
export type Golpes = { frente: number; lado: number; detras: number };

export type Respuesta = {
  con: string; // nombre en pantalla, o la acción si no es una unidad
  esJuego: boolean; // true: nombre del juego (va en inglés y destacado)
  precio: number | null; // supply; null = no cuesta
  golpes?: Golpes;
  cifra?: { valor: string; que: string }; // cuando no hay frente/lado/detrás
  alcance?: string;
  nota: string;
};

export type Amenaza = {
  id: string;
  nombre: string; // cómo lo diría un jugador
  unidades: string[]; // nombres en pantalla
  titular: string;
  foto: string; // /juego/*.jpg
  clip?: string; // /clips/*.mp4 (con el mismo nombre en .jpg de póster)
  mas: string; // página del manual que lo cuenta entero
  respuestas: Record<Bando, Respuesta[]>;
};

const atgm: Respuesta = {
  con: 'ATGM TEAM', esJuego: true, precio: 700, golpes: { frente: 1, lado: 1, detras: 1 }, alcance: '32–200 m',
  nota: 'Tarda 20 s en montarse. Cuando lo esté, no le mandes moverse: recoge y se queda `PACKED`.',
};
const at = (precio: number): Respuesta => ({
  con: 'AT TEAM', esJuego: true, precio, golpes: { frente: 4, lado: 3, detras: 2 }, alcance: '11–58 m',
  nota: 'Llevan 8 cohetes. Escóndelo a un lado de la calle con `HOLD FIRE` y tira cuando el tanque te enseñe el lado.',
});
const fpvTanque = (precio: number): Respuesta => ({
  con: 'RECON TEAM', esJuego: true, precio, golpes: { frente: 6, lado: 4, detras: 2 }, alcance: '82 s de batería',
  nota: 'Con `FLY IT YOURSELF` pilotas tú el dron y le entras por detrás. Dos y fuera.',
});
const tanque = (con: string, precio: number): Respuesta => ({
  con, esJuego: true, precio, golpes: { frente: 3, lado: 2, detras: 1 }, alcance: 'hasta 264 m',
  nota: 'El que dispara primero va siempre un obús por delante. Espéralo parado y con la torreta ya girada.',
});
const atBlindado = (precio: number): Respuesta => ({
  con: 'AT TEAM', esJuego: true, precio, golpes: { frente: 3, lado: 2, detras: 1 }, alcance: '11–58 m',
  nota: 'De lado. De frente, casi la mitad de los primeros cohetes que dan rebotan.',
});
const atgmBlindado: Respuesta = {
  con: 'ATGM TEAM', esJuego: true, precio: 700, cifra: { valor: '200 m', que: 'de alcance' }, alcance: 'desde 32 m',
  nota: 'Lo mejor contra ellos, con un tanque. Ponle fusiles delante: con un enemigo a menos de 26 m deja el lanzador.',
};
const manpads = (precio: number): Respuesta => ({
  con: 'MANPADS TEAM', esJuego: true, precio, cifra: { valor: '2', que: 'misiles' }, alcance: '26–160 m',
  nota: 'Si lo tiene justo encima no puede disparar. Pon dos equipos separados y se cubren uno al otro.',
});
const camion: Respuesta = {
  con: 'SUPPLY LORRY', esJuego: true, precio: 135, cifra: { valor: '150 m', que: 'a la redonda' },
  nota: 'Anula los drones FPV que entren en ese círculo. Ya tienes uno gratis por base.',
};
const cram: Respuesta = {
  con: 'C-RAM del HQ', esJuego: true, precio: null, cifra: { valor: '170 m', que: 'alrededor del HQ' },
  nota: 'Viene con el HQ. Las demás bases no lo tienen.',
};
const fusiles = (precio: number): Respuesta => ({
  con: 'RIFLE SQUAD', esJuego: true, precio, cifra: { valor: '66 %', que: 'por ráfaga, a 10 m' },
  nota: 'A 20 m baja al 53 % y a 40 m al 31 %. Que se muevan: al que va andando, el dron le acierta menos de la mitad de veces.',
});
const hoyo: Respuesta = {
  con: 'TANK TRENCH', esJuego: true, precio: 26, cifra: { valor: '3', que: 'drones aguanta' },
  nota: 'El hoyo del tanque, con red encima. Cada tramo de red para uno, y reponerlo cuesta 15.',
};
const bunker: Respuesta = {
  con: 'BUNKER', esJuego: true, precio: 72, cifra: { valor: '0', que: 'daño de mortero' },
  nota: 'Un techo sobre una trench ya cavada. Con cohetes de `GRAD` aguanta seis; con el séptimo cae.',
};
const trench: Respuesta = {
  con: 'TRENCH', esJuego: true, precio: null, cifra: { valor: '−90 %', que: 'de daño, como mucho, si cae fuera' },
  nota: 'Si cae dentro, te llevas el golpe entero. En `ZIG-ZAG` la explosión se queda en su tramo.',
};
const prone: Respuesta = {
  con: 'PRONE', esJuego: true, precio: null, cifra: { valor: 'Z', que: 'hasta que ponga `PRONE`' },
  nota: 'Tumbado, una bomba de mortero o un cohete de `GRAD` no mata a un hombre sano si no le cae encima.',
};
const cazarCanon = (precio: number): Respuesta => ({
  con: 'RECON TEAM', esJuego: true, precio, cifra: { valor: '1', que: 'dron por `GRAD` o `KATYUSHA`' }, alcance: '82 s de batería',
  nota: 'Los cañones no salen marcados en el mapa: búscalos con el dron. Para un `TOS-1A` hacen falta dos.',
});
const mortero = (precio: number): Respuesta => ({
  con: 'MORTAR SECTION', esJuego: true, precio, cifra: { valor: '36', que: 'bombas' }, alcance: '42–250 m',
  nota: 'Tira por encima de los muros y tapa el asalto con `SMOKE SCREEN`. A un `BUNKER` no le hace nada.',
});
const mg = (precio: number): Respuesta => ({
  con: 'MG TEAM', esJuego: true, precio, cifra: { valor: '7,2 m', que: 'alrededor de cada bala, y se agachan' },
  nota: 'Eso, con el bípode apoyado. Con `SUPPORT BY FIRE` no entra: dispara mientras entra otro squad.',
});
const asalto = (precio: number): Respuesta => ({
  con: 'RIFLE SQUAD', esJuego: true, precio, cifra: { valor: '2', que: 'squads, no uno' }, alcance: 'el segundo, a menos de 90 m',
  nota: '`TRENCH ASSAULT` pide al menos 4 hombres. Entran por una punta, cuando los de dentro ya no levantan la cabeza.',
});

export const AMENAZAS: Amenaza[] = [
  {
    id: 'tanque', nombre: 'Un tanque', unidades: ['2A7V', 'T-90', 'T-72'],
    titular: 'Por detrás cae con la mitad de cohetes.',
    foto: '/juego/08-tank-and-infantry.jpg', clip: '/clips/rpg.mp4', mas: '/manual/tanques',
    respuestas: {
      BLUFOR: [atgm, at(145), tanque('2A7V', 1220), fpvTanque(420)],
      REDFOR: [atgm, at(145), tanque('T-90', 1344), fpvTanque(420)],
      REBELS: [at(73), atgm, fpvTanque(210), tanque('T-72', 1344)],
    },
  },
  {
    id: 'blindado', nombre: 'Un blindado', unidades: ['M2A3', 'BMP'],
    titular: 'Su cañón mata gente a 115 m. No vayas andando por el raso.',
    foto: '/juego/02-town-assault.jpg', clip: '/clips/bradley.mp4', mas: '/manual/tanques',
    respuestas: {
      BLUFOR: [
        { con: '2A7V', esJuego: true, precio: 1220, golpes: { frente: 1, lado: 1, detras: 1 }, alcance: 'hasta 264 m', nota: 'El `BMP` cae con un solo obús, le dé donde le dé.' },
        atgmBlindado, atBlindado(145),
      ],
      REDFOR: [
        { con: 'T-90', esJuego: true, precio: 1344, golpes: { frente: 2, lado: 2, detras: 1 }, alcance: 'hasta 264 m', nota: 'El `M2A3` aguanta el primer obús. Ten la torreta ya girada para el segundo.' },
        atgmBlindado, atBlindado(145),
      ],
      REBELS: [
        atBlindado(73), atgmBlindado,
        { con: 'T-72', esJuego: true, precio: 1344, golpes: { frente: 2, lado: 2, detras: 1 }, alcance: 'hasta 264 m', nota: 'Eso, para el `M2A3`. Al `BMP` le basta con uno.' },
      ],
    },
  },
  {
    id: 'helicoptero', nombre: 'Un helicóptero', unidades: ['APACHE', 'UH-60', 'HIND', 'KA-52'],
    titular: 'Los fusiles le dan, pero no le hacen nada.',
    foto: '/juego/12-hind-under-fire.jpg', clip: '/clips/hind.mp4', mas: '/manual/aire-y-artillery',
    respuestas: {
      BLUFOR: [
        { con: 'FLAKPANZER', esJuego: true, precio: 400, cifra: { valor: '52', que: 'balas, más o menos' }, alcance: '9–230 m', nota: 'Dispara muy rápido y lleva 640. También tira a los aviones y a los drones FPV.' },
        manpads(400),
      ],
      REDFOR: [
        { con: 'KUB', esJuego: true, precio: 285, cifra: { valor: '1', que: 'misil' }, alcance: '44–260 m', nota: 'Nada los tira mejor. Lleva 3 y tarda 30 s en recargar.' },
        manpads(400),
        { con: 'BTR-80', esJuego: true, precio: 430, cifra: { valor: '58–73', que: 'balas' }, alcance: '112 m', nota: 'Vale para salir del paso si ya lo tienes en la calle.' },
      ],
      REBELS: [
        manpads(200),
        { con: 'TECHNICAL', esJuego: true, precio: 390, cifra: { valor: '101–126', que: 'balas' }, alcance: '112 m', nota: 'Lo único que tienes aparte del `MANPADS TEAM`. Contra el suelo llega a 78 m.' },
      ],
    },
  },
  {
    id: 'dron', nombre: 'Un dron FPV', unidades: ['FPV DRONE'],
    titular: 'Un camión de suministro lo anula a 150 m.',
    foto: '/juego/06-between-cover.jpg', mas: '/manual/aire-y-artillery',
    respuestas: {
      BLUFOR: [camion, { con: 'FLAKPANZER', esJuego: true, precio: 400, cifra: { valor: '9–230 m', que: 'de alcance' }, nota: 'Tira también a los helicópteros y a los aviones. Solo lo tiene BLUFOR.' }, hoyo, fusiles(275)],
      REDFOR: [camion, cram, hoyo, fusiles(275)],
      REBELS: [camion, cram, hoyo, fusiles(138)],
    },
  },
  {
    id: 'artillery', nombre: 'Artillery', unidades: ['GRAD', 'KATYUSHA', 'TOS-1A', 'M119'],
    titular: 'Techo encima y poca gente junta.',
    foto: '/juego/11-after-the-air-strike.jpg', clip: '/clips/grad.mp4', mas: '/manual/aire-y-artillery',
    respuestas: {
      BLUFOR: [bunker, trench, prone, cazarCanon(420)],
      REDFOR: [bunker, trench, prone, cazarCanon(420)],
      REBELS: [
        { con: 'TUNNEL', esJuego: true, precio: 4, cifra: { valor: '0', que: 'bombas lo hunden' }, nota: 'Bajo tierra no llega nada. Son 4 por cada 3,6 m, y la entrada, 26.' },
        bunker, trench, cazarCanon(210),
      ],
    },
  },
  {
    id: 'trench', nombre: 'Una trench llena', unidades: ['TRENCH'],
    titular: 'Esperar no lo arregla: primero se les calla, luego se entra.',
    foto: '/juego/07-snow-trench.jpg', clip: '/clips/medic.mp4', mas: '/manual/trenches',
    respuestas: {
      BLUFOR: [
        mg(190), asalto(275), mortero(440),
        { con: 'M119', esJuego: true, precio: 650, cifra: { valor: '520 m', que: 'de alcance' }, nota: 'Con `AIRBURST` la metralla cae dentro de la trench. Solo la para un techo.' },
      ],
      REDFOR: [
        mg(190), asalto(275), mortero(440),
        { con: 'NAPALM', esJuego: true, precio: 2000, cifra: { valor: '111 × 25 m', que: 'de fuego' }, nota: 'Mata también dentro de la trench y dentro de las casas. Pide `RESEARCH` y `HELIPAD`.' },
      ],
      REBELS: [mg(95), asalto(138), mortero(220)],
    },
  },
];

export const MANUAL = [
  { titulo: 'Cómo matar un tanque', url: '/manual/tanques', foto: '/juego/08-tank-and-infantry.jpg', clip: '/clips/rpg.mp4', cifra: '4 / 3 / 2', que: 'cohetes: frente, lado, detrás', texto: 'La emboscada paso a paso, cómo se monta un `ATGM TEAM` y por qué a veces no dispara.' },
  { titulo: 'Qué hace cada squad', url: '/manual/squads', foto: '/juego/05-compound-fight.jpg', clip: '/clips/cover.mp4', cifra: '9 tickets', que: 'cuesta perder un `RIFLE SQUAD` entero', texto: 'Uno a uno: qué llevan, para qué valen, por dónde fallan y cuándo no comprarlos.' },
  { titulo: 'Trenches: 8 formas y 5 tipos', url: '/manual/trenches', foto: '/juego/07-snow-trench.jpg', clip: '/clips/medic.mp4', cifra: '−90 %', que: 'de daño si la explosión cae fuera', texto: 'Cuál cavar en cada sitio, cómo mover gente por dentro y cómo se asalta una.' },
  { titulo: 'Defences: qué frena a quién', url: '/manual/defences', foto: '/juego/defences.jpg', clip: '/clips/shrapnel.mp4', cifra: '119', que: 'de supply, una de cada básica', texto: '`WIRE`, `MINES`, `TANK TRAPS`, `BUNKER`: qué aguanta cada cosa y en qué orden ponerlas.' },
  { titulo: 'Drones, helicópteros y artillery', url: '/manual/aire-y-artillery', foto: '/juego/12-hind-under-fire.jpg', clip: '/clips/hind.mp4', cifra: '150 m', que: 'sin drones FPV alrededor de un `SUPPLY LORRY`', texto: 'Para casi todo lo que te cae encima hay un remedio barato. Hay que tenerlo puesto antes.' },
  { titulo: 'Supply, men y tickets', url: '/manual/supply-y-tickets', foto: '/juego/09-river.jpg', clip: '/clips/bridge.mp4', cifra: '25 tickets', que: 'pierdes si te quitan una base', texto: 'En qué gastar los primeros minutos y por qué se pierde una partida sin que te maten.' },
  { titulo: 'Vehicles, uno por uno', url: '/manual/vehicles', foto: '/juego/15-tank-column.jpg', clip: '/clips/bradley.mp4', cifra: '1.220', que: 'cuesta el `2A7V`, el tanque más barato', texto: 'Qué hace cada uno, cuánto aguanta y cuándo no comprarlo.' },
  { titulo: 'Órdenes: por qué no te hacen caso', url: '/manual/ordenes', foto: '/juego/16-big-battle.jpg', clip: '/clips/vault.mp4', cifra: 'Ctrl', que: 'enseña por dónde puedes ir sin que te vean', texto: 'Qué significa cada aviso de su ficha y las teclas que cambian una partida.' },
];

export const FICHAS_BANDO: Record<Bando, { foto: string; url: string; resumen: string; pide: string; favor: string[]; contra: string[] }> = {
  BLUFOR: {
    foto: '/juego/blufor.jpg', url: '/bandos/blufor',
    resumen: 'El que menos gente tiene y el que más lejos llega con la artillery.',
    pide: 'No cambies soldados por terreno. Aguanta en trench y entra con blindados y humo.',
    favor: ['`2A7V` a 1.220: el tanque más barato', '`FLAKPANZER`: tira a todo lo que vuela', '`M119`: 520 m de alcance'],
    contra: ['Sale con 30 men, y le entran menos que a nadie', 'Sin lanzacohetes como el `GRAD`'],
  },
  REDFOR: {
    foto: '/juego/redfor.jpg', url: '/bandos/redfor',
    resumen: 'El que más formas tiene de machacar desde lejos.',
    pide: 'Localiza primero. Un `RECON TEAM` que vea y un `GRAD` detrás, con alguien al lado.',
    favor: ['`KUB` a 285: un misil, un helicóptero', '`GRAD`: 30 cohetes en 15 segundos', '`HIND`, `KA-52` y `ONE-WAY DRONE`'],
    contra: ['El `KUB` no tira a los drones FPV', 'El `BMP` cae con un solo obús de tanque'],
  },
  REBELS: {
    foto: '/juego/rebels-tunnel.jpg', url: '/bandos/rebels',
    resumen: 'El doble de infantería por el mismo dinero, y el único que cava tunnels.',
    pide: 'No aceptes tiroteos a distancia. Que vengan ellos: trench, `IED` y el `AT TEAM` por el lado.',
    favor: ['`RIFLE SQUAD` a 138: la mitad', 'Sale con 45 men y sin necesitar `RESEARCH`', 'Tunnels, `IED` y la orden `AMBUSH`'],
    contra: ['Los disparos se abren un 50 % más', 'Ni helicópteros ni aviones'],
  },
};

export const PARCHE = {
  version: '0.1.261', fecha: '21 de diciembre de 2026', url: '/parches/v0-1-261',
  titulo: 'Direct fire y tunnel barracks',
  cambios: [
    'Vuelve el `DIRECT FIRE`: con `F`, la torreta sigue al ratón y cada clic es un disparo.',
    'Los tanques dan marcha atrás por donde dibujes: clic derecho encima, arrastra y suelta.',
    'REBELS puede cavar `BARRACKS` en la pared de un tunnel. Salen bajo tierra.',
    'El `ONE-WAY DRONE` cuesta 1.700 a REDFOR y 1.900 a REBELS, y cae antes: cada impacto le hace un 35 % más.',
  ],
};
export const PARCHES_ANTERIORES = [
  { version: '0.1.256', fecha: '20 dic', titulo: 'Partidas guardadas', url: '/parches/v0-1-256' },
  { version: '0.1.250', fecha: '18 dic', titulo: 'Balance: tanques, mortars y ATGM', url: '/parches/v0-1-250' },
  { version: '0.1.249', fecha: '17 dic', titulo: 'Wiki dentro del juego y orden STOP', url: '/parches/v0-1-249' },
  { version: '0.1.248', fecha: '17 dic', titulo: 'Esperar a los que cargan', url: '/parches/v0-1-248' },
  { version: '0.1.247', fecha: '17 dic', titulo: 'Quick Match, ambulancia con médicos y pop smoke', url: '/parches/v0-1-247' },
];

export const DISCORD = {
  titulo: 'Gente con la que jugar',
  texto: 'El Discord acaba de abrir y somos cuatro gatos. Entra y trae a los tuyos.',
  dentro: [
    { nombre: 'Buscar partida', texto: 'Marca a qué juegas y sales en la lista, con el canal de voz en el que estés.' },
    { nombre: 'Salas de voz sin límite', texto: 'Quedáis en una y os repartís por equipos.' },
    { nombre: 'Un canal por bando', texto: 'BLUFOR, REDFOR y REBELS, cada uno con lo suyo.' },
    { nombre: 'Dudas del manual', texto: 'Si algo no te cuadra, se pregunta y se corrige.' },
  ],
};

export const QUE_ES = [
  { p: '¿Qué es Defilade?', r: 'Un juego de estrategia en tiempo real de guerra moderna para PC, hecho por RBGames. Está en acceso anticipado en Steam desde el 15 de diciembre de 2026. Mandas squads, cavas trincheras y las casas se vienen abajo a cañonazos.' },
  { p: '¿Qué significa «defilade»?', r: 'Estar tapado por el terreno para que el enemigo no te vea ni te dé de frente. En español militar se dice «desenfilada». En el juego, si mantienes `Ctrl` se pinta el terreno que ven los enemigos que tienes localizados.' },
  { p: '¿Esta web es oficial?', r: 'No. La lleva gente que juega. El juego y sus imágenes son de RBGames.' },
];

export const PIE = {
  columnas: [
    { titulo: 'Manual', enlaces: MANUAL.map(({ titulo, url }) => ({ texto: titulo, url })) },
    { titulo: 'Bandos', enlaces: BANDOS.map((b) => ({ texto: b, url: FICHAS_BANDO[b].url })) },
    { titulo: 'Más', enlaces: [{ texto: 'Con qué lo paro', url: '/contra' }, { texto: 'Parches en español', url: '/parches' }, { texto: 'El Discord', url: '/discord' }] },
    { titulo: 'Fuera de aquí', enlaces: [{ texto: 'Defilade en Steam', url: SITIO.steam }, { texto: 'Discord oficial (en inglés)', url: SITIO.discordOficial }, { texto: 'defiladerts.com', url: SITIO.webOficial }] },
  ],
  nota: `Datos de la versión ${SITIO.version}, con precios de Skirmish RTS: en otros modos cambian. Contrastados con WikiTactics, AllThingsHow y la guía de Afei.`,
  legal: 'Web de aficionados, sin relación con RBGames. Defilade, su nombre y sus imágenes son de RBGames.',
};

/** 1220 → «1.220». Con cuatro cifras el español no lo pone solo: hay que pedirlo. */
export const miles = (n: number) => n.toLocaleString('es-ES', { useGrouping: 'always' } as Intl.NumberFormatOptions);
