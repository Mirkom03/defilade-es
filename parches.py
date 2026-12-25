"""Novedades de Defilade (Steam) -> español -> webhook de Discord.

Sin claves ni servicios de pago: traduce un modelo abierto con Ollama en el propio runner.
  python parches.py pendientes          escribe pendientes=N en GITHUB_OUTPUT
  python parches.py traducir            traduce lo pendiente a parches/<gid>.json
  python parches.py publicar            manda a Discord lo traducido y sin publicar
  python parches.py probar <gid>        traduce uno y lo imprime; no guarda ni publica
  python parches.py indice              rehace parches/README.md con todo lo traducido
"""
import datetime, json, os, pathlib, re, sys, time, urllib.request

APP = 5246700
DESDE = datetime.date(2026, 12, 15)  # salida del acceso anticipado
RAIZ = pathlib.Path(__file__).parent
DIR = RAIZ / "parches"
AVISAR = "1585669828746813531"  # rol «Parches» del Discord: se lo pone quien quiere que le avisen
MODELO = os.environ.get("MODELO", "gemma4:12b")
# Los nombres de las cosas se quedan como salen en pantalla (petición de la comunidad: el juego se juega en inglés).
NOMBRES = ["squad", "trench", "tunnel", "bunker", "barracks", "factory", "research", "helipad", "medic tent", "outpost",
           "forward base", "FOB", "HQ", "wire", "tank traps", "blast wall", "camo net", "digger", "supply", "lorry",
           "ammo truck", "bridge tank", "one-way drone", "ATGM team", "rocket", "mortar", "engineer", "medevac",
           "pop smoke", "direct fire", "drill", "hotkeys", "lobby", "host", "quick match", "skirmish", "frontlines",
           "defend", "sandbox", "conquest", "ticket", "co-op", "REDFOR", "BLUFOR", "REBELS"]
SECCIONES = {"new": "Novedades", "fixes": "Arreglos", "balance": "Balance", "performance": "Rendimiento",
             "multiplayer": "Multijugador", "defend": "DEFEND", "crash fixes": "Cierres del juego",
             "quick match": "Quick Match", "lobby": "Lobbies", "the ambulance": "La ambulancia", "pop smoke": "Pop smoke"}


def http(url, datos=None, espera=60):
    cuerpo = json.dumps(datos).encode() if datos is not None else None
    r = urllib.request.Request(url, cuerpo, {"Content-Type": "application/json", "User-Agent": "defilade-es/1.0"})
    with urllib.request.urlopen(r, timeout=espera) as f:
        t = f.read()
    return json.loads(t) if t else None


def novedades():
    u = ("https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/"
         f"?appid={APP}&count=30&maxlength=0&feeds=steam_community_announcements&t={int(time.time())}")  # «t»: que no conteste una copia vieja
    items = http(u)["appnews"]["newsitems"]
    sal = []
    for n in items:
        f = datetime.datetime.fromtimestamp(n["date"], datetime.timezone.utc)
        if f.date() >= DESDE:
            sal.append({"gid": n["gid"], "titulo": n["title"], "fecha": f.isoformat(),
                        "texto": limpiar(n["contents"]),
                        "url": f"https://store.steampowered.com/news/app/{APP}/view/{n['gid']}"})
    return sorted(sal, key=lambda x: x["fecha"])


def limpiar(t):
    t = re.sub(r"\[previewyoutube[^\]]*\].*?\[/previewyoutube\]|\[img[^\]]*\].*?\[/img\]", "", t, flags=re.S)
    t = re.sub(r"\[\*\]\s*(\[p\])?", "\n- ", t)
    t = re.sub(r"\[h\d\](.*?)\[/h\d\]", r"\n\n\1\n", t, flags=re.S)
    t = re.sub(r"\[/p\]|\[/list\]|\[list\]", "\n", t)
    t = re.sub(r"\[/?[a-z0-9]+[^\]]*\]", "", t)
    return re.sub(r"\n{3,}", "\n\n", "\n".join(l.strip() for l in t.splitlines())).strip()


