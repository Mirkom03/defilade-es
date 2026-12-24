"""portada-defensas.jpg — una línea defensiva entera desde el aire. Sin texto. El enemigo viene de arriba."""
import math
import sys

from base import *

W, H, PPM = 1600, 900, 38
AR = -math.pi / 2
ANCHO = 1.65
# zigzag que sube de izquierda a derecha
EJE = np.array([(-5, 16.6), (2.2, 16.6), (5.2, 13.7), (11.6, 13.7), (14.6, 16.2), (20.6, 16.2), (23.6, 13.0), (29.8, 13.0), (32.8, 15.4), (38.2, 15.4), (41.2, 12.6), (48, 12.6)])
ATRAS = curva([(17.4, 16.4), (17.8, 18.4), (19.6, 20.2), (19.0, 22.4), (20.2, 26)], 0.1)
RAMAL = curva([(35.6, 15.5), (36.0, 17.6), (34.6, 19.4), (35.4, 21.6), (34.8, 26)], 0.1)
NIDO = np.array([12.3, 9.6])
SAPA = curva([(9.4, 13.7), (9.6, 12.2), (11.2, 11.2), (12.0, 10.4)], 0.1)
BUNKER = np.array([26.7, 13.0])


def alambre(E, P, r=0.46, z=0.55):
    """Concertina: bucles de alambre en alto, con su sombra."""
    L = [(p, a) for p, a in a_paso(P, 0.02)]
    s = np.arange(len(L)) * 0.02
    ang = 2 * np.pi * s / 0.66 + 0.9 * np.sin(s / 1.7) + 0.5 * np.sin(s / 0.63)
    pts = np.array([p + (0.62 * r * math.cos(g) * np.array([math.cos(a), math.sin(a)]) + r * math.sin(g) * np.array([-math.sin(a), math.cos(a)])) for (p, a), g in zip(L, ang)])
    a, col, alto = E.capa(z)
    m = np.zeros((E.H, E.W), np.uint8)
    cv2.polylines(m, [np.round(E.px(pts) * 16).astype(np.int32)], False, 255, 2, cv2.LINE_AA, 4)
    m = m.astype(np.float32) / 255
    en = m > a
    a[en] = m[en]
    col[en] = lin(66, 58, 52)
    for p, _ in a_paso(P, 2.6):
        E.bulto(p, 0.05, 0.05, 0.95, lin(70, 58, 46), n=6, giro=0.2)


def erizo(E, c, giro):
    """TANK TRAP: tres vigas cruzadas de 1,42 m de alto."""
    c = np.asarray(c, float)
    E.bulto(c, 0.5, 0.45, 0.10, ARENA_OSCURA)
    for k, sube in enumerate((1, -1, 1)):
        g = giro + 1.047 * k
        f = np.array([math.cos(g), math.sin(g)]) * sube * 0.98
        E.viga(c - f, 0.05, c + f, 1.42, 0.10, lin(96, 74, 60))


def ametralladora(E, c, mira, base=0.0):
    f, n = np.array([math.cos(mira), math.sin(mira)]), np.array([-math.sin(mira), math.cos(mira)])
    c = np.asarray(c, float)
    z = round(base + 1.0, 2)
    for a in (2.6, -2.6, 0.0):
        g = np.array([math.cos(mira + a), math.sin(mira + a)])
        E.tubo(round(z - 0.35, 2), c, c + g * 0.62, 0.025, 0.02, lin(48, 46, 42))
    E.tubo(z, c - f * 0.42, c + f * 0.32, 0.075, 0.065, lin(44, 43, 40))
    E.tubo(z, c + f * 0.32, c + f * 1.35, 0.03, 0.024, lin(36, 35, 33))
    E.bulto(c + n * 0.26, 0.16, 0.1, 0.1, lin(82, 86, 56), giro=mira, n=6, base=base + 0.75)


