"""trench-formas.jpg — las 8 formas de la barra SHAPES. El enemigo, arriba en todas."""
import math
import sys

from base import *

W, H, PPM = 1600, 1040, 18
SEP, CAB = 8, 74
CW, CH = (W - 3 * SEP) // 4, (H - CAB - SEP) // 2
AN = 1.65
MW = CW / PPM  # ancho de cada foto en metros

ZIG = np.array([(-6, 9.5), (2.4, 9.5), (5.4, 6.5), (11.6, 6.5), (14.6, 9.5), (20.8, 9.5), (23.8, 6.5), (28, 6.5)])
SIERRA = np.array([(-6.95 + 3.65 * i, 9.7 if i % 2 else 6.3) for i in range(10)])
CUADRADA = np.array([(-6, 9.4), (0.9, 9.4), (0.9, 6.4), (4.9, 6.4), (4.9, 9.4), (8.9, 9.4), (8.9, 6.4), (12.9, 6.4), (12.9, 9.4),
                     (16.9, 9.4), (16.9, 6.4), (20.9, 6.4), (20.9, 9.4), (28, 9.4)])
X = np.arange(-4, MW + 4, 0.2)
SERPIENTE = np.stack([X, 8.0 + 1.9 * np.sin(2 * np.pi * (X - 1.2) / 11.2)], 1)
RECTA = np.array([(-4, 8.1), (MW + 4, 8.1)])
NICHOS = [3.4, 10.95, 18.5]
MANO = curva([(-4, 9.2), (0, 9.4), (3.2, 8.3), (4.6, 5.9), (7.2, 4.9), (9.6, 6.3), (10.1, 8.9), (12.2, 10.6), (15.0, 9.6), (16.6, 7.2), (18.8, 6.6)], 0.2)
CORTE = int(len(MANO) * 0.66)
CENTRO = np.array([MW / 2, 7.7])
G = np.linspace(0, 2 * np.pi, 97)
ANILLO = CENTRO + 3.9 * np.stack([np.cos(G), np.sin(G)], 1)

FORMAS = [("ZIG-ZAG", "La explosión se", "queda en un tramo"), ("SAWTOOTH", "Cada tramo cubre", "al siguiente"),
          ("SQUARE", "La que más", "paredes pone"), ("SNAKE", "La más cómoda", "de recorrer"),
          ("BAYS", "Recta con huecos", "para disparar"), ("AS DRAWN", "Por donde pases", "el ratón"),
          ("STRAIGHT", "La explosión la", "recorre entera"), ("RING", "Cubre los 360°", "")]


def celda(i):
    nombre = FORMAS[i][0]
    E = Escena(CW, CH, PPM, 40 + i, ss=3, margen=2.2)
    E.suelo(matas=5, piedras=0.5)
    r = E.rng
    if i in (0, 4, 6):
        E.rodada([(-3, 15.5 + i * 0.2), (7, 17.2), (15, 16.2), (26, 18)], via=1.9, ancho=0.4)
    if i in (2, 5):
        E.rodada([(19, 30), (17.6, 20), (18.6, 13.5)], via=1.9, ancho=0.4)
    for c, q in {0: [((17.6, 3.0), 1.0)], 1: [((3.2, 1.7), 0.8)], 3: [((16.3, 2.4), 1.1)], 5: [((14.2, 2.6), 0.9)], 6: [((5.0, 3.0), 1.0), ((15.8, 4.0), 0.7)],
                 7: [((2.3, 2.6), 0.9)], 2: [((14.8, 2.4), 0.8)], 4: [((7.0, 2.8), 0.8)]}[i]:
        E.crater(c, q)
    kw = {}
    if nombre == "RING":
        pol = [CENTRO + (3.9 + AN / 2) * np.stack([np.cos(G), np.sin(G)], 1)]
        d_hueco = CENTRO + (3.9 - AN / 2) * np.stack([np.cos(G), np.sin(G)], 1)
        m = E.mascara(pol)
        cv2.fillPoly(m, [np.round(E.px(d_hueco) * 16).astype(np.int32)], 0, cv2.LINE_AA, 4)
        viejo, E.mascara = E.mascara, lambda _: m
        E.zanja(pol, [ANILLO], AN, redonda=True, frente=0.6, espalda=0.12)
        E.mascara = viejo
        E.sacos(CENTRO + (3.9 + AN / 2 + 0.2) * np.stack([np.cos(G), np.sin(G)], 1))
        gente = [(CENTRO + 4.2 * np.array([math.cos(a), math.sin(a)]), a) for a in (-1.9, -0.6, 0.7, 2.3, 3.4)]
    else:
        eje = {"ZIG-ZAG": ZIG, "SAWTOOTH": SIERRA, "SQUARE": CUADRADA, "SNAKE": SERPIENTE, "BAYS": RECTA + (0, 1.1),
               "AS DRAWN": MANO[:CORTE], "STRAIGHT": RECTA}[nombre]
        pol = [banda(eje, AN)]
        if nombre == "BAYS":
            y0, y1 = 9.2 - AN / 2 - 1.75, 9.2
            pol += [np.array([(n - 1.25, y0), (n + 1.25, y0), (n + 1.25, y1), (n - 1.25, y1)]) for n in NICHOS]
        E.zanja(pol, [eje], AN)
        if nombre == "BAYS":
            for n in NICHOS:
                E.sacos([(n - 1.45, y0 + 1.5), (n - 1.45, y0 - 0.2), (n + 1.45, y0 - 0.2), (n + 1.45, y0 + 1.5)])
            gente = [((n + k, y0 + 0.75), -math.pi / 2) for n, k in zip(NICHOS, (-0.4, 0.3, 0.0))] + [((7.2, 9.2), 0.0)]
        else:
            E.sacos(paralela(eje, -AN / 2 - 0.2))
            gente = {"ZIG-ZAG": [((8.0, 6.3), None), ((9.8, 6.3), None), ((17.6, 9.3), None), ((0.6, 9.3), None)],
                     "SAWTOOTH": [((5.6, 7.7), -2.3), ((9.0, 8.0), -0.8), ((12.7, 8.0), -2.3)],
                     "SQUARE": [((3.0, 6.2), None), ((11.0, 6.2), None), ((14.8, 9.2), None), ((19.0, 6.2), None)],
                     "SNAKE": [], "AS DRAWN": [((7.3, 4.8), None), ((1.0, 9.0), None)],
                     "STRAIGHT": [((3.2, 7.9), None), ((8.6, 7.9), None), ((17.8, 7.9), None)]}[nombre]
    for p, a in gente:
        E.hombre(p, mira=-math.pi / 2 if a is None else a, base=-1.1)
    return a_pil(E.foto(vineta=0.12))


