/** Las variables de wrangler.jsonc, ya con su tipo. */

export type Menu = 'bando' | 'avisos';

export interface RolElegible {
  nombre: string;
  id: string;
  emoji?: string;
  /** Línea pequeña bajo el nombre en el menú. */
  texto?: string;
  /** El canal de ese bando. */
  canal?: string;
}

export interface RolesConfig extends Record<Menu, RolElegible[]> {
  /** El bot no los pone ni los quita nunca. `manda`: pueden usar los comandos de administración. */
  intocables: (RolElegible & { manda?: boolean })[];
}

export interface Config {
  app: string;
  servidor: string;
  canalPartidas: string;
  categoriaSalas: string;
  canalForo: string;
  canalBienvenida: string;
  canalSaludo: string;
  canalParches: string;
  /** Vacío si el canal «Crear sala» lo pone el propio bot. */
  crearSala: string;
  imagenPanel: string;
  imagenBienvenida: string;
  /** La invitación al servidor, sin «https://». */
  invitacion: string;
  roles: RolesConfig;
  /** Los que lleva todo el que entra, sin elegirlos: uno la gente y otro los bots. */
  rolSoldado: RolElegible;
  rolBots: RolElegible;
  api: string;
  modeloIa: string;
  ms: {
    busqueda: number;
    salaVacia: number;
    salaSinEstrenar: number;
    entreAvisos: number;
    aviso: number;
    panel: number;
    mensajeViejo: number;
    repaso: number;
    latido: number;
    conectar: number;
    sinGateway: number;
    reintento: number;
  };
  dudas: { dia: number; hora: number };
}

function numero(valor: string, siFalla: number): number {
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? n : siFalla;
}

export function leerConfig(env: Env): Config {
  const ms = (segundos: string, siFalla: number) => numero(segundos, siFalla) * 1000;
  return {
    app: env.APP_ID,
    servidor: env.GUILD_ID,
    canalPartidas: env.CANAL_PARTIDAS,
    categoriaSalas: env.CATEGORIA_SALAS,
    canalForo: env.CANAL_FORO,
    canalBienvenida: env.CANAL_BIENVENIDA,
    canalSaludo: env.CANAL_SALUDO,
    canalParches: env.CANAL_PARCHES,
    crearSala: env.CANAL_CREAR_SALA,
    imagenPanel: env.IMAGEN_PANEL,
    imagenBienvenida: env.IMAGEN_BIENVENIDA,
    invitacion: env.INVITACION,
    roles: env.ROLES,
    rolSoldado: { nombre: 'Soldado', id: env.ROL_SOLDADO },
    rolBots: { nombre: 'Bots', id: env.ROL_BOTS },
    api: env.DISCORD_API.replace(/\/+$/, ''),
    modeloIa: env.MODELO_IA,
    ms: {
      busqueda: ms(env.SEG_BUSQUEDA, 7200),
      salaVacia: ms(env.SEG_SALA_VACIA, 120),
      salaSinEstrenar: ms(env.SEG_SALA_SIN_ESTRENAR, 900),
      entreAvisos: ms(env.SEG_ENTRE_AVISOS, 1800),
      aviso: ms(env.SEG_AVISO, 60),
      panel: ms(env.SEG_PANEL, 2),
      mensajeViejo: ms(env.SEG_MENSAJE_VIEJO, 3300),
      repaso: ms(env.SEG_REPASO, 3600),
      latido: ms(env.SEG_LATIDO, 30),
      conectar: ms(env.SEG_CONECTAR, 20),
      sinGateway: ms(env.SEG_SIN_GATEWAY, 60),
      reintento: ms(env.SEG_REINTENTO, 1),
    },
    dudas: { dia: numero(env.DUDAS_DIA, 100), hora: numero(env.DUDAS_HORA, 5) },
  };
}
