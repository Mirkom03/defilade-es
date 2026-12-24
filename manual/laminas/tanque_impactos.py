"""tanque-impactos.jpg — impactos para destruir un tanque, por dónde le das."""
import math
import sys

from base import *
from tanque import tanque

W, H, PPM = 1600, 1100, 90
FILAS = [("ROCKET", 4, 3, 2), ("DRON FPV", 6, 4, 2), ("OBÚS DE TANQUE", 3, 2, 1),
         ("MISIL DE M2A3 / BMP", 2, 2, 1), ("ATGM TEAM", 1, 1, 1)]
COLS = (690, 1045, 1420)


def foto():
    E = Escena(W, H, PPM, 11, margen=1.5)
    E.suelo(matas=0, piedras=0.6)
    E.h *= 0.6
    cx, cy = 1045 / PPM, 350 / PPM
    E.rodada([(20.5, cy + 0.5), (17, cy + 0.12), (cx, cy), (cx - 3, cy)], via=2.88, ancho=0.62, hondo=0.06, tacos=0.165, fuerza=0.75)
    for c, r in (((2.6, 11.2), 1.1), ((16.6, 9.6), 0.9)):
        E.crater(c, r)
    tanque(E, (cx, cy), math.pi, torreta=0.02)
    morro, cola = cx - 3.85, cx + 3.85
    for v, x in ((-1.28, 0.62), (-0.62, 0.3), (0.74, 0.36), (1.36, 0.66)):
        E.estela((morro - x, cy + v), 0.0, 3.3)
    for u, y in ((-1.1, 0.28), (0.0, 0.18), (1.1, 0.3)):
        E.estela((cx + u, cy - 1.95 - y), math.pi / 2, 2.1)
    for v, x in ((-0.6, 0.35), (0.6, 0.45)):
        E.estela((cola + x, cy + v), math.pi, 2.9)
    return a_pil(E.foto())


def rotular(im):
    y, x = np.arange(H, dtype=np.float32)[:, None], np.arange(W, dtype=np.float32)[None]
    im = oscurecer(im, 0.34 * paso(150, 0, y) * paso(900, 200, x))
    R = Rotulo(oscurecer(im, 0.80 * paso(520, 640, y)))
    R.texto((56, 34), "IMPACTOS PARA", 70, peso="Bold")
    R.texto((56, 100), "DESTRUIR UN TANQUE", 70, peso="Bold")
    for x, t, c in zip(COLS, ("FRENTE", "LADO", "DETRÁS"), (BLANCO, BLANCO, NARANJA)):
        R.texto((x, 612), t, 64, c, "SemiBold", "ms")
    y = 750
    for i, (n, *v) in enumerate(FILAS):
        pn, pv = (92, 165) if i == 0 else (62, 78)
        R.texto((56, y), n, pn, peso="Bold" if i == 0 else "SemiBold", ancla="ls")
        for x, t, c in zip(COLS, v, (BLANCO, BLANCO, NARANJA)):
            R.texto((x, y), str(t), pv, c, "Bold", "ms")
        if i:
            R.linea([(56, y - 62), (W - 56, y - 62)], 2, alfa=60)
        y += 76 if i else 82
    return R.fundir()


if __name__ == "__main__":
    S = pathlib.Path(sys.argv[1])
    f = S / "base-tanque.png"
    if "foto" in sys.argv or not f.exists():
        foto().save(f)
    im = rotular(Image.open(f))
    guardar(im, "tanque-impactos.jpg")
    pruebas(im, S, "tanque")
