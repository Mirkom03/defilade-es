"""Pasa el manual a páginas que se leen en GitHub: guia/*.md y el README.

    python -X utf8 guia.py

El manual (manual/*.md) es la única fuente: si cambia, se vuelve a ejecutar. Es lo que Google encuentra
en GitHub. La web (sitio/) se construye con estas mismas páginas: no se borran.
"""
import pathlib
import re

import manual

RAIZ = pathlib.Path(__file__).parent
SALIDA = RAIZ / 'guia'
DISCORD = 'https://discord.gg/DKBKcgEMjv'
VERSION = '0.1.261'
# fichero del manual, página, título y lo que se lleva quien solo lea la lista
PAGINAS = [
    ('04-tanques', 'como-matar-un-tanque', 'Cómo matar un tanque en Defilade (y que no te maten el tuyo)', 'Cómo matar un tanque',
     'De frente hacen falta cuatro cohetes; por detrás, dos.'),
    ('01-squads', 'squads', 'Squads de Defilade: qué hace cada uno y cuándo no comprarlo', 'Qué hace cada squad',
     'Precio, alcance, para qué sirve y cuándo no comprarlo.'),
    ('02-trenches', 'trenches', 'Trenches en Defilade: las 8 formas, los 5 tipos y cuál usar', 'Trenches: 8 formas y 5 tipos',
     'Una explosión que cae fuera hace hasta un 90 % menos. Si cae dentro, te la llevas entera.'),
    ('03-defences', 'defences', 'Defences de Defilade: qué frena a quién y cuánto aguanta cada cosa', 'Defences: qué frena a quién',
     '`WIRE`, `MINES`, `TANK TRAPS`, `BUNKER`: qué aguanta cada cosa y contra quién.'),
    ('05-aire-y-artillery', 'drones-helicopteros-y-artillery', 'Drones, helicópteros, aviones y artillery en Defilade: cómo pararlos', 'Drones, helicópteros y artillery',
     'Con qué se para cada uno y qué hacer cuando ya lo tienes encima.'),
    ('06-supply-y-tickets', 'supply-y-tickets', 'Supply, men y tickets en Defilade: en qué gastar y por qué se pierde', 'Supply, men y tickets',
     'En qué gastar los primeros minutos y por qué se pierde una partida sin que te maten a nadie.'),
    ('07-vehicles', 'vehicles', 'Vehicles de Defilade: qué hace cada uno y cuándo no comprarlo', 'Vehicles, uno por uno',
     'Qué hace cada uno, cuánto aguanta y cuándo no comprarlo.'),
    ('08-ordenes', 'ordenes', 'Órdenes de Defilade: por qué no te hacen caso y las teclas que hay que saberse', 'Órdenes: por qué no te hacen caso',
     'Qué significa cada aviso de su ficha y las teclas que cambian una partida.'),
    ('bando-blufor', 'blufor', 'BLUFOR en Defilade: a favor, en contra y cómo se juega', 'BLUFOR',
     'El que menos gente tiene y el que más lejos llega con la artillery.'),
    ('bando-redfor', 'redfor', 'REDFOR en Defilade: a favor, en contra y cómo se juega', 'REDFOR',
     'El que más formas tiene de machacar desde lejos.'),
    ('bando-rebels', 'rebels', 'REBELS en Defilade: a favor, en contra y cómo se juega', 'REBELS',
     'El doble de infantería por el mismo dinero, y el único que cava tunnels.'),
]
FOTOS = {
    'squads.jpg': 'Un squad de Defilade corre por una calle entre el humo',
    'alcances.jpg': 'Alcance de cada arma de Defilade en Skirmish RTS',
    'medic.gif': 'Un médico cura a un herido dentro de una trench',
    'trenches.jpg': 'Trenches de Defilade en la nieve',
    'trench-formas.jpg': 'Las 8 formas de trench y para qué sirve cada una',
    'trench-tipos.jpg': 'Los 5 tipos de trench: FIRE, SAP, COMMS, DUGOUT y PIT',
    'portada-defensas.jpg': 'Tank traps delante de una trench',
    'tanque-impactos.jpg': 'Cuántos impactos aguanta un tanque de frente, de lado y por detrás',
    'rpg.gif': 'Un hombre le tira un cohete a un tanque',
    'ride.gif': 'Un squad se sube a un tanque',
    'aire.jpg': 'Helicópteros de Defilade en el desierto',
    'hind.gif': 'Un HIND vuela sobre un río',
    'grad.gif': 'Un GRAD dispara en una carretera nevada',
    'shrapnel.gif': 'La metralla alcanza a un squad',
    'supply.jpg': 'Camiones cruzan un pueblo nevado bajo el fuego',
    'ammo.gif': 'Un vehículo reparte munición a un squad',
    'vehicles.jpg': 'Tanques y blindados de Defilade entre casas derruidas',
    'bradley.gif': 'Un M2A3 en combate en un pueblo nevado',
    'fastrope.gif': 'Un squad baja en cuerda de un helicóptero',
    'ordenes.jpg': 'Squads de Defilade entre cráteres y humo',
    'smoke.gif': 'Una pantalla de humo entre las casas',
    'cover.gif': 'Squads a cubierto detrás de los muros',
    'blufor.jpg': 'Tanques de BLUFOR en el desierto',
    'redfor.jpg': 'Dos helicópteros de REDFOR',
    'rebels.jpg': 'Red de tunnels de los REBELS, a medio cavar',
    'tunnels.gif': 'El interior de un tunnel de REBELS',
}
FUENTES = ('[WikiTactics](https://defilade.wikitactics.com), [AllThingsHow](https://allthings.how) y la guía de Afei')


