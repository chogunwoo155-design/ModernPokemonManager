# Modern Pokémon Manager: liga privada con amigos, en español

Modificación no oficial de [Modern Pokémon Manager](https://github.com/chogunwoo155-design/ModernPokemonManager), de chogunwoo155-design. Es compatible solo con la versión **0.2.18 (v0.2.2g)**.

El juego original no está incluido. Hace falta tu propia copia, que se descarga gratis de las [Releases del autor](https://github.com/chogunwoo155-design/ModernPokemonManager/releases/tag/v0.2.18). Su README está en [README-original.md](README-original.md).

## Qué añade

- **Carrera de mánager privada:** una tercera opción en «Nueva partida», junto a las dos carreras originales. Hasta 10 amigos comparten la misma liga, cada uno con su club, y la IA lleva los demás.
- **Partidos en directo entre mánagers**, set a set.
- **Liga cerrada de 10 equipos**, sin ascensos, con plantillas iniciales parejas y sin legendarios ni evoluciones finales al empezar. También se puede jugar con el formato original de 6 divisiones.
- Si alguien deja la liga, la IA sigue con su club.
- **Traducción al español** de menús, partidos, cartas, fichajes, comentaristas, tutoriales y nombres oficiales. La carrera de jugador sigue casi toda en inglés.

Se juega en el navegador. El `.exe` original no se modifica.

## Instalación

Necesitas Windows, [Node.js](https://nodejs.org) (probado con la versión 26) y unos 800 MB libres.

1. Descarga este repositorio (**Code › Download ZIP**) y descomprímelo.
2. Instala el juego original con el archivo `setup`, o abre el `portable` y déjalo abierto durante la instalación.
3. Abre una terminal en la carpeta descomprimida y ejecuta:

```powershell
npm install
node instalar.mjs
```

Si no encuentra el juego, indícale la carpeta: `node instalar.mjs "C:\ruta\del\juego"`.

## Jugar

```powershell
node multijugador/servidor.mjs
```

Abre `http://localhost:8787` y deja la terminal abierta mientras juegas.

**Con amigos por internet:** quien crea la liga instala [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) y ejecuta, en otra terminal, `cloudflared tunnel --url http://localhost:8787`. Los demás solo abren en su navegador la dirección que aparece; no tienen que instalar nada.

La guía completa, con el funcionamiento por dentro y lo que queda por comprobar, está en [LIGA-MULTIJUGADOR.md](multijugador/LIGA-MULTIJUGADOR.md).

## English

Unofficial mod for Modern Pokémon Manager **0.2.18 (v0.2.2g)**. It adds a private online league where up to 10 friends each run a club, plus a Spanish translation. The original game is not included: get it from the author's [Releases](https://github.com/chogunwoo155-design/ModernPokemonManager/releases/tag/v0.2.18), then run `npm install` and `node instalar.mjs`. Add `--en` to both `aplicar-parche` scripts in `multijugador` to keep the game in English.

## Aviso

Proyecto de fans, gratuito y sin ánimo de lucro, sin relación con el autor del juego original ni con Nintendo, Creatures Inc., GAME FREAK inc. o The Pokémon Company, y sin su aprobación. Pokémon y sus nombres, imágenes y música son © Nintendo / Creatures Inc. / GAME FREAK inc. No lo vendas. Se retirará si lo piden los titulares de los derechos.
