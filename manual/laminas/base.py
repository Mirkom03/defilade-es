"""Motor de las láminas: relieve en metros -> foto aérea.

Nada está dibujado: cada cosa es altura (m) y color, y la luz la pone el sol (NO, bajo) con sombras
arrojadas y oclusión. x crece a la derecha, y hacia abajo; el enemigo siempre está arriba.
"""
import math
import pathlib

import cv2
import numpy as np
from numba import njit, prange
from PIL import Image, ImageDraw, ImageFilter, ImageFont

AQUI = pathlib.Path(__file__).parent
IMG = AQUI.parent / "img"
NARANJA = (255, 122, 26)
BLANCO = (255, 255, 255)
SOL_ELEV = 40.0


def lin(*rgb):
    c = np.array(rgb, np.float32) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(np.float32)


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)


def paso(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


ARENA = lin(214, 170, 112)
ARENA_CLARA = lin(232, 196, 142)
ARENA_OSCURA = lin(170, 121, 70)
TIERRA = lin(150, 109, 70)
TIERRA_HONDA = lin(104, 80, 56)
TABLA = lin(150, 122, 88)
SACO = lin(190, 164, 118)
HORMIGON = lin(168, 162, 150)
ACERO = lin(70, 62, 56)
VERDE = lin(128, 114, 80)
CHALECO = lin(74, 68, 50)
CASCO = lin(150, 136, 100)


@njit(parallel=True, fastmath=True, cache=True)
def _sombra(h, tan_el, paso_m, nmax, pen):
    H, W = h.shape
    out = np.ones((H, W), np.float32)
    for y in prange(H):
        for x in range(W):
            z = h[y, x]
            m = 1.0
            for k in range(1, nmax):
                yy, xx = y - k, x - k
                if yy < 0 or xx < 0:
                    break
                t = k * paso_m
                v = (z + t * tan_el - h[yy, xx]) / (pen * t + 0.012)
                if v < m:
                    m = v
                    if m <= -1:
                        break
            s = min(1.0, max(0.0, (m + 1) * 0.5))
            out[y, x] = s * s * (3 - 2 * s)
    return out


@njit(parallel=True, fastmath=True, cache=True)
def _oclusion(h, ppm, pasos):
    H, W = h.shape
    out = np.empty((H, W), np.float32)
    dy = np.array([-1, -1, 0, 1, 1, 1, 0, -1])
    dx = np.array([0, 1, 1, 1, 0, -1, -1, -1])
    for y in prange(H):
        for x in range(W):
            z = h[y, x]
            s = 0.0
            for i in range(8):
                m = 0.0
                largo = 1.41421356 if dx[i] and dy[i] else 1.0
                for k in pasos:
                    yy, xx = y + dy[i] * k, x + dx[i] * k
                    if yy < 0 or xx < 0 or yy >= H or xx >= W:
                        break
                    t = (h[yy, xx] - z) / (k * largo / ppm)
                    if t > m:
                        m = t
                s += 1 - m / math.sqrt(1 + m * m)
            out[y, x] = s / 8
    return out


@njit(parallel=True, fastmath=True, cache=True)
def _al_eje(ys, xs, P, S):
    """Para cada píxel: recorrido s y distancia lateral con signo al eje (polilínea) más cercano."""
    n = len(ys)
    s = np.empty(n, np.float32)
    v = np.empty(n, np.float32)
    for i in prange(n):
        mejor = 1e18
        for j in range(len(P) - 1):
            ax, ay = P[j]
            bx, by = P[j + 1]
            ux, uy = bx - ax, by - ay
            L2 = ux * ux + uy * uy
            if L2 == 0:
                continue
            t = min(1.0, max(0.0, ((xs[i] - ax) * ux + (ys[i] - ay) * uy) / L2))
            ex, ey = xs[i] - ax - t * ux, ys[i] - ay - t * uy
            d2 = ex * ex + ey * ey
            if d2 < mejor:
                mejor = d2
                L = math.sqrt(L2)
                s[i] = S[j] + t * L
                v[i] = math.copysign(math.sqrt(d2), ux * ey - uy * ex)
    return s, v


class Escena:
    def __init__(self, ancho, alto, ppm, semilla, ss=2, margen=3.0):
        """ancho/alto en píxeles finales; ppm = píxeles finales por metro; margen en metros."""
        self.ss, self.e = ss, ppm * ss
        self.m = int(round(margen * self.e))
        self.W, self.H = ancho * ss + 2 * self.m, alto * ss + 2 * self.m
        self.ancho, self.alto = ancho, alto
        self.rng = np.random.default_rng(semilla)
        self.h = np.zeros((self.H, self.W), np.float32)
        self.col = np.empty((self.H, self.W, 3), np.float32)
        self.col[:] = ARENA
        self.capas = {}
        self.umbra = None  # sombras proyectadas a mano sobre el suelo (vigas inclinadas)
        self.sin_sombra = set()

    # --- utilidades -------------------------------------------------------------------------
    def px(self, p):
        """metros (origen en la esquina de la foto) -> píxeles internos"""
        return np.asarray(p, np.float64) * self.e + self.m

    def malla(self):
        y, x = np.mgrid[0:self.H, 0:self.W].astype(np.float32)
        return (x - self.m) / self.e, (y - self.m) / self.e

    def ruido(self, l_max, l_min, beta=2.0):
        """Ruido de banda (longitudes de onda en metros), media 0 y desviación 1."""
        f = np.fft.rfft2(self.rng.standard_normal((self.H, self.W), np.float32))
        fy = np.fft.fftfreq(self.H)[:, None] * self.e
        fx = np.fft.rfftfreq(self.W)[None] * self.e
        r = np.hypot(fy, fx)
        r[0, 0] = 1
        a = r ** (-beta / 2) * np.exp(-(r * l_min) ** 2 * 0.5) * (1 - np.exp(-(r * l_max) ** 2 * 0.5))
        n = np.fft.irfft2(f * a, s=(self.H, self.W)).astype(np.float32)
        return (n - n.mean()) / n.std()

    def mascara(self, poligonos):
        """Unión de polígonos en metros -> máscara 0..1"""
        m = np.zeros((self.H, self.W), np.uint8)
        for p in poligonos:
            cv2.fillPoly(m, [np.round(self.px(p) * 16).astype(np.int32)], 255, cv2.LINE_AA, 4)
        return m

    def distancia(self, mask):
        """Distancia con signo al borde, en metros (negativa dentro)."""
        b = (mask > 127).astype(np.uint8)
        fuera = cv2.distanceTransform(1 - b, cv2.DIST_L2, cv2.DIST_MASK_PRECISE)
        dentro = cv2.distanceTransform(b, cv2.DIST_L2, cv2.DIST_MASK_PRECISE)
        return (fuera - dentro) / self.e

    def mezcla(self, peso, color):
        self.col += (np.asarray(color, np.float32) - self.col) * np.clip(peso, 0, 1)[..., None]

    # --- cosas en alto (cañón, fusil, alambre, copa de palmera): su sombra cae despegada ---------
    def capa(self, z):
        if z not in self.capas:
            self.capas[z] = [np.zeros((self.H, self.W), np.float32), np.zeros((self.H, self.W, 3), np.float32),
                             np.zeros((self.H, self.W), np.float32)]
        return self.capas[z]

    def tubo(self, z, p0, p1, r0, r1, color, tapa=0.0):
        """Cilindro (o cono) horizontal a la altura z."""
        a, col, alto = self.capa(z)
        p0, p1 = np.asarray(p0, float), np.asarray(p1, float)
        c, L = (p0 + p1) / 2, float(np.hypot(*(p1 - p0)))
        v = self.ventana(c, L / 2 + max(r0, r1) + 0.05)
        if v is None:
            return
        s, dx, dy = v
        f = (p1 - p0) / L
        u, w = dx * f[0] + dy * f[1], -dx * f[1] + dy * f[0]
        r = r0 + (r1 - r0) * np.clip(u / L + 0.5, 0, 1)
        dentro = np.clip((r - np.abs(w)) * self.e + 0.5, 0, 1) * np.clip((L / 2 + tapa - np.abs(u)) * self.e + 0.5, 0, 1)
        m = dentro > a[s] * 0.999
        alto[s] = np.where(m, np.sqrt(np.clip(r * r - w * w, 0, None)), alto[s])
        col[s] = np.where(m[..., None], np.asarray(color, np.float32), col[s])
        a[s] = np.maximum(a[s], dentro)

    def estela(self, punta, rumbo, largo, z=1.5, r=0.13):
        """Cohete en vuelo: ojiva, llama naranja y estela de humo que se ensancha hacia atrás."""
        punta, f = np.asarray(punta, float), np.array([math.cos(rumbo), math.sin(rumbo)])
        a, col, alto = self.capa(z)
        s, dx, dy = self.ventana(punta - f * largo / 2, largo / 2 + 0.6)
        u, w = -(dx * f[0] + dy * f[1]) + largo / 2, -dx * f[1] + dy * f[0]
        t = np.clip((u - 0.62) / (largo - 0.62), 0, 1)
        n = [cv2.GaussianBlur(self.rng.standard_normal(u.shape).astype(np.float32), (0, 0), k * self.e) for k in (0.035, 0.09, 0.3)]
        n = [q / q.std() for q in n]
        ancho = r * (0.55 + 1.3 * t ** 0.6)
        w = w + 0.05 * n[2] * t
        q = np.abs(w) / ancho + 0.20 * n[1] + 0.10 * n[0]
        humo = paso(1.25, 0.35, q) * (u > 0.6) * (1 - t) ** 0.55 * paso(0, 0.04, t) * paso(1.0, 0.82, t)
        m = humo > a[s]
        a[s] = np.where(m, humo, a[s])
        col[s] = np.where(m[..., None], lin(236, 230, 220) * 1.25, col[s])
        alto[s] = np.where(m, ancho * np.sqrt(np.clip(1 - q * q, 0, 1)) * 0.6 + 0.012 * n[1], alto[s])
        self.tubo(z, punta - f * 0.84, punta - f * 0.55, 0.018, 0.075, np.array([3.2, 0.95, 0.12]))
        self.tubo(z, punta - f * 0.58, punta - f * 0.3, 0.038, 0.038, lin(60, 62, 46))
        self.tubo(z, punta - f * 0.3, punta - f * 0.18, 0.045, 0.085, lin(84, 86, 58))
        self.tubo(z, punta - f * 0.18, punta, 0.085, 0.012, lin(84, 86, 58))

    def viga(self, p0, z0, p1, z1, r, color, capa=1.47):
        """Viga inclinada de (p0, z0) a (p1, z1) con su sombra exacta en el suelo."""
        p0, p1 = np.asarray(p0, float), np.asarray(p1, float)
        if self.umbra is None:
            self.umbra = np.zeros((self.H, self.W), np.float32)
        k = np.array([1, 1]) / math.sqrt(2) / math.tan(math.radians(SOL_ELEV))
        m = self.mascara([banda(np.array([p0 + k * z0, p1 + k * z1]), 2 * r)])
        self.umbra = np.maximum(self.umbra, m.astype(np.float32) / 255)
        self.sin_sombra.add(capa)
        for i in range(8):
            a, b = p0 + (p1 - p0) * i / 8, p0 + (p1 - p0) * (i + 1.08) / 8
            self.tubo(capa, a, b, r, r, np.asarray(color) * (0.62 + 0.62 * (z0 + (z1 - z0) * (i + 0.5) / 8) / max(z0, z1)))

    # --- suelo ------------------------------------------------------------------------------
    def suelo(self, ondas=1.0, relieve=1.0, matas=6, piedras=1.0):
        g, m, f = self.ruido(60, 5, 3), self.ruido(5, 0.6, 2.2), self.ruido(0.7, 0.04, 1.0)
        self.h += relieve * 0.22 * g + 0.035 * m + 0.005 * f
        x, y = self.malla()
        w1, w2 = self.ruido(9, 1.2, 2.5), self.ruido(12, 3, 2)
        fase = (x * 0.42 + y * 0.91) / 0.46 + 0.55 * w1 + 0.12 * m
        onda = np.sin(2 * np.pi * fase)
        self.h += ondas * 0.013 * (onda + 0.35 * np.sin(4 * np.pi * fase + 1)) * paso(-0.6, 0.9, w2)
        t = 0.5 * self.ruido(16, 1.5, 2) + 0.35 * m + 0.25 * f
        self.mezcla(paso(-0.2, 1.7, t) * 0.55, ARENA_CLARA)
        self.mezcla(paso(-0.1, 1.9, -t) * 0.55, ARENA_OSCURA)
        self.col *= (1 + 0.05 * f)[..., None]
        area = self.W * self.H / self.e ** 2
        for _ in range(int(area * 0.55 * piedras)):
            r = 0.025 + 0.05 * self.rng.random() ** 3 + (0.12 * self.rng.random() if self.rng.random() < 0.04 else 0)
            self.bulto(self.azar(), r, r * self.rng.uniform(0.7, 1), r * 0.9,
                       lin(*(np.array([176, 150, 116]) * self.rng.uniform(0.75, 1.1))))
        for _ in range(matas):
            self.mata(self.azar(), self.rng.uniform(0.25, 0.6))

    def azar(self):
        return self.rng.uniform([-1, -1], [self.ancho * self.ss / self.e + 1, self.alto * self.ss / self.e + 1])

    def ventana(self, c, r):
        cx, cy = self.px(c)
        R = int(r * self.e) + 2
        x0, x1 = max(0, int(cx) - R), min(self.W, int(cx) + R + 1)
        y0, y1 = max(0, int(cy) - R), min(self.H, int(cy) + R + 1)
        if x0 >= x1 or y0 >= y1:
            return None
        y, x = np.mgrid[y0:y1, x0:x1].astype(np.float32)
        return (slice(y0, y1), slice(x0, x1)), (x - cx) / self.e, (y - cy) / self.e

    def bulto(self, c, a, b, alto, color, giro=None, n=2.0, base=None, matiz=0.0, sumar=True):
        """Superelipse a×b (semiejes, m). n=2 huevo, n=5 caja redondeada."""
        v = self.ventana(c, max(a, b) * 1.45)
        if v is None:
            return
        s, dx, dy = v
        g = self.rng.uniform(0, math.pi) if giro is None else giro
        u, w = (dx * math.cos(g) + dy * math.sin(g)) / a, (-dx * math.sin(g) + dy * math.cos(g)) / b
        q = np.abs(u) ** n + np.abs(w) ** n
        dentro = q < 1
        if not dentro.any():
            return
        z = np.zeros_like(q)
        z[dentro] = (1 - q[dentro]) ** (1 / max(n, 2.0)) * alto
        z0 = float(self.h[s][dentro].mean()) if base is None else base
        viejo = self.h[s]
        nuevo = np.where(dentro, np.maximum(viejo, z0 + z) if sumar else z0 + z, viejo)
        k = (paso(1.0, 0.8, q) * (nuevo > viejo - 1e-4))[..., None]
        self.h[s] = nuevo
        color = np.asarray(color, np.float32) * (1 + matiz * self.rng.uniform(-1, 1))
        self.col[s] += (color - self.col[s]) * k

    def mata(self, c, r):
        for _ in range(int(26 * r / 0.4)):
            a, d = self.rng.uniform(0, 2 * math.pi), r * self.rng.random() ** 0.6
            self.bulto((c[0] + d * math.cos(a), c[1] + d * math.sin(a)), 0.13, 0.035, self.rng.uniform(0.15, 0.42),
                       lin(*(np.array([112, 108, 62]) * self.rng.uniform(0.55, 1.1))), giro=a)

    def rodada(self, pts, via=1.9, ancho=0.34, hondo=0.05, tacos=0.24, fuerza=0.55):
        """Dos huellas paralelas de vehículo a lo largo de una curva."""
        P = curva(pts, 0.4)
        for lado in (-1, 1):
            Q = paralela(P, lado * via / 2)
            m = np.zeros((self.H, self.W), np.uint8)
            cv2.polylines(m, [np.round(self.px(Q) * 16).astype(np.int32)], False, 255, max(1, int(ancho * 2.4 * self.e)),
                          cv2.LINE_8, 4)
            ys, xs = np.nonzero(m)
            if not len(ys):
                continue
            s, v = self.al_eje(ys, xs, Q)
            q = np.abs(v) / (ancho / 2)
            dentro = paso(1.15, 0.85, q)
            taco = 0.5 + 0.5 * np.sin(2 * np.pi * (s / tacos + 0.6 * np.abs(v) / ancho))
            self.h[ys, xs] += -hondo * dentro * (0.6 + 0.4 * taco) + 0.55 * hondo * np.exp(-((q - 1.35) / 0.3) ** 2)
            k = (fuerza * dentro * (0.55 + 0.45 * taco))[:, None]
            self.col[ys, xs] += (ARENA_OSCURA * 0.72 - self.col[ys, xs]) * k

    def al_eje(self, ys, xs, P):
        P = np.asarray(P, np.float64)
        S = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(P, axis=0).T))])
        return _al_eje((ys - self.m) / self.e, (xs - self.m) / self.e, P, S)

    def crater(self, c, r, hondo=None, quemado=0.75):
        hondo = r * 0.42 if hondo is None else hondo
        v = self.ventana(c, r * 3.6)
        if v is None:
            return
        s, dx, dy = v
        d, a = np.hypot(dx, dy) / r, np.arctan2(dy, dx)
        f = self.rng.uniform(0, 6.28, 6)
        irregular = sum(np.sin(a * k + f[i]) / (k + 2) for i, k in enumerate((2, 3, 5, 7, 11, 17)))
        d = d * (1 + 0.16 * irregular)
        rayos = sum(np.sin(a * k + f[i] * 2) for i, k in enumerate((9, 14, 23, 31))) / 4
        self.h[s] += -hondo * np.clip(1 - d ** 2, 0, None) ** 0.9 + 0.34 * hondo * np.exp(-((d - 1.12) / 0.26) ** 2) * (1 + 0.5 * irregular)
        terrones = np.exp(-((d - 1.3) / 0.8) ** 2) * self.rng.standard_normal(d.shape).astype(np.float32)
        self.h[s] += 0.02 * hondo * cv2.GaussianBlur(terrones.astype(np.float32), (0, 0), 1.6) * 6
        k = np.clip(quemado * np.exp(-(d / 0.95) ** 2) + quemado * 0.8 * np.exp(-(d / 1.9) ** 2) * paso(0.7, 1.3, d) * paso(-0.7, 0.9, rayos), 0, 0.92)[..., None]
        self.col[s] += (lin(66, 50, 38) - self.col[s]) * k
        for _ in range(int(30 * r)):
            t, q = self.rng.uniform(0, 6.28), r * self.rng.uniform(1.1, 2.8)
            z = self.rng.uniform(0.03, 0.1) * min(1.4, r)
            self.bulto((c[0] + q * math.cos(t), c[1] + q * math.sin(t)), z, z * 0.8, z, TIERRA * 0.9, matiz=0.2)

    # --- trench -----------------------------------------------------------------------------
    def zanja(self, poligonos, eje, ancho, hondo=1.3, frente=0.62, espalda=0.36, redonda=False, tablas=True, temblor=1.0):
        """Talla la trench. `eje`: lista de polilíneas (para las tablas). Devuelve la distancia con signo al borde."""
        d = self.distancia(self.mascara(poligonos))
        d += temblor * (0.055 * self.ruido(2.4, 0.5, 2) + 0.018 * self.ruido(0.5, 0.12, 1.5))
        gy = cv2.Sobel(cv2.GaussianBlur(d, (0, 0), 0.12 * self.e), cv2.CV_32F, 0, 1, ksize=3)
        gx = cv2.Sobel(cv2.GaussianBlur(d, (0, 0), 0.12 * self.e), cv2.CV_32F, 1, 0, ksize=3)
        arriba = -gy / (np.hypot(gx, gy) + 1e-6)
        k = np.ones_like(d) if redonda else paso(-0.35, 0.45, arriba)
        if redonda:  # ring: el talud grueso, hacia fuera
            cx, cy = np.mean(eje[0], axis=0)
            x, y = self.malla()
            k = paso(-0.2, 0.2, (gx * (x - cx) + gy * (y - cy)))
        t = np.clip(d, 0, None)
        q = t / 0.42
        grumo = np.clip(0.85 + 0.21 * self.ruido(1.6, 0.35, 2), 0.4, 1.45)
        talud = (espalda + (frente - espalda) * k) * q * np.exp(1 - q) * grumo
        terron = self.ruido(0.35, 0.05, 1.2)
        fuera = np.exp(-(t / 1.15) ** 2) * paso(0, 0.12, t)
        self.h = np.where(d > 0, self.h * (1 - 0.6 * np.exp(-(t / 0.8) ** 2)) + talud + 0.028 * terron * fuera, self.h)
        labio = self.h.copy()
        self.mezcla(0.88 * np.exp(-(t / 0.95) ** 2) * (d > 0) * np.clip(0.8 + 0.2 * terron, 0, 1), TIERRA * 1.12)
        self.mezcla(0.4 * np.exp(-((t - 0.45) / 0.3) ** 2) * (d > 0), ARENA_CLARA)
        dentro = d < 0
        bajada = paso(0.0, 0.2, -d)
        suelo = -hondo + 0.03 * self.ruido(0.8, 0.15, 1.5)
        self.h = np.where(dentro, labio * 0 + 0.10 * (1 - bajada) + suelo * bajada, self.h)
        self.mezcla(dentro * 1.0, TIERRA_HONDA)
        ys, xs = np.nonzero(d < -0.02)
        if tablas and len(ys):
            s = np.full(len(ys), 0, np.float32)
            v = np.full(len(ys), 1e9, np.float32)
            an = np.full(len(ys), 0, np.float32)
            for e, a1 in zip(eje, ancho if isinstance(ancho, (list, tuple)) else [ancho] * len(eje)):
                s1, v1 = self.al_eje(ys, xs, e)
                m = np.abs(v1) < np.abs(v)
                s[m], v[m], an[m] = s1[m], v1[m], a1
            b = 0.235
            i = np.floor(s / b).astype(int)
            r = np.random.default_rng(7).random(4096)
            tono, falta = r[i % 4096], r[(i * 31 + 5) % 4096] < 0.10
            torcida = (r[(i * 17) % 4096] - 0.5) * 0.16
            junta = np.abs(s / b - i - 0.5) * 2
            ok = (np.abs(v + torcida) < an / 2 - 0.27) & (junta < 0.84) & ~falta
            self.h[ys[ok], xs[ok]] = -hondo + 0.09
            veta = 0.8 + 0.42 * tono[ok] + 0.05 * np.sin(v[ok] * 60 + tono[ok] * 50)
            self.col[ys[ok], xs[ok]] = TABLA * veta[:, None]
        return d

    def techo(self, c, a, b, giro=0.0, alto=0.5, tapado=0.5):
        """Techo de troncos con tierra echada por los bordes (DUGOUT, BUNKER): a×b metros."""
        s, dx, dy = self.ventana(c, max(a, b) * 0.75 + 1.6)
        u, w = dx * math.cos(giro) + dy * math.sin(giro), -dx * math.sin(giro) + dy * math.cos(giro)
        r1, r2, r3 = [cv2.GaussianBlur(self.rng.standard_normal(u.shape).astype(np.float32), (0, 0), k * self.e) for k in (0.30, 0.022, 0.06)]
        r1, r2, r3 = r1 / r1.std(), r2 / r2.std(), r3 / r3.std()
        d = np.maximum(np.abs(u) - a / 2, np.abs(w) - b / 2)
        t = np.clip(d + 0.16 * r1 + 0.05 * r3, 0, None)
        cae = np.exp(-(t / 0.55) ** 2)
        falda = (alto + 0.17) * cae + (0.04 * r3 + 0.022 * r2) * np.exp(-(t / 0.9) ** 2)
        suelto = (TIERRA * 0.75 + ARENA_CLARA * 0.42) * (1 + 0.09 * r2 + 0.06 * r3)[..., None]
        fuera = d >= 0
        self.h[s] = np.where(fuera, self.h[s] * (1 - cae) + falda, self.h[s])
        self.col[s] += (suelto - self.col[s]) * (0.95 * np.exp(-(t / 0.8) ** 2) * fuera)[..., None]
        paso_t = 0.23
        i = np.floor(u / paso_t)
        q = (u / paso_t - i - 0.5) * 2
        azar = np.random.default_rng(3).random(256)
        ii = (i.astype(int) + 128) % 256
        tronco = np.sqrt(np.clip(1 - q * q, 0, 1)) * paso_t / 2 + 0.05 * (azar[(ii * 5) % 256] - 0.5)
        dentro = d < 0
        self.h[s] = np.where(dentro, alto + tronco, self.h[s])
        veta = (0.48 + 0.72 * azar[(ii * 7) % 256] + 0.07 * r2 + 0.05 * np.sin(w * 9 + 6 * azar[ii]))[..., None]
        self.col[s] = np.where(dentro[..., None], lin(140, 114, 82) * veta, self.col[s])
        # la tierra entra desde los bordes y se cuela entre los troncos
        hondo = -d + 0.20 * r1 + 0.09 * r3
        capa = paso(tapado + 0.12, tapado - 0.22, hondo) * dentro
        z = alto + 0.02 + 0.17 * np.clip(capa, 0, 1) + 0.04 * r3 + 0.022 * r2
        self.h[s] = np.where(capa > 0.02, np.maximum(self.h[s], z), self.h[s])
        k = np.clip(paso(-0.02, 0.05, z - alto - tronco) * (capa > 0.02) + 0.35 * paso(0.55, 1.0, np.abs(q)) * dentro, 0, 1)
        self.col[s] += (suelto - self.col[s]) * (k * 0.95)[..., None]

    def postes(self, lineas, cada=1.25):
        for P in lineas:
            for p, _ in a_paso(P, cada):
                self.bulto(p, 0.055, 0.055, 0.22, TABLA * 1.15, n=6, giro=0.3, base=0.08)

    def sacos(self, linea, largo=0.52, fondo=0.27, alto=0.19, capas=1, hueco=0.04, color=SACO):
        """Fila de sacos terreros a lo largo de una línea (metros)."""
        for c in range(capas):
            for i, (p, a) in enumerate(a_paso(linea, largo * 0.98, desfase=0.5 * largo * (c % 2))):
                if self.rng.random() < hueco:
                    continue
                q = p + self.rng.normal(0, 0.018, 2)
                z = float(self.h[tuple(np.clip(self.px(q)[::-1].astype(int), 0, [self.H - 1, self.W - 1]))])
                self.bulto(q, largo * 0.5, fondo * 0.5, alto * (1 if c == 0 else 0.95), color, giro=a + self.rng.normal(0, 0.07), n=3.4,
                           base=z if c == 0 else z - 0.02, matiz=0.13)

    # --- hombre visto desde arriba ----------------------------------------------------------
    def hombre(self, p, mira=-math.pi / 2, base=0.0, tumbado=False, uniforme=VERDE):
        """mira: ángulo hacia donde apunta (-pi/2 = arriba)."""
        f = np.array([math.cos(mira), math.sin(mira)])
        l = np.array([-f[1], f[0]])
        p = np.asarray(p, float)
        def pieza(q, a, b, z, col, n=2.0, g=mira):
            gr = min(a, b) * (0.95 if n < 3 else 0.5)
            self.bulto(q, a, b, gr, col, giro=g, n=n, base=base + z - gr, matiz=0.06)
        if tumbado:
            for lado in (-1, 1):
                pieza(p - f * 0.75 + l * lado * 0.13, 0.42, 0.075, 0.16, uniforme * 0.8, g=mira + lado * 0.16)
                pieza(p - f * 1.12 + l * lado * 0.2, 0.12, 0.06, 0.17, lin(48, 40, 32), g=mira + lado * 0.16)
            pieza(p - f * 0.22, 0.33, 0.2, 0.28, uniforme, 2.6)
            pieza(p - f * 0.2, 0.2, 0.15, 0.36, CHALECO, 4)
            pieza(p + f * 0.3 + l * 0.02, 0.45, 0.03, 0.3, lin(30, 28, 26), 6)
            for lado in (-1, 1):
                pieza(p + f * 0.18 + l * lado * 0.17, 0.17, 0.055, 0.24, uniforme, g=mira - lado * 0.6)
            pieza(p + f * 0.12, 0.14, 0.125, 0.4, CASCO)
            return
        g = p + l * 0.09
        self.tubo(round(base + 1.38, 2), g - f * 0.02, g + f * 0.9, 0.032, 0.018, lin(34, 32, 30))
        for lado, q in ((-1, 0.55), (1, 0.2)):
            pieza(p + f * 0.18 + l * lado * 0.15, 0.2, 0.06, 1.3, uniforme * 1.05, g=mira - lado * q)
        pieza(p, 0.14, 0.255, 1.42, uniforme, 2.4)
        pieza(p, 0.15, 0.17, 1.46, CHALECO, 3.5)
        pieza(p - f * 0.2, 0.11, 0.17, 1.42, CHALECO * 0.8, 4)
        pieza(p + f * 0.04, 0.138, 0.122, 1.74, CASCO)

    # --- luz --------------------------------------------------------------------------------
    def foto(self, exposicion=1.0, sol=1.0, cielo=1.0, contraste=1.0, desenfoque=0.55, saturacion=1.0, vineta=0.20):
        self.h = self.h.astype(np.float32)
        h, e = self.h, self.e
        tan_el = math.tan(math.radians(SOL_ELEV))
        gy, gx = np.gradient(h, 1 / e)
        n = 1 / np.sqrt(1 + gx * gx + gy * gy)
        ce, se = math.cos(math.radians(SOL_ELEV)), math.sin(math.radians(SOL_ELEV))
        luz = np.clip((gx * ce * math.sqrt(.5) + gy * ce * math.sqrt(.5) + se) * n, 0, None)
        alto = float(h.max() - h.min())
        nmax = min(int(alto / tan_el * e / math.sqrt(2)) + 2, max(self.H, self.W))
        s = _sombra(h, tan_el, math.sqrt(2) / e, nmax, 0.045)
        yy, xx = np.mgrid[0:self.H, 0:self.W].astype(np.float32)
        if self.umbra is not None:
            s = s * (1 - 0.95 * cv2.GaussianBlur(self.umbra, (0, 0), 0.012 * e + 0.4))
        for z, (a, _, _) in self.capas.items():
            if z in self.sin_sombra:
                continue
            t = np.clip(z - h, 0, None) / tan_el * e / math.sqrt(2)
            borde = cv2.GaussianBlur(a, (0, 0), max(0.4, 0.007 * z / tan_el * e))
            s = s * (1 - 0.97 * cv2.remap(borde, (xx - t).astype(np.float32), (yy - t).astype(np.float32), cv2.INTER_LINEAR) * (z > h))
        pasos = np.unique(np.round(np.geomspace(1, max(4, 3.2 * e), 16)).astype(np.int64))
        ao = _oclusion(h, e, pasos)
        sol_c = np.array([1.0, 0.90, 0.72], np.float32) * 2.5 * sol
        cielo_c = np.array([0.64, 0.70, 0.84], np.float32) * 0.95 * cielo
        rebote = np.array([0.50, 0.36, 0.22], np.float32) * 0.34
        L = (luz * s)[..., None] * sol_c + (ao ** 1.1)[..., None] * cielo_c + (1 - ao)[..., None] * rebote * 1.1
        c = self.col * L * 0.40 * exposicion
        for z, (a, col, alto) in sorted(self.capas.items()):
            gy, gx = np.gradient(alto, 1 / e)
            n = 1 / np.sqrt(1 + gx * gx + gy * gy)
            l = np.clip((gx * ce * math.sqrt(.5) + gy * ce * math.sqrt(.5) + se) * n, 0, None)
            Lc = l[..., None] * sol_c + (0.35 + 0.6 * n)[..., None] * cielo_c
            c += (col * Lc * 0.40 * exposicion - c) * a[..., None]
        self.ao, self.som = ao, s
        m, ss = self.m, self.ss
        c = c[m:self.H - m, m:self.W - m]
        c = cv2.resize(c, (self.ancho, self.alto), interpolation=cv2.INTER_AREA)
        return revelar(c, self.rng, contraste, desenfoque, saturacion, vineta=vineta)


