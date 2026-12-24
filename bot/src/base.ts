/** Todo lo que el bot tiene que recordar si se reinicia. Lecturas y escrituras síncronas sobre SQLite. */

import { esModo, type EnCola, type IdModo } from './modos';
import { esBando, type Bando } from './rangos';

/** 0 es la sala común; 1 y 2, las de cada equipo. */
export type Papel = 0 | 1 | 2;
export type Equipo = 1 | 2;

export interface Jugador {
  usuario: string;
  nombre: string;
}

export interface Alineado extends Jugador {
  equipo: Equipo;
}

/** Lo que alguien dice que ha pasado, con los equipos de ese momento, a la espera de que lo confirmen. */
export interface Propuesta {
  /** Equipo que ha ganado. En co-op todos van en el 1: si gana el 2, es que han perdido. */
  gana: Equipo;
  por: string;
  equipos: Alineado[];
  /** Mensaje aparte con la mención y los botones de confirmar. */
  canal: string | null;
  mensaje: string | null;
}

export interface Resultado {
  gana: Equipo;
  equipos: Alineado[];
}

/** Una sala abierta por el bot: la de una partida emparejada o una que ha pedido alguien. */
export interface Sala {
  id: number;
  nombre: string;
  /** Nulo en las salas abiertas a mano. */
  modo: IdModo | null;
  /** En las salas a mano, quién la pidió. */
  duenio: string | null;
  /** Quién monta la partida en el juego. */
  anfitrion: string | null;
  terminada: boolean;
  /** Quien busque este modo puede entrar en los huecos que queden. */
  abierta: boolean;
  creada: number;
  /** Ha tenido gente dentro alguna vez, contando las de equipo. */
  usada: boolean;
  vaciaDesde: number | null;
  separada: boolean;
  /** Desde cuándo están vacías las dos de equipo. */
  equiposVaciosDesde: number | null;
  equiposUsados: boolean;
  /** Puesto de la sala común en la lista de canales, para que las de equipo salgan justo debajo. */
  posicion: number | null;
  /** Número de la última propuesta de resultado: los botones de las anteriores ya no valen. */
  ronda: number;
  propuesta: Propuesta | null;
  resultado: Resultado | null;
  /** El canal de voz de cada parte. */
  canales: Partial<Record<Papel, string>>;
  /** Quien juega, por orden de llegada. Vacío en las salas a mano: ahí manda quién esté dentro. */
  jugadores: Jugador[];
  /** Reparto por equipos, si lo hay. */
  equipos: Alineado[];
}

export interface EnVoz extends Jugador {
  canal: string;
}

/** Un mensaje que el bot mantiene al día en su sitio. */
export interface Fijo {
  canal: string;
  mensaje: string | null;
  /** Lo que enseña ahora, para no editarlo si no cambia nada. */
  contenido: string | null;
  /** Hay una publicación a medias. Si se repite con el mismo nonce, Discord devuelve el mismo mensaje. */
  nonce: string | null;
}

export interface Soldado {
  usuario: string;
  nombre: string;
  bando: Bando | null;
  puntos: number;
  partidas: number;
  victorias: number;
  racha: number;
  ultima: number | null;
}

type FilaCola = { usuario: string; nombre: string; modos: string; desde: number; caduca: number; aviso: string | null };

type FilaSala = {
  id: number;
  nombre: string;
  modo: string | null;
  duenio: string | null;
  anfitrion: string | null;
  terminada: number;
  abierta: number;
  creada: number;
  usada: number;
  vacia_desde: number | null;
  separada: number;
  equipos_vacios_desde: number | null;
  equipos_usados: number;
  posicion: number | null;
  ronda: number;
  propuesta: string | null;
  resultado: string | null;
};

type FilaSoldado = {
  usuario: string;
  nombre: string;
  bando: string | null;
  puntos: number;
  partidas: number;
  victorias: number;
  racha: number;
  ultima: number | null;
};

