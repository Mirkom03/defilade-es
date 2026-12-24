"""alcances.jpg — alcances en Skirmish RTS sobre el terreno, a escala: 100 m de la escala son 100 m de la foto."""
import math
import sys

from base import *

W, H, PPM = 1600, 1200, 1.61
X0, Y0, FILA, GROSOR = 494, 172, 72, 32  # X0: tu línea de trench = 0 m
# nombre, mínimo, máximo, (con ventaja, texto)
DATOS = [("ROCKET", 11, 58, (90, "a vehículo parado")), ("Ametralladora BTR-80", 0, 98, None), ("Cañón contra hombres", 0, 115, None),
         ("MANPADS", 26, 160, (208, "en azotea")), ("TOS-1A", 50, 188, None), ("Misil de M2A3 / BMP", 18, 194, None),
         ("ATGM TEAM", 32, 200, (400, "en azotea")), ("Flakpanzer", 9, 230, None), ("MORTAR SECTION", 42, 250, None),
         ("Kub", 44, 260, None), ("Tanque contra vehículos", 0, 264, None), ("Grad", 45, 272, None), ("Katyusha", 38, 272, None),
         ("M119", 72, 520, None)]


def foto():
    E = Escena(W, H, PPM, 77, margen=22)
    r = E.rng
    g, m, f = E.ruido(420, 70, 3), E.ruido(70, 9, 2.4), E.ruido(8, 0.6, 1.2)
    E.h += 5.0 * g + 0.8 * m + 0.07 * f
    x, y = E.malla()
    duna = E.ruido(160, 30, 2.5)
    E.h += 0.32 * np.sin(2 * np.pi * ((x * 0.5 + y * 0.86) / 13 + 0.9 * duna)) * paso(-0.3, 0.9, E.ruido(300, 60, 2.5))
    t = 0.6 * E.ruido(140, 14, 2.2) + 0.3 * m + 0.2 * f
    E.mezcla(paso(-0.2, 1.6, t) * 0.6, ARENA_CLARA)
    E.mezcla(paso(-0.1, 1.7, -t) * 0.7, ARENA_OSCURA)
    x0 = X0 / PPM

    def franja(P, ancho):
        ys, xs = np.nonzero(cv2.polylines(np.zeros((E.H, E.W), np.uint8), [np.round(E.px(P) * 16).astype(np.int32)], False, 255, max(1, int(ancho * 5 * E.e)), cv2.LINE_8, 4))
        s, v = E.al_eje(ys, xs, P)
        return ys, xs, s, v

    def camino(pts, ancho=6):
        ys, xs, s, v = franja(curva(pts, 5), ancho)
        k = paso(1.1, 0.75, np.abs(v) / (ancho / 2))
        E.col[ys, xs] += (ARENA_CLARA * 1.12 - E.col[ys, xs]) * (k * 0.9)[:, None]
        rod = np.exp(-((np.abs(v) - ancho * 0.22) / 0.55) ** 2)
        E.col[ys, xs] += (ARENA_OSCURA * 0.8 - E.col[ys, xs]) * (rod * 0.55)[:, None]
        E.h[ys, xs] += -0.25 * k + 0.35 * np.exp(-((np.abs(v) - ancho * 0.62) / 0.9) ** 2)

    def trinchera(P, ancho=2.6):
        ys, xs, s, v = franja(P, ancho + 4)
        q = np.abs(v)
        E.h[ys, xs] += np.where(q < ancho / 2, -2.6, 1.0 * np.exp(-((q - ancho / 2 - 1.1) / 1.2) ** 2))
        E.col[ys, xs] += (TIERRA * 0.95 - E.col[ys, xs]) * (0.75 * np.exp(-((q - 2) / 2.2) ** 2))[:, None]
        d = q < ancho / 2
        E.col[ys[d], xs[d]] = TIERRA_HONDA * 0.6

    def casa(c, a, b, alto, giro):
        s, dx, dy = E.ventana(c, max(a, b))
        u, w = dx * math.cos(giro) + dy * math.sin(giro), -dx * math.sin(giro) + dy * math.cos(giro)
        d = np.maximum(np.abs(u) - a / 2, np.abs(w) - b / 2)
        z0 = float(E.h[s][d < 0].mean())
        E.h[s] = np.where(d < 0, z0 + alto + 0.7 * (d > -0.7), E.h[s])
        E.col[s] = np.where((d < 0)[..., None], lin(*(np.array([214, 200, 176]) * r.uniform(0.75, 1.0))), E.col[s])
        for _ in range(3):
            E.bulto((c[0] + r.uniform(-a, a) * 0.3, c[1] + r.uniform(-b, b) * 0.3), 0.9, 0.9, 1.0, HORMIGON, n=6, base=z0 + alto)

    def parcela(c, a, b, giro, tono, surco):
        s, dx, dy = E.ventana(c, max(a, b) * 0.72)
        u, w = dx * math.cos(giro) + dy * math.sin(giro), -dx * math.sin(giro) + dy * math.cos(giro)
        k = paso(1.5, -1.5, np.maximum(np.abs(u) - a / 2, np.abs(w) - b / 2))
        E.col[s] += (tono * 0.8 - E.col[s]) * (k * 0.75)[..., None]
        E.h[s] += 0.16 * np.sin(2 * np.pi * w / surco) * k

    for c, a, b, gi, tono, su in (((740, 200), 120, 74, 0.25, lin(150, 124, 74), 3.4), ((868, 232), 116, 80, 0.25, lin(182, 146, 92), 4.2), ((770, 296), 130, 84, 0.25, lin(128, 116, 72), 3.6),
                                  ((560, 640), 130, 76, -0.4, lin(142, 118, 70), 3.8), ((90, 560), 120, 90, 0.1, lin(140, 116, 72), 3.6), ((120, 150), 110, 80, -0.2, lin(176, 140, 88), 4.0)):
        parcela(c, a, b, gi, tono, su)
    camino([(-40, 330), (140, 352), (300, 338), (470, 372), (640, 430), (820, 418), (1040, 470)])
    camino([(640, 800), (622, 640), (640, 430), (662, 250), (640, 90), (655, -40)], 5)
    camino([(1040, 150), (860, 128), (662, 158)], 4.5)
    # tu línea: zigzag de arriba abajo en el 0
    zz = np.array([(x0 - 8 + (2.6 if (i // 2) % 2 else -2.6), -40 + i * 11 + (5 if i % 2 else 0)) for i in range(78)])
    trinchera(zz)
    for y1, p in ((90, [(-60, 40), (-120, 70), (-190, 30)]), (330, [(-50, 20), (-110, -30), (-200, -10)]), (610, [(-60, -30), (-130, 10), (-220, -20)])):
        trinchera(np.vstack([[(x0 - 9, y1)], np.array(p) + (x0, y1)]), 2.0)
    for _ in range(46):  # pueblo junto al cruce
        c = (640 + r.normal(0, 62), 425 + r.normal(0, 50))
        if min(abs(c[0] - 640), abs(c[1] - 430 + (c[0] - 640) * 0.05)) > 9:
            casa(c, r.uniform(9, 17), r.uniform(8, 13), r.choice([3.4, 3.6, 6.8]), 0.1 + r.choice([0, math.pi / 2]) + r.normal(0, 0.05))
    for _ in range(95):
        k = r.random() < 0.7
        c = (r.uniform(x0 + 15, x0 + 330), r.uniform(0, 740)) if k else (r.uniform(0, 980), r.uniform(0, 740))
        E.crater(c, r.uniform(1.6, 4.4), quemado=0.6)
    for _ in range(420):
        c = (r.uniform(0, 985), r.uniform(0, 740))
        if r.random() < 0.5:
            c = (640 + r.normal(0, 95), 420 + r.normal(0, 90))
        R = r.uniform(1.0, 2.9)
        E.bulto(c, R, R * 0.85, R * 1.7, lin(*(np.array([84, 92, 52]) * r.uniform(0.7, 1.15))), matiz=0.1)
    return a_pil(E.foto(exposicion=0.95, desenfoque=0.6))


def rayado(R, x0, x1, y0, y1, paso_px=17, ancho=6.5):
    """Franja a rayas: alcance con ventaja."""
    m = Image.new("L", R.capa.size, 0)
    d = ImageDraw.Draw(m)
    K = R.K
    x = x0 - (y1 - y0)
    while x < x1:
        d.line([(x * K, y1 * K), ((x + y1 - y0) * K, y0 * K)], fill=255, width=round(ancho * K))
        x += paso_px
    caja = Image.new("L", R.capa.size, 0)
    ImageDraw.Draw(caja).rectangle([x0 * K, y0 * K, x1 * K, y1 * K], fill=255)
    m = Image.fromarray(np.minimum(np.asarray(m), np.asarray(caja)))
    R.capa.paste(Image.new("RGBA", R.capa.size, (*NARANJA, 255)), (0, 0), m)
    R.linea([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], 3, NARANJA)


def rotular(im):
    x = np.arange(W, dtype=np.float32)[None]
    im = oscurecer(im, 0.40 + 0.32 * paso(X0 + 10, X0 - 110, x))
    y = np.arange(H, dtype=np.float32)[:, None]
    im = oscurecer(im, 0.45 * paso(200, 60, y) * np.ones_like(x))
    R = Rotulo(im)
    R.texto((40, 88), "ALCANCES", 84, peso="Bold", ancla="ls")
    R.texto((40, 140), "Skirmish RTS", 50, ancla="ls")
    fin = Y0 + FILA * len(DATOS) + 4
    for m in range(0, 700, 100):
        gx = X0 + m * PPM
        if m:
            R.linea([(gx, 146), (gx, fin)], 2, alfa=75)
        if 0 < m < 600:
            R.texto((gx, 130), f"{m} m" if m in (100,) else str(m), 48, ancla="ms")
    R.linea([(X0, 146), (X0, fin)], 4)
    R.texto((X0, 130), "0", 48, ancla="ms")
    for i, (n, a, b, extra) in enumerate(DATOS):
        cy = Y0 + FILA * (i + 0.5)
        y0, y1 = cy - GROSOR / 2, cy + GROSOR / 2
        xa, xb = X0 + a * PPM, X0 + b * PPM
        R.texto((X0 - 24, cy + 1), n, 50, ancla="rm")
        if a:
            R.discontinua([(X0 + 7, cy), (xa - 3, cy)], 4, 9, 8, BLANCO)
        fx = xb
        if extra:
            fx = X0 + extra[0] * PPM
            rayado(R, xb, fx, y0, y1)
        r = 6 * R.K
        caja = [xa * R.K, y0 * R.K, xb * R.K, y1 * R.K]
        R.d.rounded_rectangle(caja, r, fill=(*NARANJA, 255), corners=(False, not extra, not extra, False))
        t = f"{a}–{b}" if a else str(b)
        R.texto((fx + 16, cy + 1), t, 54, peso="Bold", ancla="lm")
        if extra:
            R.texto((fx + 16 + R.ancho(t, 54, "Bold") + 18, cy + 2), f"{extra[0]} {extra[1]}", 46, ancla="lm")
    # leyenda en el hueco de arriba a la derecha
    lx, ly = 1080, Y0 + FILA * 1.5
    R.discontinua([(lx, ly), (lx + 84, ly)], 5, 11, 9, BLANCO)
    R.texto((lx + 104, ly + 1), "Zona muerta:", 48, ancla="lm")
    R.texto((lx + 104, ly + 51), "demasiado cerca", 48, ancla="lm")
    return R.fundir()


if __name__ == "__main__":
    S = pathlib.Path(sys.argv[1])
    f = S / "base-alcances.png"
    if "foto" in sys.argv or not f.exists():
        foto().save(f)
    im = rotular(Image.open(f))
    guardar(im, "alcances.jpg")
    pruebas(im, S, "alcances")