def cifras(t):
    return sorted(re.findall(r"\d+", t))


def preguntar(linea, contexto=True):
    usados = [n for n in NOMBRES if re.search(rf"\b{re.escape(n)}(s|es)?\b", linea, re.I)]
    glos = ", ".join(usados)
    p = ("You are a professional English (en) to Spanish (es) translator. "
         + ("Translate one single sentence taken from the changelog of a modern military real-time strategy video "
            "game. The reader is a player in Spain or Latin America. " if contexto else "")
         + "Keep every number and vehicle name (KA-52, Bradley, BMP-3, ATGM...). Use normal Spanish "
         "capitalisation and accents."
         + (f" These are names from the game's screen, keep them in English and do not translate them: {glos}." if glos else "")
         + " Produce only the Spanish translation of that sentence, with nothing added, no lists and no headings."
         "\n\n\n" + linea)
    r = http("http://127.0.0.1:11434/api/generate",
             {"model": MODELO, "prompt": p, "stream": False, "think": False,
              "options": {"temperature": 0, "num_ctx": 2048, "num_predict": 60 + len(linea)}}, 600)
    return re.sub(r"\s+", " ", r["response"]).strip().strip('"')


def en_pantalla(t):
    """Nombres de modo o de bando escritos en mayúsculas: tienen que salir igual en la traducción."""
    return set(re.findall(r"\b(?:DEFEND|SKIRMISH|FRONTLINES|SANDBOX|CONQUEST|REDFOR|BLUFOR|REBELS)\b", t))


def fiable(s, t):
    return (bool(t) and cifras(t) == cifras(s) and en_pantalla(s) <= en_pantalla(t)
            and len(t) <= 2 * len(s) + 40 and " * " not in t)


def preparar(s):
    """Las notas vienen en minúsculas y con un «before» suelto que el modelo lee como «antes de que»."""
    s = re.sub(r"(^|[.!?] )before,? (?=(it|he|she|they|the|a|an|you|this|that|there|nobody)\b)", r"\1previously, ", s)
    s = re.sub(r"\b(the|down|still) men\b", r"\1 soldiers", s)
    for bando, nombre in (("east", "REDFOR"), ("west", "BLUFOR"), ("rebels", "REBELS")):
        s = re.sub(rf"\bthe {bando}\b", nombre, s, flags=re.I)
    return re.sub(r"(^|[.!?] )([a-z])", lambda m: m[1] + m[2].upper(), s)


def linea_es(linea):
    """Traduce una línea. Si se pierde una cifra, se queda el original: mejor en inglés que mal."""
    if not linea.strip():
        return ""
    vi = "- " if linea.startswith("- ") else ""
    s = linea[len(vi):]
    if not vi and s.lower().strip(": ") in SECCIONES:
        return "## " + SECCIONES[s.lower().strip(": ")]
    s = preparar(s)
    t = preguntar(s)
    if not fiable(s, t):
        t = preguntar(s, contexto=False)
    if not fiable(s, t):
        print(f"  ! se deja en inglés: {s[:80]} -> {t[:80]}", file=sys.stderr)
        t = s
    return vi + t[0].upper() + t[1:]


def titulo_es(t):
    """«Patch Fixes + Quick Match: v0.1.247» -> «Parche v0.1.247 · Quick Match»."""
    m = re.match(r"Patch Fixes(?: \+ (.*?))?: (v[\d.]+)$", t)
    if not m:
        return linea_es(t)
    partes = []
    for x in (m[1] or "").split(" + "):
        x = x.strip()
        modo = re.match(r"(DEFEND|SKIRMISH RTS|SKIRMISH|FRONTLINES|SANDBOX|CONQUEST)\s+(.+)", x)
        if modo:  # «DEFEND Bridgeheads» -> «Cabezas de puente en DEFEND»
            partes.append(f"{linea_es(modo[2])} en {modo[1]}")
        elif x:
            partes.append(SECCIONES.get(x.lower()) or linea_es(x))
    return f"Parche {m[2]} · " + (", ".join(partes) or "Arreglos")