/** Columnas de `salas` que se pueden cambiar después de crearla. */
const COLUMNA = {
  anfitrion: 'anfitrion',
  terminada: 'terminada',
  abierta: 'abierta',
  usada: 'usada',
  vaciaDesde: 'vacia_desde',
  separada: 'separada',
  equiposVaciosDesde: 'equipos_vacios_desde',
  equiposUsados: 'equipos_usados',
  posicion: 'posicion',
  creada: 'creada',
  ronda: 'ronda',
  propuesta: 'propuesta',
  resultado: 'resultado',
} as const satisfies Partial<Record<keyof Sala, string>>;

export type CambiosSala = Partial<Pick<Sala, keyof typeof COLUMNA>>;

const ESQUEMA = `
  CREATE TABLE ajustes (clave TEXT PRIMARY KEY, valor TEXT NOT NULL) WITHOUT ROWID;
  CREATE TABLE cola (
    usuario TEXT PRIMARY KEY, nombre TEXT NOT NULL, modos TEXT NOT NULL,
    desde INTEGER NOT NULL, caduca INTEGER NOT NULL, aviso TEXT
  ) WITHOUT ROWID;
  CREATE TABLE salas (
    id INTEGER PRIMARY KEY, nombre TEXT NOT NULL, modo TEXT, duenio TEXT, anfitrion TEXT,
    terminada INTEGER NOT NULL DEFAULT 0, abierta INTEGER NOT NULL DEFAULT 0, creada INTEGER NOT NULL,
    usada INTEGER NOT NULL DEFAULT 0, vacia_desde INTEGER,
    separada INTEGER NOT NULL DEFAULT 0, equipos_vacios_desde INTEGER, equipos_usados INTEGER NOT NULL DEFAULT 0,
    posicion INTEGER, ronda INTEGER NOT NULL DEFAULT 0, propuesta TEXT, resultado TEXT
  );
  CREATE TABLE canales (canal TEXT PRIMARY KEY, sala INTEGER NOT NULL, papel INTEGER NOT NULL) WITHOUT ROWID;
  CREATE TABLE plazas (
    usuario TEXT PRIMARY KEY, sala INTEGER NOT NULL, nombre TEXT NOT NULL, orden INTEGER NOT NULL
  ) WITHOUT ROWID;
  CREATE TABLE equipos (
    sala INTEGER NOT NULL, usuario TEXT NOT NULL, nombre TEXT NOT NULL, equipo INTEGER NOT NULL,
    PRIMARY KEY (sala, usuario)
  ) WITHOUT ROWID;
  CREATE TABLE voz (usuario TEXT PRIMARY KEY, nombre TEXT NOT NULL, canal TEXT NOT NULL) WITHOUT ROWID;
  CREATE TABLE soldados (
    usuario TEXT PRIMARY KEY, nombre TEXT NOT NULL, bando TEXT, puntos INTEGER NOT NULL DEFAULT 0,
    partidas INTEGER NOT NULL DEFAULT 0, victorias INTEGER NOT NULL DEFAULT 0,
    racha INTEGER NOT NULL DEFAULT 0, ultima INTEGER
  ) WITHOUT ROWID;
  CREATE TABLE dudas (id INTEGER PRIMARY KEY, usuario TEXT NOT NULL, cuando INTEGER NOT NULL);
  CREATE TABLE bienvenidas (usuario TEXT PRIMARY KEY, cuando INTEGER NOT NULL) WITHOUT ROWID;
  CREATE TABLE fijos (clave TEXT PRIMARY KEY, canal TEXT NOT NULL, mensaje TEXT, contenido TEXT, nonce TEXT) WITHOUT ROWID;
  CREATE TABLE sobras (mensaje TEXT PRIMARY KEY, canal TEXT NOT NULL, desde INTEGER NOT NULL) WITHOUT ROWID;
  CREATE TABLE privados (usuario TEXT PRIMARY KEY, token TEXT NOT NULL, hasta INTEGER NOT NULL) WITHOUT ROWID;
  CREATE TABLE pendientes (token TEXT PRIMARY KEY, hasta INTEGER NOT NULL) WITHOUT ROWID;
`;

