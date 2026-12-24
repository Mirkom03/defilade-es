"""Un tanque como campo de alturas (m), visto desde arriba. u = hacia delante, v = a su derecha."""
import math

import cv2
import numpy as np

from base import lin

GOMA = lin(50, 45, 40)
HIERRO = lin(48, 45, 42)
NEGRO = lin(24, 23, 22)
LONA = lin(122, 108, 74)


def rect(U, V, u0, u1, v0, v1):
    return np.maximum(np.abs(U - (u0 + u1) / 2) - abs(u1 - u0) / 2, np.abs(V - (v0 + v1) / 2) - abs(v1 - v0) / 2)


def circ(U, V, u, v, r):
    return np.hypot(U - u, V - v) - r


def conv(U, V, pts):
    P = np.asarray(pts, float)
    c = P.mean(0)
    d = np.full(U.shape, -1e9, np.float32)
    for a, b in zip(P, np.roll(P, -1, 0)):
        n = np.array([b[1] - a[1], a[0] - b[0]]) / np.hypot(*(b - a))
        if n @ (c - a) > 0:
            n = -n
        d = np.maximum(d, (U - a[0]) * n[0] + (V - a[1]) * n[1])
    return d


def tanque(E, centro, rumbo, torreta=0.0, base=0.0, pintura=(82, 84, 60), polvo=0.2):
    s, dx, dy = E.ventana(centro, 5.2)
    f, r = (math.cos(rumbo), math.sin(rumbo)), (-math.sin(rumbo), math.cos(rumbo))
    U, V = dx * f[0] + dy * f[1], dx * r[0] + dy * r[1]
    e = E.e
    Z = np.full(U.shape, -9.0, np.float32)
    C = np.zeros(U.shape + (3,), np.float32)

    def ruido(l):
        n = cv2.GaussianBlur(E.rng.standard_normal(U.shape).astype(np.float32), (0, 0), max(0.5, l * e))
        return n / n.std()

    n1, n2 = ruido(0.34), ruido(0.05)
    P = np.empty_like(C)
    P[:] = lin(*pintura)
    P += (lin(66, 56, 44) - P) * np.clip((n1 - 0.6) * 5, 0, 1)[..., None] * 0.75
    P += (lin(48, 50, 42) - P) * np.clip((-n1 - 0.75) * 5, 0, 1)[..., None] * 0.75
    P *= (1 + 0.05 * n2)[..., None]

    def pon(d, z, col=None, bisel=0.02, tono=1.0):
        zz = z - bisel * (1 - np.clip(-d / bisel, 0, 1)) ** 2
        m = (d < 0) & (zz > Z)
        Z[m] = np.broadcast_to(zz, Z.shape)[m]
        C[m] = (P if col is None else np.broadcast_to(np.asarray(col, np.float32), C.shape))[m] * tono

    def hendidura(d, hondo=0.02, ancho=0.012, col=NEGRO, k=0.75):
        """Junta: línea hundida donde |d| < ancho."""
        q = np.clip(1 - np.abs(d) / ancho, 0, 1)
        q = q * (Z > -5)
        Z[...] -= hondo * q
        C[...] += (col - C) * (q * k)[..., None]

    def rejilla(d, z, eje, paso=0.055):
        q = 0.5 + 0.5 * np.sin(2 * np.pi * eje / paso)
        m = d < 0
        Z[m] = (z - 0.05 + 0.05 * q)[m]
        C[m] = (NEGRO + (HIERRO * 1.5 - NEGRO) * (q ** 2)[..., None])[m]

    # orugas y rodadura
    for l in (-1, 1):
        d = rect(U, V, -3.78, 3.72, l * 1.12, l * 1.76)
        caida = np.clip((np.abs(U + 0.03) - 3.05) / 0.7, 0, 1) ** 2 * 0.62
        esl = 0.5 + 0.5 * np.sin(2 * np.pi * U / 0.165)
        z = 1.06 - caida + 0.035 * np.clip(esl * 1.6 - 0.3, 0, 1) - 0.03 * (np.abs(V - l * 1.44) < 0.03)
        pon(d, z.astype(np.float32), GOMA, 0.03)
        m = (d < 0) & (esl < 0.28)
        C[m] = NEGRO
        for u in (3.38, -3.45):  # rueda tensora / tractora asomando
            pon(rect(U, V, u - 0.2, u + 0.2, l * 1.02, l * 1.12), 0.95, HIERRO, 0.05)
    # casco: glacis, techo, trasera
    ancho = rect(U, V, -3.62, 3.58, -1.12, 1.12)
    z = np.where(U > 2.05, 1.70 - (U - 2.05) * 0.42, 1.70).astype(np.float32)
    pon(ancho, z, bisel=0.05)
    for l in (-1, 1):  # aletas sobre las orugas
        pon(rect(U, V, -3.55, 3.05, l * 1.08, l * 1.78), np.where(U > 2.35, 1.62 - (U - 2.35) * 0.35, 1.62).astype(np.float32), bisel=0.03, tono=0.97)
        for i in range(3):
            pon(rect(U, V, 0.86 + i * 0.8, 1.62 + i * 0.8, l * 1.76, l * 1.95), 1.5 - 0.03 * i, bisel=0.03, tono=1.03)
        for i in range(5):
            pon(rect(U, V, -3.5 + i * 0.87, -2.66 + i * 0.87, l * 1.76, l * 1.84), 1.42, bisel=0.015, tono=0.92)
        # cajas y herramientas en las aletas
        pon(rect(U, V, -2.2, -1.25, l * 1.52, l * 1.75), 1.72, bisel=0.02, tono=1.06)
        pon(rect(U, V, 1.05, 1.95, l * 1.56, l * 1.72), 1.68, LONA * 0.8, bisel=0.04)
        pon(circ(U, V, 3.05, l * 0.92, 0.075), 1.45, lin(120, 116, 104), 0.03)
        pon(rect(U, V, 3.35, 3.5, l * 0.45, l * 0.6), 1.22, HIERRO, 0.02)
    hendidura(np.abs(U - 2.05), 0.015)
    pon(circ(U, V, 1.72, 0.5, 0.3), 1.76, bisel=0.035, tono=1.08)  # escotilla del conductor
    hendidura(circ(U, V, 1.72, 0.5, 0.24), 0.015)
    # cable de remolque
    for l in (-1, 1):
        cu = V - l * (0.98 + 0.05 * np.sin(U * 2.6))
        q = (np.abs(cu) < 0.028) & (U > -1.2) & (U < 2.0)
        Z[q] = np.maximum(Z[q], 1.75)
        C[q] = HIERRO * (0.9 + 0.5 * (np.sin(2 * np.pi * U / 0.05) > 0))[q][:, None]
    # cubierta del motor: dos ventiladores redondos y rejillas -> se reconoce la trasera
    hendidura(np.abs(U + 1.95), 0.02, 0.016)
    for l in (-1, 1):
        d = circ(U, V, -2.92, l * 0.56, 0.47)
        pon(circ(U, V, -2.92, l * 0.56, 0.52), 1.755, bisel=0.03, tono=1.05)
        rejilla(d, 1.75, np.hypot(U + 2.92, V - l * 0.56), 0.085)
        pon(circ(U, V, -2.92, l * 0.56, 0.1), 1.77, HIERRO, 0.02)
        for a in range(4):
            g = a * math.pi / 4 + 0.3
            q = (np.abs((U + 2.92) * math.sin(g) - (V - l * 0.56) * math.cos(g)) < 0.014) & (d < 0)
            Z[q], C[q] = 1.765, HIERRO * 1.6
        rejilla(rect(U, V, -3.5, -2.1, l * 1.2, l * 1.46), 1.66, U, 0.07)
    rejilla(rect(U, V, -3.6, -3.48, -1.0, 1.0), 1.68, V, 0.06)
    pon(rect(U, V, -3.72, -3.6, -1.5, -1.15), 1.2, lin(120, 40, 26) * 0.6, 0.02)
    pon(rect(U, V, -3.72, -3.6, 1.15, 1.5), 1.2, lin(120, 40, 26) * 0.6, 0.02)

    # torreta (gira sobre 0.2,0)
    c, q = math.cos(torreta), math.sin(torreta)
    u0 = 0.2
    A, B = (U - u0) * c + V * q, -(U - u0) * q + V * c
    pon(circ(A, B, 0, 0, 1.12), 1.80, NEGRO, 0.04)
    cuerpo = conv(A, B, [(0.95, -1.42), (0.95, 1.42), (-1.75, 1.46), (-2.3, 1.18), (-2.3, -1.18), (-1.75, -1.46)])
    pon(cuerpo, (2.46 - 0.05 * np.clip(-A, 0, 3)).astype(np.float32), bisel=0.07)
    for l in (-1, 1):  # cuñas delanteras y laterales
        cu = conv(A, B, [(0.9, l * 0.42), (2.28, l * 0.44), (2.2, l * 0.62), (0.98, l * 1.56), (0.55, l * 1.56)])
        pon(cu, (2.45 - np.clip(A - 0.9, 0, 2) * 0.17).astype(np.float32), bisel=0.05, tono=1.06)
        pon(conv(A, B, [(0.5, l * 1.40), (0.5, l * 1.6), (-1.0, l * 1.6), (-1.0, l * 1.40)]), 2.36, bisel=0.05, tono=1.02)
        hendidura(np.maximum(np.abs(A - 0.92) - 0.0, np.abs(np.abs(B) - 0.98) - 0.58), 0.03, 0.02)
        for i in range(4):  # lanzafumígenos
            pon(circ(A, B, -1.18 - 0.15 * i, l * (1.60 + 0.02 * i), 0.06), 2.36, HIERRO * 1.3, 0.025)
            pon(circ(A, B, -1.18 - 0.15 * i, l * (1.60 + 0.02 * i), 0.034), 2.365, NEGRO, 0.01)
    pon(rect(A, B, 0.8, 1.75, -0.36, 0.36), 2.28, bisel=0.06, tono=0.92)  # mantelete
    # techo
    pon(rect(A, B, 0.35, 0.8, 0.52, 0.98), 2.62, bisel=0.03, tono=1.04)  # visor del tirador
    pon(rect(A, B, 0.72, 0.81, 0.58, 0.92), 2.56, lin(70, 84, 92), 0.01)
    pon(circ(A, B, 0.15, 0.3, 0.17), 2.86, bisel=0.05, tono=1.0)  # periscopio del jefe
    for v0, rr, zz in ((0.62, 0.40, 2.60), (-0.60, 0.36, 2.55)):
        pon(circ(A, B, -0.45, v0, rr), zz, bisel=0.04, tono=1.05)
        for i in range(8):
            g = i * math.pi / 4 + 0.2
            pon(circ(A, B, -0.45 + (rr - 0.07) * math.cos(g), v0 + (rr - 0.07) * math.sin(g), 0.045), zz + 0.04, NEGRO, 0.02)
        pon(circ(A, B, -0.45, v0, rr - 0.13), zz + 0.05, bisel=0.05, tono=1.12)
        hendidura(np.maximum(np.abs(A + 0.45), np.abs(B - v0) - rr + 0.13), 0.01, 0.01)
    hendidura(np.maximum(np.abs(A + 1.05), np.abs(B) - 1.35), 0.02, 0.014)
    for l in (-1, 1):
        hendidura(np.maximum(np.abs(B - l * 0.55), np.abs(A + 1.62) - 0.55), 0.015, 0.012)
    pon(circ(A, B, -1.3, 0.0, 0.11), 2.52, HIERRO * 1.4, 0.05)
    # cesta trasera con petates
    m = rect(A, B, -2.72, -2.24, -1.1, 1.1) < 0
    Z[m & (Z < 1.9)], C[m & (Z < 2.0)] = 1.9, NEGRO * 1.4
    for v0, v1, col, zz in ((-1.02, -0.38, LONA, 2.2), (-0.34, 0.12, LONA * 0.75, 2.14), (0.16, 0.52, lin(86, 92, 64), 2.24), (0.56, 1.02, LONA * 0.9, 2.18)):
        d = rect(A, B, -2.66, -2.3, v0, v1)
        pon(d, (zz + 0.02 * np.sin(2 * np.pi * B / 0.16)).astype(np.float32), col, 0.13)
    for v in np.linspace(-1.1, 1.1, 8):
        pon(rect(A, B, -2.74, -2.26, v - 0.014, v + 0.014), 2.26, HIERRO * 1.5, 0.01)
    pon(rect(A, B, -2.74, -2.71, -1.1, 1.1), 2.28, HIERRO * 1.5, 0.01)

    # desgaste: cantos claros, rincones con polvo
    dentro = Z > -5
    lleno = np.where(dentro, Z, 0)
    canto = np.clip((lleno - cv2.GaussianBlur(lleno, (0, 0), 0.03 * e)) * 9, -0.6, 0.6)
    C *= (1 + 0.55 * np.clip(canto, -0.7, 0.55))[..., None]
    suc = np.clip(polvo * (1.15 - Z / 2.7) + 0.09 * ruido(0.16) + 0.05 * n2 + np.clip(-canto, 0, 1) * 0.35, 0, 0.7)
    C += (lin(188, 152, 104) - C) * suc[..., None]
    y = E.h[s]
    pisa = dentro & (Z + base > y)
    y[pisa] = (Z + base)[pisa]
    E.h[s] = y
    E.col[s][pisa] = C[pisa]

    # cañón, ametralladora y antenas: en alto
    O = np.asarray(centro, float)
    F, Rr = np.array(f), np.array(r)
    def punto(a, b):
        u, v = u0 + a * c - b * q, a * q + b * c
        return O + F * u + Rr * v
    col = (lin(*pintura) * 0.92 + lin(188, 152, 104) * 0.08) * 0.82
    z = round(base + 2.12, 2)
    for a0, a1, r0, r1, k in ((1.7, 2.1, 0.17, 0.15, 0.85), (2.1, 4.35, 0.105, 0.10, 1.0), (4.35, 5.15, 0.155, 0.155, 1.05), (5.15, 7.05, 0.092, 0.085, 1.0), (7.05, 7.25, 0.105, 0.105, 0.6)):
        E.tubo(z, punto(a0, 0), punto(a1, 0), r0, r1, col * k)
    for a in (2.7, 3.35, 3.95, 5.8, 6.4):
        E.tubo(z, punto(a, 0), punto(a + 0.05, 0), 0.112, 0.112, HIERRO * 1.2)
    z = round(base + 2.86, 2)
    E.tubo(z, punto(-0.35, -0.72), punto(0.05, -0.74), 0.055, 0.05, HIERRO)
    E.tubo(z, punto(0.05, -0.74), punto(0.78, -0.78), 0.02, 0.016, HIERRO)
    for l in (-1, 1):
        E.tubo(round(base + 3.3, 2), punto(-1.85, l * 1.18), punto(-2.5, l * 1.5), 0.012, 0.006, NEGRO)
