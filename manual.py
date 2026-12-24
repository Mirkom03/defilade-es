"""Publica y mantiene el manual del Discord a partir de manual/*.md, por webhooks.

  python manual.py medir                 comprueba formato, longitudes e imágenes; no toca Discord
  python manual.py publicar [fichero…]   crea lo que falta y corrige lo que haya cambiado
  python manual.py ver                   qué hay publicado y qué cambiaría

Las direcciones de los webhooks son secretas: se leen de un fichero (variable WEBHOOKS, una línea
«canal=url» por canal) y no se imprimen. Lo publicado queda anotado en manual/publicado.json.
"""
import hashlib, json, mimetypes, os, pathlib, re, sys, time, urllib.error, urllib.request, uuid

RAIZ = pathlib.Path(__file__).parent
DIR = RAIZ / "manual"
PLAN = json.loads((DIR / "publicacion.json").read_text(encoding="utf-8"))
HECHO = DIR / "publicado.json"
SILENCIO, SIN_VISTAS = 1 << 12, 1 << 2
TOPE = 2000


def leer(nombre):
    cab, cuerpo = (DIR / nombre).read_text(encoding="utf-8").split("\n\n", 1)
    datos = dict(l.split(":", 1) for l in cab.splitlines())
    mensajes = [m.strip("\n") for m in re.split(r"(?m)^===\s*$", cuerpo)]
    return {k.strip(): v.strip() for k, v in datos.items()}, mensajes


def imagenes(entrada, i):
    """Rutas de las imágenes del mensaje i (empieza en 1)."""
    sal = []
    for n in entrada.get("imagenes", {}).get(str(i), []):
        r = DIR / "img" / n
        if not r.exists():
            r = pathlib.Path(os.environ.get("KIT", "")) / n
        sal.append(r)
    return sal


def huella(texto, rutas):
    h = hashlib.sha256(texto.encode())
    for r in rutas:
        h.update(r.read_bytes())
    return h.hexdigest()[:16]


def llamar(metodo, url, datos, rutas=()):
    limite = uuid.uuid4().hex
    partes = [f'--{limite}\r\nContent-Disposition: form-data; name="payload_json"\r\n'
              f"Content-Type: application/json\r\n\r\n{json.dumps(datos, ensure_ascii=False)}\r\n".encode()]
    for n, r in enumerate(rutas):
        tipo = mimetypes.guess_type(r.name)[0] or "application/octet-stream"
        partes.append(f'--{limite}\r\nContent-Disposition: form-data; name="files[{n}]"; filename="{r.name}"\r\n'
                      f"Content-Type: {tipo}\r\n\r\n".encode() + r.read_bytes() + b"\r\n")
    cuerpo = b"".join(partes) + f"--{limite}--\r\n".encode()
    for _ in range(6):
        p = urllib.request.Request(url, cuerpo, method=metodo, headers={
            "Content-Type": f"multipart/form-data; boundary={limite}", "User-Agent": "defilade-es/1.0"})
        try:
            with urllib.request.urlopen(p, timeout=90) as f:
                t = f.read()
                if f.headers.get("X-RateLimit-Remaining") == "0":
                    time.sleep(float(f.headers.get("X-RateLimit-Reset-After", 1)))
                return json.loads(t) if t else {}
        except urllib.error.HTTPError as e:
            t = e.read().decode("utf-8", "replace")
            if e.code == 429:
                time.sleep(float(json.loads(t).get("retry_after", 2)) + 0.3)
                continue
            # Sin la dirección: lleva la clave dentro.
            sys.exit(f"Discord respondió {e.code}: {t[:600]}")
    sys.exit("Discord sigue pidiendo esperar; vuelve a lanzarlo en un rato")


def webhooks():
    f = os.environ.get("WEBHOOKS")
    lineas = pathlib.Path(f).read_text(encoding="utf-8").splitlines() if f else os.environ["WEBHOOKS_TEXTO"].splitlines()
    return dict(l.strip().split("=", 1) for l in lineas if "=" in l)