def revelar(c, rng, contraste=1.0, desenfoque=0.55, saturacion=1.0, grano=0.021, vineta=0.20):
    """Lente + película: halo, curva, viñeta y grano. Entra luz lineal, sale sRGB 0..1."""
    H, W = c.shape[:2]
    c = c * np.array([1.06, 0.98, 0.88], np.float32)  # película cálida, como la arena del juego
    halo = cv2.GaussianBlur(np.clip(c - 0.62, 0, None), (0, 0), W / 160)
    c = cv2.GaussianBlur(c, (0, 0), desenfoque) + 0.5 * halo
    a, b, cc, d, e = 2.51, 0.03, 2.43, 0.59, 0.14
    c = np.clip(c * (a * c + b) / (c * (cc * c + d) + e), 0, 1)
    g = c.mean(axis=2, keepdims=True)
    c = np.clip(g + (c - g) * 0.86 * saturacion, 0, 1)
    c = srgb(c).astype(np.float32)
    c = np.clip(0.5 + (c - 0.5) * 1.06 * contraste, 0, 1)
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    r = np.hypot((x / W - 0.5) * 1.1, (y / H - 0.5) * 1.1)
    c *= (1 - vineta * paso(0.35, 0.8, r))[..., None]
    n = cv2.GaussianBlur(rng.standard_normal((H, W)).astype(np.float32), (0, 0), 0.8)
    n = n / n.std() * 0.8 + 0.3 * rng.standard_normal((H, W)).astype(np.float32)
    lum = c.mean(axis=2)
    return np.clip(c + (n * grano * (1.25 - 0.7 * lum))[..., None], 0, 1)