/** Cada entrada sube la base una versión. Solo se añade al final: nunca se toca lo ya publicado. */
const MIGRACIONES = [ESQUEMA];

export class Base {
  private readonly sql: SqlStorage;

  constructor(private readonly almacen: DurableObjectStorage) {
    this.sql = almacen.sql;
  }

  migrar(): void {
    this.sql.exec('CREATE TABLE IF NOT EXISTS _version (n INTEGER PRIMARY KEY)');
    const actual = this.sql.exec<{ n: number }>('SELECT COALESCE(MAX(n), 0) AS n FROM _version').one().n;
    MIGRACIONES.slice(actual).forEach((sentencias, i) => {
      this.almacen.transactionSync(() => {
        this.sql.exec(sentencias);
        this.sql.exec('INSERT INTO _version (n) VALUES (?)', actual + i + 1);
      });
    });
  }

  /** O se guarda todo o no se guarda nada. Sin esperas dentro: nadie se cuela en medio. */
  transaccion<T>(cambios: () => T): T {
    return this.almacen.transactionSync(cambios);
  }

  // --- Ajustes -------------------------------------------------------------------------------

  ajuste(clave: string): string | null {
    return this.sql.exec<{ valor: string }>('SELECT valor FROM ajustes WHERE clave = ?', clave).toArray()[0]?.valor ?? null;
  }

  guardarAjuste(clave: string, valor: string | null): void {
    if (valor === null) this.sql.exec('DELETE FROM ajustes WHERE clave = ?', clave);
    else {
      this.sql.exec(
        'INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor',
        clave,
        valor,
      );
    }
  }

  // --- Cola de búsqueda ----------------------------------------------------------------------

  /** Todos los que buscan, primero quien más lleva esperando. */
  cola(): EnCola[] {
    return this.sql.exec<FilaCola>('SELECT * FROM cola ORDER BY desde, usuario').toArray().map(aEnCola);
  }

  enCola(usuario: string): EnCola | null {
    const fila = this.sql.exec<FilaCola>('SELECT * FROM cola WHERE usuario = ?', usuario).toArray()[0];
    return fila ? aEnCola(fila) : null;
  }

  /** Apunta a alguien. Si ya estaba, cambia sus modos sin que pierda el turno ni su aviso. */
  ponerEnCola(uno: Omit<EnCola, 'aviso'>): void {
    this.sql.exec(
      `INSERT INTO cola (usuario, nombre, modos, desde, caduca) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (usuario) DO UPDATE SET nombre = excluded.nombre, modos = excluded.modos, caduca = excluded.caduca`,
      uno.usuario,
      uno.nombre,
      uno.modos.join(','),
      uno.desde,
      uno.caduca,
    );
  }

  guardarAviso(usuario: string, mensaje: string): void {
    this.sql.exec('UPDATE cola SET aviso = ? WHERE usuario = ?', mensaje, usuario);
  }

  sacarDeCola(usuario: string): EnCola | null {
    const fila = this.sql.exec<FilaCola>('DELETE FROM cola WHERE usuario = ? RETURNING *', usuario).toArray()[0];
    return fila ? aEnCola(fila) : null;
  }

  sacarCaducados(ahora: number): EnCola[] {
    if (!this.sql.exec('SELECT 1 FROM cola WHERE caduca <= ? LIMIT 1', ahora).toArray().length) return [];
    return this.sql.exec<FilaCola>('DELETE FROM cola WHERE caduca <= ? RETURNING *', ahora).toArray().map(aEnCola);
  }

  // --- Salas ---------------------------------------------------------------------------------