def pagina(texto):
    """Un mensaje de Discord a Markdown de GitHub: allí un salto de línea suelto no se ve."""
    sal = []
    for l in texto.split('\n'):
        # La pregunta del final de cada bando es para el canal de Discord: aquí no hay quien conteste.
        if l.startswith(('-# ', '# ', '**Para arrancar la charla')) or '<#' in l:
            continue
        m = re.match(r'(•|✅|❌|\d+\.) ?(.+)', l)
        if m:
            nueva = ('- ' if m[1] == '•' else f'- {m[1]} ' if m[1] in '✅❌' else f'{m[1]} ') + m[2]
            if sal and sal[-1] and not re.match(r'- |\d+\. ', sal[-1]):
                sal.append('')
        elif re.fullmatch(r'\*\*[^*]+[^.*:]\*\*', l):
            nueva = '## ' + l[2:-2]
        else:
            nueva = l
            if sal and sal[-1] and l:
                if re.match(r'- |\d+\. |#', sal[-1]):
                    sal.append('')
                else:
                    sal[-1] += '  '
        if nueva.startswith('#') and sal and sal[-1]:
            sal.append('')
        sal.append(nueva)
        if nueva.startswith('#'):
            sal.append('')
    return re.sub(r'\n{3,}', '\n\n', '\n'.join(sal)).strip()


def indice(base):
    return '\n'.join(f'- [{corto}]({base}{slug}.md). {frase}' for _, slug, _, corto, frase in PAGINAS)


def main():
    SALIDA.mkdir(exist_ok=True)
    for viejo in SALIDA.glob('*.md'):
        viejo.unlink()
    for fichero, slug, titulo, _, _ in PAGINAS:
        _, mensajes = manual.leer(f'{fichero}.md')
        entrada = next(e for e in manual.PLAN['entradas'] if e['fichero'] == f'{fichero}.md')
        partes = [f'# {titulo}']
        for i, mensaje in enumerate(mensajes, 1):
            fotos = [f'![{FOTOS[r.name]}](../manual/img/{r.name})' for r in manual.imagenes(entrada, i)]
            texto = pagina(mensaje)
            partes += (fotos + [texto]) if i == 1 else ([texto] + fotos)
        partes.append(f'---\n\nVersión {VERSION} del juego y precios de Skirmish RTS: en otros modos cambian. Los números salen de {FUENTES}, '
                      f'cotejados entre sí.\n\n¿Falta algo o ves un fallo? Dilo en el [Discord de Defilade en español]({DISCORD}).\n\n'
                      '[Toda la guía](../README.md) · [Parches en español](../parches/README.md)')
        t = '\n\n'.join(p for p in partes if p) + '\n'
        raro = re.findall(r'===|<#|^-# |^•', t, re.M)
        assert not raro, f'{slug}: ha quedado sin convertir {raro}'
        (SALIDA / f'{slug}.md').write_text(t, encoding='utf-8', newline='\n')
        print(f'{len(t):6d}  guia/{slug}.md')

    (RAIZ / 'README.md').write_text(f'''# Defilade en español: guía, parches y Discord

[![Defilade en Español: Discord para jugar en España y Latinoamérica](manual/img/bienvenida.jpg)]({DISCORD})

**Defilade** es un juego de estrategia en tiempo real (RTS) de guerra moderna para PC. Lo hace RBGames y está en acceso anticipado en [Steam](https://store.steampowered.com/app/5246700/Defilade/) desde el 15 de diciembre de 2026.

Aquí hay una guía en español con números, los parches traducidos y un Discord para encontrar con quién jugar.

**Se lee mejor en la web: [defilade-es.vercel.app](https://defilade-es.vercel.app)**

## Discord de Defilade en español

**[Entrar en el Discord]({DISCORD})**. España y Latinoamérica. Acaba de abrir y somos pocos, así que es fácil conocerse.

- Gente para echar partidas: 1v1, 2v2, 3v3 o contra la IA.
- Salas de voz sin límite de gente.
- Un canal por bando: BLUFOR, REDFOR y REBELS.
- Los parches traducidos, el mismo día.
- Un sitio donde preguntar lo que no entiendas del juego.

## Guía de Defilade en español

Los nombres van en inglés, como salen en pantalla.

{indice('guia/')}

## Parches de Defilade en español

[Todos los parches desde el lanzamiento, traducidos](parches/README.md). Se añaden solos cuando sale uno.

## Preguntas

**¿Qué significa «defilade»?**  
Estar tapado por el terreno para que el enemigo no te vea ni te dé de frente. En español militar se dice «desenfilada». En el juego, si mantienes `Ctrl` se pinta el terreno que ven los enemigos que tienes localizados.

**¿Qué bandos hay?**  
Tres: [BLUFOR](guia/blufor.md), [REDFOR](guia/redfor.md) y [REBELS](guia/rebels.md).

**¿Esto es oficial?**  
No. Lo lleva gente que juega. El juego y sus imágenes son de RBGames. El [Discord oficial](https://discord.gg/ZnqM9fcaAp) está en inglés.
''', encoding='utf-8', newline='\n')


if __name__ == '__main__':
    main()