def marcas(R, i, ox, oy):
    """Lo que dice cada texto, señalado en naranja sobre la foto."""
    nombre = FORMAS[i][0]
    P = lambda pts: np.asarray(pts, float) * PPM + (ox, oy)
    def tramo(eje, c, a=0, b=None):
        """Tiñe la trench entre dos quiebros y pone el estallido en c."""
        eje = np.asarray(eje, float)
        R.poligono(P(np.vstack([paralela(eje, -AN * 0.43)[a:b], paralela(eje, AN * 0.43)[a:b][::-1]])), alfa=215)
        g = np.arange(20) * math.pi / 10 + 0.12
        r = np.where(np.arange(20) % 2, 0.62, np.array([1.55, 1.2, 1.45, 1.25, 1.6, 1.15, 1.5, 1.25, 1.4, 1.2])[np.arange(20) // 2])
        R.poligono(P(np.asarray(c) + (r * np.stack([np.cos(g), np.sin(g)])).T), BLANCO)
    if nombre == "ZIG-ZAG":
        tramo(ZIG, (8.5, 6.5), 2, 4)
    elif nombre == "SQUARE":
        tramo([(8.9 - 0.7, 6.4), (12.9 + 0.7, 6.4)], (10.9, 6.4))
    elif nombre == "STRAIGHT":
        tramo([(0, 8.1), (MW, 8.1)], (10.95, 8.1))
    elif nombre == "SAWTOOTH":
        for a, b in ((2, 3), (3, 4), (4, 5), (5, 6), (6, 7), (7, 8)):
            p, q = SIERRA[a], SIERRA[b]
            f = (q - p) / np.hypot(*(q - p))
            n = np.array([f[1], -f[0]])
            c = (p + q) / 2 + n * (AN / 2 + 0.3)
            R.flecha(*P([c, c + n * 4.4]), 5, 18)
    elif nombre == "SNAKE":
        m = (X > 1.0) & (X < 19.6)
        L = P(SERPIENTE[m])
        R.linea(L, 6, NARANJA)
        R.flecha(L[-6], L[-1] + (L[-1] - L[-6]) * 0.6, 6, 24)
    elif nombre == "BAYS":
        for n in NICHOS:
            R.flecha(*P([(n, 5.7), (n, 2.4)]), 5, 18)
    elif nombre == "AS DRAWN":
        resto = MANO[CORTE - 2:]
        R.discontinua(P(paralela(resto, -AN / 2)), 4.5)
        R.discontinua(P(paralela(resto, AN / 2)), 4.5)
        x, y = P([MANO[-1] + (0.1, 0.0)])[0]
        cur = np.array([(0, 0), (0, 47), (11, 37), (19, 55), (27, 51), (19, 34), (33, 34)]) * 0.98 + (x, y)
        R.poligono(cur, (20, 14, 10))
        c = cur.mean(0)
        R.poligono((cur - c) * 0.80 + c + (-0.6, 0.6), BLANCO)
    elif nombre == "RING":
        for a in np.arange(8) * math.pi / 4 + math.pi / 8:
            u = np.array([math.cos(a), math.sin(a)])
            R.flecha(*P([CENTRO + u * 5.35, CENTRO + u * 7.5]), 5, 17)


def montar(S, rehacer):
    im = Image.new("RGB", (W, H), (22, 15, 10))
    sitios = []
    for i in range(8):
        f = S / f"celda-{i}.png"
        if not f.exists() or str(i) in rehacer or "foto" in rehacer:
            celda(i).save(f)
        ox, oy = (i % 4) * (CW + SEP), CAB + (i // 4) * (CH + SEP)
        c = oscurecer(Image.open(f), 0.80 * paso(255, 345, np.arange(CH, dtype=np.float32))[:, None])
        im.paste(c, (ox, oy))
        sitios.append((ox, oy))
    R = Rotulo(im)
    R.texto((W / 2, CAB / 2 + 1), "ENEMIGO", 60, NARANJA, "Bold", "mm")
    for k in (-1, 1):
        for j in range(3):
            x = W / 2 + k * (175 + 62 * j)
            R.poligono([(x, 17), (x + 20, 55), (x - 20, 55)], alfa=(255, 190, 120)[j])
    for i, (ox, oy) in enumerate(sitios):
        marcas(R, i, ox, oy)
        n, a, b = FORMAS[i]
        R.texto((ox + 22, oy + 368), n, 72, peso="Bold", ancla="ls")
        R.texto((ox + 22, oy + 416), a, 48, ancla="ls")
        R.texto((ox + 22, oy + 463), b, 48, ancla="ls")
    return R.fundir()


if __name__ == "__main__":
    S = pathlib.Path(sys.argv[1])
    im = montar(S, sys.argv[2:])
    guardar(im, "trench-formas.jpg")
    pruebas(im, S, "formas")