# --- geometría en metros --------------------------------------------------------------------
def curva(pts, paso_m=0.25):
    """Catmull-Rom por los puntos, muestreada."""
    P = np.asarray(pts, float)
    P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    sal = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1:i + 3]
        n = max(2, int(np.hypot(*(p2 - p1)) / paso_m))
        t = np.linspace(0, 1, n, endpoint=False)[:, None]
        sal.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t ** 2 + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
    return np.vstack(sal + [P[-2][None]])


def paralela(P, d):
    """Desplaza una polilínea d metros a su derecha, con inglete en los quiebros."""
    P = np.asarray(P, float)
    t = np.diff(P, axis=0)
    t /= np.hypot(*t.T)[:, None] + 1e-12
    n = np.stack([-t[:, 1], t[:, 0]], 1)
    a = np.vstack([n[:1], n])
    b = np.vstack([n, n[-1:]])
    m = a + b
    m /= np.hypot(*m.T)[:, None] + 1e-12
    k = np.clip((m * b).sum(1), 0.35, 1)
    return P + m * (d / k)[:, None]


def banda(P, ancho):
    """Polígono de una trench de ancho fijo alrededor de su eje, con esquinas vivas."""
    return np.vstack([paralela(P, -ancho / 2), paralela(P, ancho / 2)[::-1]])