def cuerpo(texto, rutas, nuevo):
    d = {"content": texto, "allowed_mentions": {"parse": []},
         "attachments": [{"id": n, "filename": r.name, "description": PLAN["textos"].get(r.name, "")} for n, r in enumerate(rutas)]}
    d["flags"] = SIN_VISTAS | (SILENCIO if nuevo else 0)
    return d


def publicar(solo):
    hecho = json.loads(HECHO.read_text(encoding="utf-8")) if HECHO.exists() else {}
    w = webhooks()
    for e in PLAN["entradas"]:
        f = e["fichero"]
        if solo and f not in solo:
            continue
        cab, mensajes = leer(f)
        base = w[e["canal"]]
        h = hecho.setdefault(f, {"canal": e["canal"], "mensajes": []})
        nuevos = cambiados = 0
        for i, texto in enumerate(mensajes, 1):
            rutas = imagenes(e, i)
            x = huella(texto, rutas)
            if i <= len(h["mensajes"]):
                m = h["mensajes"][i - 1]
                if m["huella"] == x:
                    continue
                hilo = f"?thread_id={h['hilo']}" if h.get("hilo") else ""
                llamar("PATCH", f"{base}/messages/{m['id']}{hilo}", cuerpo(texto, rutas, False), rutas)
                m["huella"] = x
                cambiados += 1
            else:
                d = cuerpo(texto, rutas, True)
                hilo = f"&thread_id={h['hilo']}" if h.get("hilo") else ""
                if e["canal"] == "foro" and not hilo:
                    d["thread_name"] = cab["titulo"][:100]
                    if e.get("etiquetas"):
                        d["applied_tags"] = e["etiquetas"]
                r = llamar("POST", f"{base}?wait=true{hilo}", d, rutas)
                if e["canal"] == "foro" and not h.get("hilo"):
                    h["hilo"] = r["channel_id"]
                h["mensajes"].append({"id": r["id"], "huella": x})
                nuevos += 1
            HECHO.write_text(json.dumps(hecho, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        while len(h["mensajes"]) > len(mensajes):
            m = h["mensajes"].pop()
            hilo = f"?thread_id={h['hilo']}" if h.get("hilo") else ""
            llamar("DELETE", f"{base}/messages/{m['id']}{hilo}", {})
            HECHO.write_text(json.dumps(hecho, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print(f"{f}: {nuevos} nuevos, {cambiados} corregidos, {len(mensajes)} en total")


def medir():
    mal = 0
    for e in PLAN["entradas"]:
        cab, mensajes = leer(e["fichero"])
        largos = [len(m) for m in mensajes]
        faltan = [r.name for i in range(1, len(mensajes) + 1) for r in imagenes(e, i) if not r.exists()]
        sobran = [k for k in e.get("imagenes", {}) if int(k) > len(mensajes)]
        peso = max([sum(r.stat().st_size for r in imagenes(e, i) if r.exists()) for i in range(1, len(mensajes) + 1)])
        malo = max(largos) > TOPE or faltan or sobran or peso > 10_000_000 or len(cab["titulo"]) > 100
        mal += bool(malo)
        print("MAL" if malo else "ok ", e["fichero"], largos, f"{peso / 1e6:.1f} MB máx", *(["faltan", faltan] if faltan else []))
    return mal


def ver():
    hecho = json.loads(HECHO.read_text(encoding="utf-8")) if HECHO.exists() else {}
    for e in PLAN["entradas"]:
        _, mensajes = leer(e["fichero"])
        h = hecho.get(e["fichero"], {"mensajes": []})
        dif = [i for i, t in enumerate(mensajes, 1)
               if i > len(h["mensajes"]) or h["mensajes"][i - 1]["huella"] != huella(t, imagenes(e, i))]
        print(e["fichero"], "hilo", h.get("hilo", "-"), "| por publicar o cambiar:", dif or "nada")


if __name__ == "__main__":
    orden = sys.argv[1] if len(sys.argv) > 1 else "medir"
    if orden == "publicar":
        if medir():
            sys.exit("Hay entradas mal: no se publica nada")
        publicar(sys.argv[2:])
    elif orden == "ver":
        ver()
    else:
        sys.exit(1 if medir() else 0)
