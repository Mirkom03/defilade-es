"""trench-tipos.jpg — los 5 tipos de la barra de abajo en una sola foto: misma escala para todos."""
import math
import sys

from base import *

W, H, PPM = 1600, 1060, 80
AR = -math.pi / 2
FIRE = np.array([(-3, 5.15), (9.3, 5.15), (10.8, 4.4), (23, 4.4)])
SAP = curva([(12.75, 4.4), (12.7, 3.2), (12.95, 1.9), (12.8, 0.75)], 0.1)
COMMS = curva([(7.7, 5.2), (7.75, 6.6), (8.3, 8.2), (7.9, 10.0), (7.2, 11.7), (7.6, 13.6), (7.9, 15.5)], 0.1)
PASO = np.array([(7.9, 9.0), (4.6, 9.0)])
PIT, DUG = np.array([16.7, 8.55]), np.array([3.05, 8.95])
PUESTOS = [(1.55, 5.15), (4.15, 5.15), (6.6, 5.15), (14.9, 4.4), (17.2, 4.4), (19.35, 4.4)]


def foto():
    E = Escena(W, H, PPM, 21, margen=1.6)
    E.suelo(matas=9, piedras=0.8)
    E.h *= 0.7
    E.crater((10.2, 1.2), 0.7)
    nichos = [np.array([(x - 0.55, y - 1.42), (x + 0.55, y - 1.42), (x + 0.55, y), (x - 0.55, y)]) for x, y in PUESTOS]
    g = np.linspace(0, 2 * math.pi, 73)
    circulo = PIT + 1.45 * np.stack([np.cos(g), np.sin(g)], 1)
    E.zanja([banda(FIRE, 1.65), banda(SAP, 1.25), banda(COMMS, 1.35), banda(PASO, 1.0), circulo] + nichos, [FIRE, SAP, COMMS, PASO], [1.65, 1.25, 1.35, 1.0], temblor=0.7)
    # puestos de tiro: escalón de tablas pegado al lado enemigo
    for x, y in PUESTOS:
        s, dx, dy = E.ventana((x, y - 1.05), 0.6)
        m = (np.abs(dx) < 0.44) & (np.abs(dy) < 0.26)
        E.h[s] = np.where(m, -0.62 + 0.02 * (np.sin(2 * math.pi * dy / 0.17) > -0.8), E.h[s])
        E.col[s] = np.where(m[..., None], TABLA * (0.95 + 0.1 * np.sin(2 * math.pi * dy / 0.17))[..., None], E.col[s])
        E.sacos([(x - 0.78, y - 0.95), (x - 0.72, y - 1.62), (x + 0.72, y - 1.62), (x + 0.78, y - 0.95)], hueco=0.0)
        E.sacos([(x - 0.8, y - 1.88), (x + 0.8, y - 1.88)], hueco=0.1)
    for x0, x1, y in ((-0.7, 0.6, 4.12), (2.5, 3.2, 4.12), (5.1, 5.7, 4.12), (13.75, 13.95, 3.37), (15.85, 16.3, 3.37), (18.1, 18.45, 3.37)):
        E.sacos([(x0, y), (x1, y)], hueco=0.0)
    a = np.linspace(math.pi * 1.02, math.pi * 1.98, 40)
    for r in (1.68, 1.95):
        E.sacos(PIT + r * np.stack([np.cos(a), np.sin(a)], 1), hueco=0.03)
    E.techo(DUG, 4.0, 3.0, tapado=0.42)
    for x, y in (PUESTOS[0], PUESTOS[2], PUESTOS[3], PUESTOS[4]):
        E.hombre((x, y - 0.78), base=-0.6)
    E.hombre((3.0, 5.25), mira=0.1, base=-1.2)
    E.hombre((8.2, 7.6), mira=-1.9, base=-1.2)
    E.hombre((7.35, 11.4), mira=-1.2, base=-1.2)
    E.hombre((12.85, 1.6), mira=AR - 0.1, base=-1.2)
    E.hombre(PIT + (0.05, -0.62), base=-1.0)
    E.hombre((12.0, 10.9), mira=AR + 0.2)
    return a_pil(E.foto(exposicion=0.9))


def cota(R, a, b, tope=0.34):
    """Medida: raya naranja con topes a los dos lados (metros)."""
    a, b = np.asarray(a, float) * PPM, np.asarray(b, float) * PPM
    f = (b - a) / np.hypot(*(b - a))
    n = np.array([-f[1], f[0]]) * tope * PPM / 2
    R.linea([a, b], 7, NARANJA)
    for p in (a, b):
        R.linea([p - n, p + n], 7, NARANJA)


FICHAS = [("FIRE", "1,65 m", "Puestos de tiro hacia el enemigo", 56, 104), ("SAP", "1,25 m", "Para avanzar cavando", 1112, 104),
          ("COMMS", "1,35 m", "Para moverse a cubierto", 734, 640), ("PIT", "2,9 m", "Pozo de tiro suelto", 1204, 958),
          ("DUGOUT", "3 × 4 m", "Refugio con techo", 56, 968)]


def rotular(im):
    R = Rotulo(im)
    an = [max(R.ancho(n, 88, "Bold") + 24 + R.ancho(m, 72, "Bold"), R.ancho(u, 50)) for n, m, u, _, _ in FICHAS]
    im = mancha(im, [(x - 30, y - 80, x + w + 30, y + 70) for (_, _, _, x, y), w in zip(FICHAS, an)])
    R = Rotulo(im)
    for n, m, u, x, y in FICHAS:
        R.texto((x, y), n, 88, peso="Bold", ancla="ls")
        R.texto((x + R.ancho(n, 88, "Bold") + 24, y), m, 72, NARANJA, "Bold", "ls")
        R.texto((x, y + 54), u, 50, ancla="ls")
    cota(R, (8.75, 5.15 - 0.825), (8.75, 5.15 + 0.825))
    cota(R, (12.8 - 0.625, 2.75), (12.8 + 0.625, 2.75))
    cota(R, (7.93 - 0.675, 9.95), (7.93 + 0.675, 9.95))
    cota(R, PIT + (-1.45, 0.12), PIT + (1.45, 0.12))
    cota(R, DUG + (-2.0, 1.86), DUG + (2.0, 1.86))
    cota(R, DUG + (-2.36, -1.5), DUG + (-2.36, 1.5))
    x, y, n = 9.45, 12.35, 5
    for i in range(n):  # barra de escala
        R.poligono(np.array([(x + i, y), (x + i + 1, y), (x + i + 1, y + 0.17), (x + i, y + 0.17)]) * PPM, BLANCO if i % 2 == 0 else (40, 28, 18))
    R.linea(np.array([(x, y), (x + n, y), (x + n, y + 0.17), (x, y + 0.17), (x, y)]) * PPM, 3)
    R.texto(((x + n / 2) * PPM, (y - 0.16) * PPM), "5 m", 56, peso="Bold", ancla="ms")
    return R.fundir()


if __name__ == "__main__":
    S = pathlib.Path(sys.argv[1])
    f = S / "base-tipos.png"
    if "foto" in sys.argv or not f.exists():
        foto().save(f)
    im = rotular(Image.open(f))
    guardar(im, "trench-tipos.jpg")
    pruebas(im, S, "tipos")
