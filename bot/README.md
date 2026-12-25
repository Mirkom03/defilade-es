# Sargento

Bot del servidor de Discord «Defilade en Español». Junta a los que buscan partida, les abre la sala de voz, separa los equipos y contesta dudas del juego con el manual del servidor.

Es un Worker de Cloudflare con un Durable Object. Corre en una cuenta con Workers Paid y cabe en lo que incluye, pero en ese plan pasarse se cobra: por eso hacen falta los topes del paso 0.

## Qué hace

| Dónde | Qué |
| --- | --- |
| #buscar-partida | Un solo mensaje que se actualiza solo: cómo funciona, el desplegable para apuntarse, la lista de quién busca (a qué, y en qué canal de voz está) y las partidas en marcha. Botones **Dejar de buscar**, **Abrir sala de voz** y **Avísame cuando busquen**. Cuando alguien se apunta se menciona a quien tiene el rol Avisos de partida; ese aviso se borra al minuto |
| «En combate» | Crea una sala por partida y la borra a los 2 min de quedarse vacía. **Separar equipos** abre una sala para cada equipo y lleva a cada uno a la suya; **Juntar a todos** los devuelve |
| «🆕┃Crear sala» | Al entrar te abre una sala propia y te lleva a ella |
| #bienvenida | Mensaje fijo con enlace a #buscar-partida, **Elegir roles** (bando y avisos) y **Mi soldado** |
| #general | Nada. El saludo a cada persona que entra está apagado; se enciende con `/ajustes` |
| Al entrar | Da **Soldado** a las personas y **Bots** a los bots. Al conectarse y cada hora repasa la lista, por si alguien entró con el bot caído; a quien ya lo tiene no lo toca |
| Cualquier canal | `/buscar` `/sala` `/roles` `/soldado` `/ranking` `/ficha` `/duda` |
| Admin y Moderador | `/panel` vuelve a poner los mensajes fijos; `/ajustes` enciende o apaga el saludo |

Las salas no llevan límite de gente. El bot solo borra las que ha creado él.

## Probarlo

```
npm ci
npm run comprobar   # genera el manual y los tipos, y pasa TypeScript
npm run pruebas     # alrededor de dos minutos
```

Las pruebas arrancan el bot de verdad con `wrangler dev` contra un Discord de mentira (`pruebas/simulador.mjs`). No hace falta cuenta, token ni conexión. La última tanda usa el manual de verdad: mira que cada ficha salga entera en `/ficha` y que `/duda` encuentre lo que toca, así que conviene pasarla cada vez que cambie.

## Ponerlo en marcha

Con la aplicación creada en el portal de Discord y su token en un fichero **fuera de este repositorio**, que es público:

0. Antes de nada, dos comprobaciones:
   - La cuenta de Cloudflare no tiene otro Durable Object siempre encendido: este gasta unos 343.000 GB-s al mes de los 400.000 incluidos, y dos no caben. En **Workers Paid**, pon un límite de gasto en Workers y otro en Durable Objects, porque las rutas son públicas. En **Workers Free** no hace falta: al llegar al tope se para hasta las 00:00 UTC.
   - La carpeta `bot/img/` está en la rama `master` de GitHub. Discord coge de ahí las imágenes de los mensajes fijos; el instalador avisa si no se ven.
1. `node scripts/instalar.mjs --token C:\ruta\token.txt`. Rellena `APP_ID` y `PUBLIC_KEY` en `wrangler.jsonc` y da el enlace de invitación.
2. Abre la invitación, mete el bot en el servidor y sube su rol hasta dejarlo justo debajo de Creador. De arriba abajo tiene que quedar: Admin, Moderador, Creador, **Sargento**, BLUFOR, REDFOR, REBELS, Avisos de partida, Parches, DISBOARD.org, Soldado, Bots, @everyone. Un bot solo puede dar roles que estén por debajo del suyo.
3. Repite el paso 1. Ahora registra los comandos y avisa si le falta algún permiso.
4. `npx wrangler login` y después `Get-Content C:\ruta\token.txt | npx wrangler secret put DISCORD_TOKEN`. Si el Worker aún no existe, lo crea.
5. `npm run desplegar`. En una cuenta de Cloudflare nueva pide elegir antes el subdominio `workers.dev`, una sola vez.
6. `node scripts/instalar.mjs --token C:\ruta\token.txt --url https://sargento.<cuenta>.workers.dev`. Le dice a Discord dónde está el bot y le pone descripción, icono y avatar. Hazlo justo después del 5: al desplegar, el bot ya publica el panel, y hasta este paso sus botones no contestan.
7. En Discord, `/panel`: publica el mensaje de #bienvenida.
8. En Ajustes del servidor → Interacciones, apaga el mensaje de bienvenida de Discord. Si no, se saluda dos veces.

## Tenerlo al día

- **¿Funciona?** `https://sargento.<cuenta>.workers.dev/salud` tiene que decir `"gateway":"conectado"` y `"problema":null`. Ahí salen los roles que faltan o que no puede dar, y los fallos de conexión y del panel. Los permisos los repasa el instalador (paso 3).
- **Manual:** sale de `../manual/*.md`. Al cambiarlo, `npm run desplegar`.
- **Canales, roles, tiempos y topes:** en `wrangler.jsonc`, cada uno con su explicación.
- **Comandos:** en `scripts/comandos.mjs`. Al cambiarlos, repite el paso 3.