def a_paso(P, cada, desfase=0.0):
    """Puntos cada `cada` metros con el ángulo de la línea."""
    P = np.asarray(P, float)
    d = np.diff(P, axis=0)
    L = np.hypot(*d.T)
    S = np.concatenate([[0], np.cumsum(L)])
    for s in np.arange(desfase + cada / 2, S[-1], cada):
        j = min(np.searchsorted(S, s, "right") - 1, len(L) - 1)
        yield P[j] + d[j] * (s - S[j]) / (L[j] + 1e-12), math.atan2(d[j][1], d[j][0])


# --- rótulos --------------------------------------------------------------------------------
def fuente(px, peso="SemiBold"):
    return ImageFont.truetype(str(AQUI / "fuentes" / f"BarlowCondensed-{peso}.ttf"), px)


def a_pil(c):
    return Image.fromarray((np.clip(c, 0, 1) * 255 + 0.5).astype(np.uint8), "RGB")


class Rotulo:
    """Capa de rótulos y trazos a triple resolución, con sombra suave. Se funde al final."""
    K = 3

    def __init__(self, im):
        self.im = im.convert("RGB")
        self.capa = Image.new("RGBA", (im.width * self.K, im.height * self.K), (255, 255, 255, 0))
        self.d = ImageDraw.Draw(self.capa)

    def _e(self, pts):
        return [(float(x) * self.K, float(y) * self.K) for x, y in pts]

    def texto(self, xy, t, px, color=BLANCO, peso="SemiBold", ancla="la", alfa=255):
        self.d.text(self._e([xy])[0], t, font=fuente(px * self.K, peso), fill=(*color, alfa), anchor=ancla)

    def ancho(self, t, px, peso="SemiBold"):
        return self.d.textlength(t, font=fuente(px * self.K, peso)) / self.K

    def linea(self, pts, ancho=2, color=BLANCO, alfa=255):
        self.d.line(self._e(pts), fill=(*color, alfa), width=round(ancho * self.K), joint="curve")

    def poligono(self, pts, color=NARANJA, alfa=255):
        self.d.polygon(self._e(pts), fill=(*color, alfa))

    def circulo(self, c, r, color=NARANJA, alfa=255, borde=None):
        (x, y), r = self._e([c])[0], r * self.K
        self.d.ellipse([x - r, y - r, x + r, y + r], fill=None if borde else (*color, alfa),
                       outline=(*color, alfa) if borde else None, width=round((borde or 0) * self.K))

    def flecha(self, a, b, ancho=5, punta=17, color=NARANJA, alfa=255):
        a, b = np.asarray(a, float), np.asarray(b, float)
        f = (b - a) / np.hypot(*(b - a))
        n = np.array([-f[1], f[0]])
        self.linea([a, b - f * punta * 0.8], ancho, color, alfa)
        self.poligono([b, b - f * punta * 1.15 + n * punta * 0.62, b - f * punta * 1.15 - n * punta * 0.62], color, alfa)

    def discontinua(self, pts, ancho=4, raya=14, hueco=9, color=NARANJA, alfa=255):
        P = np.asarray(pts, float)
        S = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(P, axis=0).T))])
        for s0 in np.arange(0, S[-1], raya + hueco):
            q = np.linspace(s0, min(s0 + raya, S[-1]), 6)
            self.linea(np.stack([np.interp(q, S, P[:, 0]), np.interp(q, S, P[:, 1])], 1), ancho, color, alfa)

    def fundir(self, sombra=0.75, radio=7, dy=2):
        capa = self.capa.resize(self.im.size, Image.LANCZOS)
        a = capa.getchannel("A")
        s = np.asarray(a.filter(ImageFilter.GaussianBlur(radio)), np.float32) * 1.5
        s = s + np.asarray(a.filter(ImageFilter.GaussianBlur(radio / 3.5)), np.float32) * 0.8
        k = np.clip(s, 0, 255) / 255 * sombra
        k = np.vstack([np.zeros((dy, k.shape[1]), np.float32), k[:-dy]])[..., None]
        base = np.asarray(self.im, np.float32) * (1 - k) + np.array([20, 13, 8], np.float32) * k
        im = Image.fromarray(base.astype(np.uint8), "RGB")
        im.paste(capa, (0, 0), capa)
        return im