def foto():
    E = Escena(W, H, PPM, 64, margen=2.6)
    r = E.rng
    E.suelo(matas=34, piedras=0.7)
    E.rodada([(-5, 21.6), (6, 21.0), (13, 22.4), (17, 25)], via=1.9, ancho=0.4)
    for c, q in (((5.6, 6.8), 1.5), ((20.4, 9.2), 1.9), ((31.2, 6.6), 1.35), ((36.8, 9.9), 1.0), ((16.6, 2.0), 1.1), ((26.0, 2.2), 0.8), ((8.6, 18.4), 1.2), ((29.6, 19.6), 1.7), ((40.2, 18.6), 0.9),
                 ((1.8, 11.4), 0.8), ((39.0, 1.8), 1.3), ((33.8, 1.2), 0.7), ((25.0, 7.4), 0.7)):
        E.crater(c, q)
    g = np.linspace(0, 2 * math.pi, 73)
    circ = NIDO + 1.35 * np.stack([np.cos(g), np.sin(g)], 1)
    E.zanja([banda(EJE, ANCHO), banda(ATRAS, 1.35), banda(RAMAL, 1.35), banda(SAPA, 1.1), circ], [EJE, ATRAS, RAMAL, SAPA], [1.65, 1.35, 1.35, 1.1])
    for d, hu in ((0.2, 0.03), (0.46, 0.16)):
        E.sacos(paralela(EJE, -ANCHO / 2 - d), hueco=hu)
    v, dx, dy = E.ventana(NIDO, 1.3)  # el nido es menos hondo, con el suelo pisado
    m = np.hypot(dx, dy) < 1.12
    E.h[v] = np.where(m, np.maximum(E.h[v], -0.62 + 0.03 * E.rng.standard_normal(m.shape)), E.h[v])
    E.col[v] = np.where(m[..., None], lin(128, 106, 80), E.col[v])
    a = np.linspace(math.pi * 0.98, math.pi * 2.02, 40)
    for q in (1.58, 1.84, 2.08):
        E.sacos(NIDO + q * np.stack([np.cos(a), np.sin(a)], 1), hueco=0.02)
    # bunker: techo sobre la trench ya cavada
    E.techo(BUNKER, 5.2, 3.9, tapado=0.55, alto=0.62)
    E.sacos([BUNKER + (-2.6, -2.15), BUNKER + (2.6, -2.15)], hueco=0)
    E.sacos([BUNKER + (-2.5, -2.42), BUNKER + (2.5, -2.42)], hueco=0.1)
    # alambre delante, en dos filas, y tank traps más allá
    linea = curva([(-4, 9.6), (4, 9.0), (9, 6.7), (14.5, 6.2), (19, 8.0), (25, 8.9), (31, 8.6), (37, 7.2), (47, 6.4)], 0.1)
    alambre(E, linea, r=0.52)
    alambre(E, paralela(linea, -1.25), r=0.52)
    fila = curva([(-3, 4.7), (6, 3.6), (14, 3.4), (22, 4.7), (30, 5.0), (38, 3.6), (46, 2.6)], 0.1)
    for i, (p, _) in enumerate(a_paso(fila, 2.75)):
        erizo(E, p + r.normal(0, 0.16, 2) + (0, -1.25 if i % 2 else 0.35), r.uniform(0, 1.05))
    # gente
    for x, y in ((6.6, 13.45), (8.1, 13.4), (16.4, 15.95), (18.9, 15.95), (22.0, 14.45), (31.0, 13.7), (36.9, 15.15), (34.2, 15.2), (1.0, 16.35)):
        E.hombre((x, y), mira=AR + r.normal(0, 0.2), base=-1.0)
    E.hombre((18.9, 20.0), mira=-1.0, base=-1.2)
    E.hombre((35.0, 19.0), mira=-2.0, base=-1.2)
    ametralladora(E, NIDO + (0, -0.8), AR, base=-0.25)
    E.hombre(NIDO + (0.02, 0.05), base=-0.62)
    E.hombre(NIDO + (0.7, 0.25), mira=AR - 0.5, base=-0.62)
    return a_pil(E.foto(exposicion=1.0, vineta=0.26))


if __name__ == "__main__":
    S = pathlib.Path(sys.argv[1])
    im = foto()
    guardar(im, "portada-defensas.jpg")
    pruebas(im, S, "portada")
