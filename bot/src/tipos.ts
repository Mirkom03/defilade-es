/** Lo justo de la API de Discord que usa el bot. */

export interface Usuario {
  id: string;
  username: string;
  global_name?: string | null;
  avatar?: string | null;
  bot?: boolean;
}

export interface Miembro {
  user?: Usuario;
  nick?: string | null;
  roles: string[];
  permissions?: string;
  joined_at?: string | null;
  /** El servidor pide aceptar unas normas al entrar y todavía no lo ha hecho. */
  pending?: boolean;
}

export interface OpcionComando {
  name: string;
  type: number;
  value?: string | number | boolean;
  focused?: boolean;
}

export interface DatosInteraccion {
  name?: string;
  options?: OpcionComando[];
  custom_id?: string;
  component_type?: number;
  values?: string[];
  resolved?: {
    users?: Record<string, Usuario>;
    members?: Record<string, Miembro>;
  };
}

export interface Interaccion {
  id: string;
  type: number;
  token: string;
  guild_id?: string;
  channel_id?: string;
  member?: Miembro;
  user?: Usuario;
  message?: { id: string; channel_id: string; flags?: number };
  data?: DatosInteraccion;
}

export interface EstadoVoz {
  user_id: string;
  channel_id: string | null;
  guild_id?: string;
  member?: Miembro;
}

export interface Rol {
  id: string;
  name: string;
  /** Su puesto en la lista de roles: cuanto más alto, más manda. */
  position: number;
}

export interface Canal {
  id: string;
  type: number;
  name?: string;
  parent_id?: string | null;
  position?: number;
}

export const TipoInteraccion = { PING: 1, COMANDO: 2, COMPONENTE: 3, AUTOCOMPLETAR: 4 } as const;

export const TipoRespuesta = {
  PONG: 1,
  MENSAJE: 4,
  DIFERIR_MENSAJE: 5,
  DIFERIR_EDICION: 6,
  EDITAR: 7,
  AUTOCOMPLETAR: 8,
} as const;

/** `CALLADO`: el mensaje se publica sin que suene a nadie. */
export const Marca = { EFIMERO: 1 << 6, CALLADO: 1 << 12, COMPONENTES_V2: 1 << 15 } as const;

export const VOZ = 2;

export type Componente = { type: number } & Record<string, unknown>;

/** Lo que se ve, y a quién le salta el aviso si se publica. */
export interface Vista {
  componentes: Componente[];
  avisa: { usuarios: string[]; roles: string[] };
}

/** Un mensaje como lo pide Discord. */
export interface Mensaje {
  flags: number;
  components: Componente[];
  allowed_mentions: { parse: []; users: string[]; roles: string[] };
}

export interface Respuesta {
  type: number;
  data?: Mensaje | { flags: number } | { choices: { name: string; value: string }[] };
}

/** Quien ha tocado el botón o escrito el comando. */
export interface Persona {
  id: string;
  nombre: string;
  avatar: string | null;
  roles: string[];
  permisos: bigint;
}
