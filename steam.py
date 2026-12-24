"""Pasa el manual a una guía de Steam: un fichero por sección en steam/, listo para pegar.

    python -X utf8 steam.py

El manual (manual/*.md) es la única fuente: si cambia, se vuelve a ejecutar. Donde pone {{imagen}} va
la imagen de manual/img con ese nombre: se sube en el editor y se cambia por el código que da Steam.
"""
import pathlib
import re

import manual

RAIZ = pathlib.Path(__file__).parent
PESO = 2_000_000  # tope de Steam por imagen
SALIDA = RAIZ / 'steam'
INVITACION = 'https://discord.gg/HuruPrRnqk'  # la de Steam: así se ve cuánta gente entra desde la guía
TOPE = 7800  # Steam corta las secciones largas; por encima se parte por un mensaje del manual
ORDEN = ['06-supply-y-tickets', '01-squads', '02-trenches', '04-tanques', '05-aire-y-artillery',
         '03-defences', '07-vehicles', '08-ordenes', 'bando-blufor', 'bando-redfor', 'bando-rebels']
TITULOS = {'bando-blufor': 'BLUFOR: a favor y en contra', 'bando-redfor': 'REDFOR: a favor y en contra',
           'bando-rebels': 'REBELS: a favor y en contra'}
FICHA = {
    'titulo': 'Defilade en español: qué hace cada squad, qué trench cavar y cómo reventar un tanque',
    'descripcion': 'Guía escrita en español, con números: precios, alcances, impactos por lado, tipos de trench y lo '
                   'bueno y lo malo de cada bando. Los nombres del juego van en inglés, como salen en pantalla.',
}
INTRO = f'''Los nombres del juego van en inglés para que los encuentres tal como salen en pantalla. Está hecha con la versión 0.1.261 y los precios son los de Skirmish RTS: en otros modos cambian. Cuando un parche toque algo, la corrijo.

[b]¿Acabas de empezar?[/b] Lee por este orden: supply, squads, trenches y cómo matar un tanque.

Si ves un fallo o te falta algo, dímelo en los comentarios.

También he abierto un Discord en español, para España y Latinoamérica. Somos pocos todavía. Hay gente para echar partidas y los parches traducidos: {INVITACION}'''
FINAL = '''Los números salen de [url=https://defilade.wikitactics.com]WikiTactics[/url], [url=https://allthings.how]AllThingsHow[/url] y la guía de Afei, cotejados entre sí. Imágenes del kit de prensa de RBGames y láminas propias.

Guía de jugadores, sin relación con RBGames.'''


def linea(t):
    t = re.sub(r'\[([^\]]+)\]\(<([^>]+)>\)', r'[url=\2]\1[/url]', t)
    # Una tecla suelta se pierde entre el texto: va en negrita. Los nombres del juego ya van en mayúsculas.
    t = re.sub(r'`([^`]+)`', lambda m: m[1] if len(m[1]) > 3 or (m[1].isupper() and len(m[1]) > 1) or any(c.isdigit() for c in m[1]) and not re.fullmatch(r'F\d+', m[1])
               else f'‹{m[1]}›', t)
    t = re.sub(r'\*\*(.+?)\*\*', r'[b]\1[/b]', t)
    return re.sub(r'‹(.+?)›', r'"\1"', t)


def bbcode(texto):
    salida, lista = [], None

    def cierra():
        nonlocal lista
        if lista:
            salida.append(f'[/{lista}]')
            lista = None

    for l in texto.split('\n'):
        # El título ya lo pone la sección, y la pregunta del final de cada bando es para el canal de Discord.
        if l.startswith(('-# ', '# ', '**Para arrancar la charla')) or '<#' in l:
            continue
        m = re.match(r'(•|\d+\.) (.+)', l)
        if m:
            tipo = 'list' if m[1] == '•' else 'olist'
            if lista != tipo:
                cierra()
                salida.append(f'[{tipo}]')
                lista = tipo
            salida.append('[*]' + linea(m[2]))
            continue
        cierra()
        if l.startswith('### '):
            salida.append(f'[h3]{linea(l[4:])}[/h3]')
        elif re.fullmatch(r'\*\*[^*]+[^.*:]\*\*', l):
            salida.append(f'[h2]{linea(l[2:-2])}[/h2]')
        else:
            salida.append(linea(l))
    cierra()
    return re.sub(r'\n{3,}', '\n\n', '\n'.join(salida)).strip()


def main():
    SALIDA.mkdir(exist_ok=True)
    for viejo in SALIDA.glob('*.txt'):
        viejo.unlink()
    secciones = [('Antes de empezar', INTRO)]
    for nombre in ORDEN:
        datos, mensajes = manual.leer(f'{nombre}.md')
        entrada = next(e for e in manual.PLAN['entradas'] if e['fichero'] == f'{nombre}.md')
        titulo = TITULOS.get(nombre, datos['titulo'])
        trozos, actual = [], ''
        for i, mensaje in enumerate(mensajes, 1):
            b = bbcode(mensaje)
            fotos = [r.name for r in manual.imagenes(entrada, i) if r.stat().st_size <= PESO]
            marcas = '\n'.join(f'{{{{{f}}}}}' for f in fotos)
            if marcas:
                b = f'{marcas}\n{b}' if i == 1 else f'{b}\n{marcas}'
            if actual and len(actual) + len(b) > TOPE:
                trozos.append(actual)
                actual = b
            else:
                actual = f'{actual}\n\n{b}' if actual else b
        trozos.append(actual)
        for i, t in enumerate(trozos, 1):
            secciones.append((titulo + (f' ({i} de {len(trozos)})' if len(trozos) > 1 else ''), t))
    secciones.append(('De dónde salen los números', FINAL))
    (SALIDA / '00-ficha.txt').write_text(f"{FICHA['titulo']}\n\n{FICHA['descripcion']}\n", encoding='utf-8')
    for i, (titulo, texto) in enumerate(secciones, 1):
        raro = re.findall(r'\*\*|`|<#|===|^#+ ', texto, re.M)
        assert not raro, f'{titulo}: ha quedado sin convertir {raro}'
        for e in ('b', 'h2', 'h3', 'list', 'olist', 'url'):
            abre, cierra = len(re.findall(rf'\[{e}[\]=]', texto)), texto.count(f'[/{e}]')
            assert abre == cierra, f'{titulo}: [{e}] se abre {abre} veces y se cierra {cierra}'
        (SALIDA / f'{i:02d}.txt').write_text(texto + '\n', encoding='utf-8')
        print(f'{i:02d}  {len(texto):5d}  {titulo}  ' + ' '.join(re.findall(r'\{\{(.+?)\}\}', texto)))


if __name__ == '__main__':
    main()