  crearSala(datos: Pick<Sala, 'nombre' | 'modo' | 'duenio' | 'anfitrion' | 'abierta' | 'creada'>): number {
    return this.sql
      .exec<{ id: number }>(
        `INSERT INTO salas (nombre, modo, duenio, anfitrion, abierta, creada) VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
        datos.nombre,
        datos.modo,
        datos.duenio,
        datos.anfitrion,
        datos.abierta ? 1 : 0,
        datos.creada,
      )
      .one().id;
  }

  sala(id: number): Sala | null {
    const fila = this.sql.exec<FilaSala>('SELECT * FROM salas WHERE id = ?', id).toArray()[0];
    return fila ? this.aSala(fila) : null;
  }

  salas(): Sala[] {
    return this.sql.exec<FilaSala>('SELECT * FROM salas ORDER BY id').toArray().map((fila) => this.aSala(fila));
  }

  salaDeCanal(canal: string): { sala: number; papel: Papel } | null {
    return this.sql.exec<{ sala: number; papel: Papel }>('SELECT sala, papel FROM canales WHERE canal = ?', canal).toArray()[0] ?? null;
  }

  /** La sala que tiene abierta quien la pidió a mano, si sigue viva. */
  salaDeDuenio(usuario: string): Sala | null {
    const fila = this.sql.exec<FilaSala>('SELECT * FROM salas WHERE duenio = ? AND modo IS NULL LIMIT 1', usuario).toArray()[0];
    return fila ? this.aSala(fila) : null;
  }

  /** La partida en la que está alguien ahora mismo. Las terminadas no cuentan: ya puede buscar otra. */
  partidaDe(usuario: string): Sala | null {
    const fila = this.sql
      .exec<FilaSala>(
        'SELECT salas.* FROM salas JOIN plazas ON plazas.sala = salas.id WHERE plazas.usuario = ? AND terminada = 0',
        usuario,
      )
      .toArray()[0];
    return fila ? this.aSala(fila) : null;
  }

  /** Todas las salas en las que tiene sitio alguien, también las terminadas y las abiertas a mano. */
  salasCon(usuario: string): number[] {
    return this.sql
      .exec<{ sala: number }>('SELECT sala FROM plazas WHERE usuario = ?1 UNION SELECT sala FROM equipos WHERE usuario = ?1', usuario)
      .toArray()
      .map((fila) => fila.sala);
  }

  cambiarSala(id: number, cambios: CambiosSala): void {
    const claves = Object.keys(cambios) as (keyof typeof COLUMNA)[];
    if (!claves.length) return;
    const valores = claves.map((clave) => aSql(cambios[clave]));
    this.sql.exec(`UPDATE salas SET ${claves.map((clave) => `${COLUMNA[clave]} = ?`).join(', ')} WHERE id = ?`, ...valores, id);
  }

  guardarCanal(canal: string, sala: number, papel: Papel): void {
    this.sql.exec('INSERT INTO canales (canal, sala, papel) VALUES (?, ?, ?)', canal, sala, papel);
  }

  /** Con el canal se va también su mensaje fijo. */
  quitarCanal(canal: string): void {
    this.sql.exec('DELETE FROM fijos WHERE canal = ?', canal);
    this.sql.exec('DELETE FROM canales WHERE canal = ?', canal);
  }

  canalesPropios(): string[] {
    return this.sql.exec<{ canal: string }>('SELECT canal FROM canales').toArray().map((fila) => fila.canal);
  }

  borrarSala(id: number): void {
    this.sql.exec('DELETE FROM fijos WHERE canal IN (SELECT canal FROM canales WHERE sala = ?)', id);
    for (const tabla of ['plazas', 'equipos', 'canales']) this.sql.exec(`DELETE FROM ${tabla} WHERE sala = ?`, id);
    this.sql.exec('DELETE FROM salas WHERE id = ?', id);
  }

  // --- Jugadores y equipos de una sala ---------------------------------------------------------

  /** Mete a alguien en la partida y lo saca de donde estuviera: nunca en dos sitios a la vez. */
  darPlaza(sala: number, jugador: Jugador): void {
    this.sql.exec(
      `INSERT INTO plazas (usuario, sala, nombre, orden)
       VALUES (?, ?, ?, (SELECT COALESCE(MAX(orden), 0) + 1 FROM plazas WHERE sala = ?))
       ON CONFLICT (usuario) DO UPDATE SET sala = excluded.sala, nombre = excluded.nombre, orden = excluded.orden`,
      jugador.usuario,
      sala,
      jugador.nombre,
      sala,
    );
  }

  quitarPlaza(sala: number, usuario: string): void {
    this.sql.exec('DELETE FROM plazas WHERE usuario = ? AND sala = ?', usuario, sala);
    this.sql.exec('DELETE FROM equipos WHERE sala = ? AND usuario = ?', sala, usuario);
  }

  /** Cambia el reparto entero de una sala. */
  ponerEquipos(sala: number, equipos: readonly Alineado[]): void {
    this.sql.exec('DELETE FROM equipos WHERE sala = ?', sala);
    for (const uno of equipos) this.ponerEquipo(sala, uno);
  }

  ponerEquipo(sala: number, uno: Alineado): void {
    this.sql.exec(
      `INSERT INTO equipos (sala, usuario, nombre, equipo) VALUES (?, ?, ?, ?)
       ON CONFLICT (sala, usuario) DO UPDATE SET nombre = excluded.nombre, equipo = excluded.equipo`,
      sala,
      uno.usuario,
      uno.nombre,
      uno.equipo,
    );
  }

  // --- Quién está en voz -----------------------------------------------------------------------

  voz(): EnVoz[] {
    return this.sql.exec<{ usuario: string; nombre: string; canal: string }>('SELECT * FROM voz').toArray();
  }

  guardarVoz(uno: EnVoz): void {
    this.sql.exec(
      `INSERT INTO voz (usuario, nombre, canal) VALUES (?, ?, ?)
       ON CONFLICT (usuario) DO UPDATE SET nombre = excluded.nombre, canal = excluded.canal`,
      uno.usuario,
      uno.nombre,
      uno.canal,
    );
  }

  quitarVoz(usuario: string): void {
    this.sql.exec('DELETE FROM voz WHERE usuario = ?', usuario);
  }

  // --- Mi soldado ------------------------------------------------------------------------------

  soldado(usuario: string): Soldado | null {
    const fila = this.sql.exec<FilaSoldado>('SELECT * FROM soldados WHERE usuario = ?', usuario).toArray()[0];
    return fila ? aSoldado(fila) : null;
  }

  /** Apunta el bando solo si cambia, para no gastar escrituras en cada toque. */
  anotarBando(usuario: string, nombre: string, bando: Bando | null): void {
    const actual = this.soldado(usuario);
    if (!actual && bando === null) return;
    if (actual && actual.bando === bando && actual.nombre === nombre) return;
    this.sql.exec(
      `INSERT INTO soldados (usuario, nombre, bando) VALUES (?, ?, ?)
       ON CONFLICT (usuario) DO UPDATE SET nombre = excluded.nombre, bando = excluded.bando`,
      usuario,
      nombre,
      bando,
    );
  }

  sumarPartida(jugador: Jugador, puntos: number, gana: boolean, ahora: number): void {
    this.sql.exec(
      `INSERT INTO soldados (usuario, nombre, puntos, partidas, victorias, racha, ultima) VALUES (?1, ?2, ?3, 1, ?4, ?4, ?5)
       ON CONFLICT (usuario) DO UPDATE SET nombre = excluded.nombre, puntos = puntos + ?3, partidas = partidas + 1,
         victorias = victorias + ?4, racha = CASE WHEN ?4 = 1 THEN racha + 1 ELSE 0 END, ultima = ?5`,
      jugador.usuario,
      jugador.nombre,
      puntos,
      gana ? 1 : 0,
      ahora,
    );
  }

  ranking(cuantos: number): Soldado[] {
    return this.sql
      .exec<FilaSoldado>('SELECT * FROM soldados WHERE partidas > 0 ORDER BY puntos DESC, victorias DESC, ultima LIMIT ?', cuantos)
      .toArray()
      .map(aSoldado);
  }

  // --- Mensajes fijos y mensajes por borrar --------------------------------------------------------

  fijo(clave: string): Fijo | null {
    return this.sql.exec<Fijo & Record<string, SqlStorageValue>>('SELECT canal, mensaje, contenido, nonce FROM fijos WHERE clave = ?', clave).toArray()[0] ?? null;
  }

  guardarFijo(clave: string, uno: Fijo): void {
    this.sql.exec(
      `INSERT INTO fijos (clave, canal, mensaje, contenido, nonce) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (clave) DO UPDATE SET canal = excluded.canal, mensaje = excluded.mensaje, contenido = excluded.contenido, nonce = excluded.nonce`,
      clave,
      uno.canal,
      uno.mensaje,
      uno.contenido,
      uno.nonce,
    );
  }

  /** Un mensaje que hay que borrar a partir de `desde`. Se queda apuntado hasta que Discord dice que ya no está. */
  apuntarSobra(mensaje: string, canal: string, desde: number): void {
    this.sql.exec(
      'INSERT INTO sobras (mensaje, canal, desde) VALUES (?, ?, ?) ON CONFLICT (mensaje) DO UPDATE SET desde = excluded.desde',
      mensaje,
      canal,
      desde,
    );
  }

  sobras(ahora: number): { mensaje: string; canal: string }[] {
    return this.sql.exec<{ mensaje: string; canal: string }>('SELECT mensaje, canal FROM sobras WHERE desde <= ?', ahora).toArray();
  }

  quitarSobra(mensaje: string): void {
    this.sql.exec('DELETE FROM sobras WHERE mensaje = ?', mensaje);
  }

  // --- Respuestas de Discord que siguen abiertas ---------------------------------------------------

  /** El mensaje de búsqueda que tiene delante cada uno: cambia solo, también después de un reinicio. */
  privados(): { usuario: string; token: string; hasta: number }[] {
    return this.sql.exec<{ usuario: string; token: string; hasta: number }>('SELECT usuario, token, hasta FROM privados').toArray();
  }

  guardarPrivado(usuario: string, token: string, hasta: number): void {
    this.sql.exec(
      'INSERT INTO privados (usuario, token, hasta) VALUES (?, ?, ?) ON CONFLICT (usuario) DO UPDATE SET token = excluded.token, hasta = excluded.hasta',
      usuario,
      token,
      hasta,
    );
  }

  quitarPrivado(usuario: string): void {
    this.sql.exec('DELETE FROM privados WHERE usuario = ?', usuario);
  }

  /** Alguien está viendo «está pensando…». Si el bot se reinicia antes de contestar, hay que decírselo. */
  apuntarPendiente(token: string, hasta: number): void {
    this.sql.exec('INSERT OR REPLACE INTO pendientes (token, hasta) VALUES (?, ?)', token, hasta);
  }

  pendientes(): { token: string; hasta: number }[] {
    return this.sql.exec<{ token: string; hasta: number }>('SELECT token, hasta FROM pendientes').toArray();
  }

  quitarPendiente(token: string): void {
    this.sql.exec('DELETE FROM pendientes WHERE token = ?', token);
  }

  // --- Topes de /duda y bienvenidas --------------------------------------------------------------

  dudasDesde(momento: number, usuario?: string): number {
    const consulta = usuario
      ? this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM dudas WHERE cuando >= ? AND usuario = ?', momento, usuario)
      : this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM dudas WHERE cuando >= ?', momento);
    return consulta.one().n;
  }

  apuntarDuda(usuario: string, ahora: number): number {
    return this.sql.exec<{ id: number }>('INSERT INTO dudas (usuario, cuando) VALUES (?, ?) RETURNING id', usuario, ahora).one().id;
  }

  /** Se ha quedado sin respuesta: a quien preguntó no le cuenta, pero al tope de todos sí. */
  devolverDuda(id: number): void {
    this.sql.exec("UPDATE dudas SET usuario = '' WHERE id = ?", id);
  }

  /** Verdadero si a esta persona no se le ha dado la bienvenida desde `limite`. La apunta. */
  estrenarBienvenida(usuario: string, ahora: number, limite: number): boolean {
    const previa = this.sql.exec<{ cuando: number }>('SELECT cuando FROM bienvenidas WHERE usuario = ?', usuario).toArray()[0];
    if (previa && previa.cuando > limite) return false;
    this.sql.exec(
      'INSERT INTO bienvenidas (usuario, cuando) VALUES (?, ?) ON CONFLICT (usuario) DO UPDATE SET cuando = excluded.cuando',
      usuario,
      ahora,
    );
    return true;
  }

  /** Una vez al día, fuera lo que ya no sirve. */
  purgar(antesDe: number): void {
    this.sql.exec('DELETE FROM dudas WHERE cuando < ?', antesDe);
    this.sql.exec('DELETE FROM bienvenidas WHERE cuando < ?', antesDe);
    this.sql.exec('DELETE FROM privados WHERE hasta < ?', antesDe);
  }

  // ---------------------------------------------------------------------------------------------

  private aSala(fila: FilaSala): Sala {
    const canales: Partial<Record<Papel, string>> = {};
    const suyos = this.sql.exec<{ canal: string; papel: Papel }>('SELECT canal, papel FROM canales WHERE sala = ?', fila.id);
    for (const { canal, papel } of suyos) canales[papel] = canal;
    return {
      id: fila.id,
      nombre: fila.nombre,
      modo: fila.modo !== null && esModo(fila.modo) ? fila.modo : null,
      duenio: fila.duenio,
      anfitrion: fila.anfitrion,
      terminada: fila.terminada === 1,
      abierta: fila.abierta === 1,
      creada: fila.creada,
      usada: fila.usada === 1,
      vaciaDesde: fila.vacia_desde,
      separada: fila.separada === 1,
      equiposVaciosDesde: fila.equipos_vacios_desde,
      equiposUsados: fila.equipos_usados === 1,
      posicion: fila.posicion,
      ronda: fila.ronda,
      propuesta: fila.propuesta ? (JSON.parse(fila.propuesta) as Propuesta) : null,
      resultado: fila.resultado ? (JSON.parse(fila.resultado) as Resultado) : null,
      canales,
      jugadores: this.sql
        .exec<{ usuario: string; nombre: string }>('SELECT usuario, nombre FROM plazas WHERE sala = ? ORDER BY orden', fila.id)
        .toArray(),
      equipos: this.sql
        .exec<{ usuario: string; nombre: string; equipo: Equipo }>(
          'SELECT usuario, nombre, equipo FROM equipos WHERE sala = ? ORDER BY equipo, usuario',
          fila.id,
        )
        .toArray(),
    };
  }
}

function aSql(valor: CambiosSala[keyof CambiosSala]): string | number | null {
  if (valor === undefined || valor === null) return null;
  if (typeof valor === 'boolean') return valor ? 1 : 0;
  if (typeof valor === 'object') return JSON.stringify(valor);
  return valor;
}

function aEnCola(fila: FilaCola): EnCola {
  return { ...fila, modos: fila.modos.split(',').filter(esModo) };
}

function aSoldado(fila: FilaSoldado): Soldado {
  return { ...fila, bando: esBando(fila.bando) ? fila.bando : null };
}