def traducir(n):
    t0 = time.time()
    n = dict(n, titulo_es=titulo_es(n["titulo"]), texto_es="\n".join(linea_es(l) for l in n["texto"].splitlines()),
             modelo=MODELO, publicado=False)
    print(f"{n['titulo']}: {time.time() - t0:.0f} s", file=sys.stderr)
    return n


def trozos(t, tope=3800):
    sal, act = [], ""
    for l in t.splitlines():
        l = l[:tope]
        if len(act) + len(l) + 1 > tope:
            sal.append(act); act = ""
        act += l + "\n"
    return sal + [act] if act.strip() else sal


def publicar(n, hook):
    partes = trozos(n["texto_es"])
    for i, p in enumerate(partes):
        e = {"description": p, "color": 0xC8A24B}
        if i == 0:
            e |= {"title": n["titulo_es"][:250], "url": n["url"]}
        if i == len(partes) - 1:
            e |= {"timestamp": n["fecha"],
                  "footer": {"text": "Traducción no oficial · el original, en Steam (pulsa el título)"}}
        d = {"username": "Parches de Defilade", "embeds": [e], "allowed_mentions": {"parse": []}}
        if i == 0:
            d |= {"content": f"<@&{AVISAR}>", "allowed_mentions": {"parse": [], "roles": [AVISAR]}}
        http(hook + "?wait=true", d)
        time.sleep(1.5)


def guardar(n):
    DIR.mkdir(exist_ok=True)
    (DIR / f"{n['gid']}.json").write_text(json.dumps(n, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def guardados():
    return sorted((json.loads(f.read_text(encoding="utf-8")) for f in DIR.glob("*.json")), key=lambda n: n["fecha"])


def indice():
    """parches/README.md: todos los parches en una página, el último arriba. Es lo que encuentra Google."""
    meses = "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split()
    sal = ["# Parches de Defilade en español",
           "Las notas de cada parche de Defilade desde que salió en Steam, en español. La traducción la hace un programa y no es "
           "oficial: el original está enlazado en cada uno. Los nombres del juego van en inglés, como salen en pantalla.",
           "También salen, el mismo día, en el [Discord de Defilade en español](https://discord.gg/DKBKcgEMjv). "
           "Y si buscas cómo se juega, aquí está la [guía](../README.md)."]
    for n in reversed(guardados()):
        f = datetime.datetime.fromisoformat(n["fecha"])
        sal += [f"## {n['titulo_es']}", f"{f.day} de {meses[f.month - 1]} de {f.year} · [Original en Steam]({n['url']})",
                re.sub(r"^## ", "### ", n["texto_es"], flags=re.M).strip()]
    (DIR / "README.md").write_text("\n\n".join(sal) + "\n", encoding="utf-8")


def main():
    orden = sys.argv[1]
    if orden == "indice":
        return indice()
    if orden == "probar":
        n = traducir(next(x for x in novedades() if x["gid"] == sys.argv[2]))
        print("#", n["titulo_es"], "\n" + n["texto_es"])
        return
    if orden == "publicar":
        hook = os.environ.get("DISCORD_WEBHOOK", "")
        if not hook:
            print("sin DISCORD_WEBHOOK: no se publica"); return
        for n in guardados():
            if not n["publicado"]:
                publicar(n, hook); n["publicado"] = True; guardar(n)
        return
    pend = [n for n in novedades() if not (DIR / f"{n['gid']}.json").exists()]
    if orden == "pendientes":
        print(f"pendientes={len(pend)}")
        if os.environ.get("GITHUB_OUTPUT"):
            with open(os.environ["GITHUB_OUTPUT"], "a") as f:
                f.write(f"pendientes={len(pend)}\n")
    elif orden == "traducir":
        for n in pend:
            guardar(traducir(n))
        indice()


if __name__ == "__main__":
    main()