def mancha(im, cajas, k=0.5, difuso=46):
    """Sombra amplia y suave bajo los rótulos que van sobre arena clara."""
    m = np.zeros((im.height, im.width), np.float32)
    for x0, y0, x1, y1 in cajas:
        m[max(0, int(y0)):int(y1), max(0, int(x0)):int(x1)] = 1
    p = 3 * difuso
    m = cv2.GaussianBlur(cv2.copyMakeBorder(m, p, p, p, p, cv2.BORDER_REPLICATE), (0, 0), difuso)[p:-p, p:-p]
    return oscurecer(im, k * np.clip(m * 1.25, 0, 1))


def oscurecer(im, k):
    """Funde a tierra oscura donde k > 0 (k: alto×ancho, 0..1), para que se lea lo blanco."""
    a = np.asarray(im, np.float32)
    k = np.broadcast_to(k, a.shape[:2])[..., None]
    return Image.fromarray((a * (1 - k) + np.array([24, 16, 10], np.float32) * k).astype(np.uint8), "RGB")


def guardar(im, nombre, tope=1_450_000):
    IMG.mkdir(parents=True, exist_ok=True)
    for q in (93, 91, 89, 87, 85, 82, 78):
        im.save(IMG / nombre, quality=q, subsampling=0 if q > 88 else 2, optimize=True, progressive=True)
        if (IMG / nombre).stat().st_size < tope:
            break
    print(nombre, im.size, q, (IMG / nombre).stat().st_size)


def pruebas(im, carpeta, nombre):
    """Copias a 550 y 350 px de ancho (como se ven en Discord), una al lado de otra."""
    c = pathlib.Path(carpeta)
    a, b = [im.resize((w, round(im.height * w / im.width)), Image.LANCZOS) for w in (550, 350)]
    h = Image.new("RGB", (920, a.height), (49, 51, 56))
    h.paste(a, (0, 0)); h.paste(b, (570, 0))
    h.save(c / f"{nombre}-peq.png")
