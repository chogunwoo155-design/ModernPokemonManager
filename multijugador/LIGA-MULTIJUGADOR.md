# La liga: mapa del código y paso a multijugador

Versión analizada: 0.2.18. Las líneas son de `codigo-legible/dist/assets/sim.worker-DwMk4K09.js`, que contiene toda la liga y funciona sin interfaz en Node.

## 1. Mapa de la liga

| Qué hace | Función | Línea |
|---|---|---|
| Entrada de peticiones (`newGame`, `continueDay`...) | `x9e`, `$9.onmessage` | final del archivo |
| Crear el mundo | `D7e` -> `Y4e` -> `Z4e` / `Q4e` | 43028, 40818 |
| Cargar / leer el estado | `b7e` / `W9` | 42993, 43024 |
| Órdenes del mánager (alineación, fichajes, buzón...) | `K7e` -> `Y7e` -> `p0e` | 43154, 43159, 39501 |
| Avanzar un día | `G9` -> `g3e` -> `T2e` | 43057, 41041, 40276 |
| Partido pendiente del mánager | `s9` | 41129 |
| Preparar un partido (semilla, alineaciones, sede) | `W7` | 40206 |
| Elegir alineaciones | `lYe` / `Xqe` | 36124, 35242 |
| Partido en directo, set a set | `C3e` / `w3e` | 41166, 41172 |
| Clasificación | `W2` -> `X1` | 30907 |
| Plazas de ascenso y descenso | `G2` / `K2` | 30910, 30913 |
| Aplicar ascensos y descensos | `IVe` | 30990 |
| Cierre de temporada | `S2e`, llamado desde `T2e` | 40251 |
| ¿Es el club humano? | `fG` | 16701 |
| Clubes que controla la IA | `dG` | 16698 |

Los parámetros (puntos, plazas, premios) están en `balance-CGudAa9T.js`. La pantalla de liga es `League-BmqHUPzl.js`.

## 2. Datos del mundo

- 60 clubes en 6 divisiones de 10. Cada división juega 90 partidos de liga.
- El estado es un único objeto JSON: 4 MB al empezar y 7 MB tras una temporada.
- El simulador es un reductor: `(estado, petición) -> estado nuevo`.
- El azar sale de `worldSeed`: mismo estado y mismas órdenes dan el mismo resultado.

## 3. Qué impide hoy el multijugador

1. Hay un solo `playerClubId`; aparece 546 veces en el simulador.
2. La IA gestiona todos los demás clubes: ficha, cede, vende y cambia la inscripción.
3. El selector de alineación solo respeta la del club del jugador.
4. Varios datos personales están en la raíz del estado y no por club.

## 4. Lo que resuelve el parche

| Archivo | Qué es |
|---|---|
| `aplicar-parche.mjs` | Genera `sim.multi.mjs` a partir del simulador original, que no se modifica |
| `runtime-managers.js` | Código nuevo: cambio de mánager y funciones para el servidor |
| `sim.multi.mjs` | Simulador resultante (generado, no editar) |
| `servidor.mjs`, `sala.html` | Servidor y página de sala (punto 6). La página usa los estilos y dibujos del juego |
| `juego.mjs` | Sirve el juego desde `resources/app_src`, solo lectura |
| `liga-cliente.js`, `aplicar-parche-cliente.mjs` | Conexión de la interfaz original (punto 7) |
| `cliente/` | Módulos adaptados para la liga. Generados: no editar |
| `cliente-solo/` | Módulos del título y de los modos para uno (punto 13). Generados: no editar |
| `probar.mjs`, `probar-mercado.mjs`, `probar-duelos.mjs`, `probar-salida.mjs`, `probar-servidor.mjs`, `probar-duelos-servidor.mjs` | Pruebas |

Funciones principales que exporta `sim.multi.mjs`:

| Función | Uso |
|---|---|
| `addManager(estado, clubId, nombre)` | Entra un humano en un club que llevaba la IA |
| `runCommand(estado, clubId, orden)` | Ejecuta una orden en nombre de ese club |
| `advanceDay(estado)` | Avanza un día. Si `days` es 0, `waitingFor` dice qué mánagers tienen decisiones pendientes |
| `managerView(estado, clubId)` | Estado visto por ese mánager, sin los secretos de los demás humanos |
| `resolveAbsent(estado, clubId)` | Resuelve las decisiones de un ausente: rechaza ofertas e inscribe al equipo como la IA |
| `listManagers(estado)` | Clubes con mánager humano |

### Cómo funciona
- El mánager activo sigue en la raíz del estado, como en el original. Los demás esperan en `state.managers[clubId]`.
- Datos separados: buzón, nombre, aspecto, plantilla del turno, patrocinadores, prensa, trayectoria, afición, club asociado, partido en directo, fases de pretemporada, negociaciones y ofertas de cesión.
- Cuando el código del mundo pregunta "¿es este el club del mánager?" y es de un humano, se cambia a ese mánager. Así cada aviso llega a su buzón.
- Las funciones personales (contratos, prensa, avisos...) se ejecutan una vez por mánager.
- El día no avanza mientras algún mánager tenga una decisión obligatoria.

### Resultados
250 días (una temporada completa y parte de la segunda) con cuatro mánagers:

| Comprobación | Todos en la misma división | En cuatro divisiones |
|---|---|---|
| Titulares disponibles que jugaron en liga | 486 de 486 | 497 de 497 |
| Mensajes de un club en el buzón de otro | 0 | 0 |
| Bloqueos o errores | 0 | 0 |
| Segunda pasada, guardando y recargando cada 20 días | mismo resultado | mismo resultado |

- Los únicos cambios de plantilla fueron fines de contrato, cedidos que vuelven, juniors del draft y huevos.
- Comprobar los mensajes ajenos solo cubre los que hablan de un Pokémon concreto (lesiones, contratos, evoluciones...).
- `probar-mercado.mjs`: en una subasta con pujas de dos humanos, el objeto y el aviso llegan solo al ganador. En un traspaso, A vende, B puja, A acepta y el Pokémon cambia de club.

### Límites conocidos
- Las pruebas rechazan las ofertas del buzón. Aceptar solo se ha probado en un traspaso entre humanos.
- En el draft con varios humanos en una división, solo uno eligió a mano; los demás lo dejaron en automático.
- En una subasta entre humanos, gana la orden que llega antes al servidor; no hay turnos.
- Si un traspaso a plazos es entre dos humanos, solo el comprador recibe el aviso de cada pago.
- El estado enviado incluye `worldSeed`. Un cliente modificado podría usarla para predecir resultados; sirve para jugar entre amigos, no para competir con desconocidos.
- No están probados la jubilación del mánager, ni el modo atleta.

## 5. Al entrar un mánager nuevo

`addManager` crea sus datos personales, cancela las pujas que la IA tenía abiertas en nombre del club y rompe sus convenios de club asociado. Las cesiones ya firmadas se mantienen y terminan con normalidad.

## 6. Servidor

Necesita Node (probado con la versión 26) y nada más.

| Orden | Efecto |
|---|---|
| `node servidor.mjs` | Arranca en `http://localhost:8787`, solo para este equipo |
| `node servidor.mjs --lan` | Además acepta conexiones de la red local |
| `--puerto N`, `--datos carpeta` | Cambian el puerto y la carpeta de partidas |
| `--juego ruta` | Ruta de `app_src`, si no está en `../resources` |
| `node probar-servidor.mjs` | Prueba automática con tres clientes |
| `node probar-duelos-servidor.mjs` | Prueba automática de partidos en directo |

El servidor tiene el único estado válido. Los clientes envían órdenes y reciben su vista.

- **Sala:** quien la crea recibe un código de 6 caracteres. Los demás eligen un club libre de su misma división (hasta 10 mánagers).
- **Clave:** cada mánager recibe una al entrar y el navegador la guarda para esa dirección. **Copiar mi clave** la muestra y **Volver con mi clave** la usa en otra dirección o navegador. El servidor solo guarda su huella, así que una clave perdida no se puede recuperar.
- **Listo:** vale para 1 a 7 días. El día avanza cuando todos están listos. Una decisión nueva cancela el "Listo" de ese mánager.
- **Plazo (opcional):** empieza cuando alguien está listo. Al vencer, avanza un día y se resuelven las decisiones de los ausentes.
- **Guardado:** en `partidas/CÓDIGO.json.gz`, tras cada día y un segundo después de cada orden.
- **Errores:** si una orden o un día falla a medias, se vuelve al último estado bueno.

### Peticiones
Todas bajo `/api`, en JSON. Las marcadas con * llevan `Authorization: Bearer CLAVE`.

| Petición | Uso |
|---|---|
| `GET /clubs` | Clubes para crear sala |
| `POST /rooms` | Crear: `managerName`, y opcionales `name`, `clubId`, `turnSeconds`, `duelSeconds`, `difficulty`, `lang`, `closed` (liga cerrada), `startMoney` (100000, 250000 o 0 = el del juego; solo en liga cerrada) |
| `GET /rooms/CÓDIGO` | Estado de la sala y clubes libres |
| `POST /rooms/CÓDIGO/join` | Entrar: `managerName`, `clubId` |
| `GET /rooms/CÓDIGO/state` * | Estado completo del juego visto por el mánager (unos 0,8 MB comprimido) |
| `GET /rooms/CÓDIGO/summary` * | Resumen para la página de sala |
| `POST /rooms/CÓDIGO/command` * | Orden del juego: `{"command": {"type": ...}}`. Con `base` (versión del cliente) devuelve además los cambios |
| `POST /rooms/CÓDIGO/sync` * | `{"base": N}`: cambios desde esa versión, o el estado entero si el servidor no la tiene |
| `POST /rooms/CÓDIGO/ready` * | `{"days": 1}` o `{"ready": false}` |
| `POST /rooms/CÓDIGO/duel` * | Partido en directo: `fixtureId` y `action` (`open`, `leave`, `set`, `auto`). Con `set`: `after` (sets ya vistos), `order`, `lockOrder`, `gimmickPolicy`, `focus` |
| `POST /rooms/CÓDIGO/settings` * | Abrir o cerrar la sala a nuevos: `{"open": false}` (solo quien la creó) |
| `POST /rooms/CÓDIGO/kick` * | Quitar a un mánager: `{"clubId": ...}` (solo quien lleva la sala) |
| `POST /rooms/CÓDIGO/leave` * | Dejar la liga: `{}` |
| `GET /rooms/CÓDIGO/wait?after=N` * | Avisos: responde con `tick` y `status` en cuanto algo cambia, o a los 25 s. `after` es el último `tick` recibido |

### Comprobado
- Tres clientes: crear, entrar, órdenes, 30 días, plazo vencido y reinicio brusco sin perder la partida.
- Se rechazan claves falsas, órdenes sobre otro club, el editor, avanzar por cuenta propia y peticiones mal formadas.
- La alineación rival no aparece en el estado que recibe cada mánager.
- 260 días con tres mánagers ausentes, incluida la inscripción de la segunda temporada, sin bloqueos.

### Para jugar por internet
Con un túnel rápido de Cloudflare, sin cuenta y sin abrir puertos del router. En dos ventanas de PowerShell que deben quedar abiertas:

1. `node servidor.mjs` (sin `--lan`)
2. `cloudflared tunnel --url http://localhost:8787`

La segunda muestra una dirección `https://….trycloudflare.com`. Esa es la que abren los demás; si le añaden `/sala` al final, van directos a la página de las ligas.

- **La dirección cambia cada vez que se arranca el túnel.** Antes de la primera sesión larga, cada mánager debe pulsar **Copiar mi clave** y guardarla. Con la dirección nueva, la pega en **Volver con mi clave**.
- Cualquiera con la dirección puede abrir la página y crear salas. Pásala solo a tus amigos y, cuando estén todos, pulsa **No admitir a más**.
- El servidor no usa respuestas abiertas (SSE), que los túneles rápidos no admiten.
- Para tener una dirección fija hace falta una cuenta de Cloudflare y un dominio propio.

No abras el puerto del router directamente: esa conexión iría sin cifrar.

## 7. La interfaz del juego

Se abre en el navegador con el botón **Jugar** de la sala (`/juego/#CÓDIGO`). Los demás mánagers no necesitan instalar nada.

- El servidor lee imágenes, sonidos y código de `resources/app_src` sin modificarlo, y sustituye los que están en `cliente/`.
- Cada acción se envía al servidor, que decide el resultado y devuelve solo lo que cambió (unos 70 ms en el mismo equipo).
- Los cambios de otros mánagers llegan solos.

### Diferencias con el juego original
- **Continuar** significa "estoy listo hasta mi próximo partido" (máximo 7 días).
- **El día de partido**, Continuar abre el partido, como en el original. Si no lo juegas en directo, se juega al avanzar el día con la alineación de Club › Táctica, y después aparece **Ver mi partido** con la repetición.
- **Crecimiento, lesiones e ingresos** del partido se aplican al cerrar el día, no en la pantalla de resultado.
- **Los partidos del filial** no detienen Continuar: se juegan solos. El día de uno de ellos puedes abrirlo desde el calendario o la portada.
- **No disponible:** guardar o cargar partidas locales, editor, retirarse, modo atleta y servicios en línea (cuenta, ranking, chat, mercado mundial). La página tiene bloqueada la conexión con otros servidores.

### Comprobado
- Todas las pantallas y pestañas del club abren sin errores.
- Temporada completa (261 días, tres mánagers por HTTP): la copia del cliente, actualizada solo con cambios parciales, coincide siempre con el estado del servidor.
- En el navegador: órdenes, cartas, rueda de prensa, ceremonias, repetición de partidos, duelo entre humanos, y draft juvenil por turnos entre dos humanos.

### Sin comprobar
- Conexión desde otro equipo con `--lan` o con un túnel real de Cloudflare (solo probado con un túnel simulado que retiene las respuestas), y pantallas de móvil.
- Copas de las divisiones altas y seleccionador de la Copa Next con una partida real.
- Muchas partidas avanzando a la vez.

### Si cambia el código
Tras editar `liga-cliente.js` o `aplicar-parche-cliente.mjs`: ejecutar `node aplicar-parche-cliente.mjs` y reiniciar el servidor.

## 8. Partidos en directo

Cada mánager ve el partido set a set en la pantalla original y, entre sets, puede cambiar el orden, meter suplentes y elegir el objetivo.

### Entre dos mánagers
- **Empezar:** pulsa **Ver partido**. El rival recibe un aviso y el botón **Jugar contra…**; el partido empieza cuando están los dos.
- **Entre sets:** el siguiente se juega cuando los dos han confirmado. El rival no ve tu orden hasta entonces, y puedes cambiarlo mientras esperas.
- **Plazo entre sets:** cuenta desde que uno confirma (5 minutos por defecto; se elige al crear la sala). Si se acaba, el otro equipo juega con el orden que tenía.
- **No esperar:** quien pulsa "Ir al resultado", "Saltar el partido" o está "Listo" deja el partido a su entrenador, que mantiene el orden.
- **Plazo del día:** cada set jugado lo alarga, para no cortar un partido. Si aun así vence, el partido se termina solo.

### Cómo funciona
- `state.duels[idPartido]` guarda el partido, quién está y lo confirmado. Se guarda en disco: si el servidor se reinicia, el partido sigue donde estaba.
- El resultado se ve enseguida, pero la liga lo registra al cerrar el día. Hasta entonces los participantes no se pueden vender ni cambiar de objeto.
- Si un mánager humano no estaba activo, la IA le reordenaba el equipo entre sets. Corregido: los dos conservan su orden.

### Comprobado
- Un partido en directo sin cambios da exactamente el mismo resultado que el simulado al avanzar el día (10 partidos, 2 de ellos entre humanos).
- Por HTTP: órdenes no válidas, plazo agotado, rival ausente, plazo del día vencido y servidor caído a mitad de partido.
- En el navegador, con dos mánagers: duelo completo, cambio de orden, recarga a mitad de partido, plazo agotado y salto al resultado.

### Sin comprobar
- Copas de las divisiones altas y copa de dobles en directo (sí se han probado, solo en el simulador, 6 partidos de academia y 2 de copa).

## 9. Cuando un mánager se va

En la página de la sala, quien la lleva tiene el botón **Quitar** junto a cada mánager, y todos tienen **Dejar la liga**. Los dos piden confirmación.

- La IA lleva el club desde ese momento, con su plantilla, dinero, personal y patrocinadores. Nadie vuelve a esperarle.
- Se anulan sus ofertas, pujas y fichajes acordados que aún no habían llegado. Si tenía un partido a medias, lo sigue la IA.
- Su historial personal (cartas, trayectoria, pokédex, afición) se pierde, y su clave deja de valer.
- El club queda libre para otra persona, tal como esté, si sigue en la división de quien lleva la sala y la sala está abierta.
- Si se va quien lleva la sala, pasa a llevarla el siguiente mánager. El último no puede irse.

### Comprobado
- 18 relevos en 14 meses de liga (se va uno, la IA lleva el club 12 días y entra otro), sin bloqueos.
- Irse con cada tipo de carta pendiente, en pleno draft juvenil, ganando una subasta, con el rival esperando y a mitad de un duelo.
- Por HTTP y en el navegador: quitar, irse, relevo de quien lleva la sala, clave anulada y reinicio del servidor.

## 10. Liga cerrada

Se elige al crear la sala, en **Formato**, y no se puede cambiar después. Es la opción marcada por defecto; la otra es el formato original.

- 10 equipos, siempre los mismos: los mánagers y, en las plazas que sobren, bots. 18 jornadas.
- Se juega en la 1.ª división, de la que nadie baja y a la que nadie sube. Por eso valen sin cambios los premios altos y la Copa Masters.
- Los otros 50 clubes siguen existiendo para el mercado y las copas, y entre ellos sí hay ascensos y descensos. La pantalla de liga solo muestra la vuestra.
- Todos, también quien crea la sala, reciben un club ya formado de 1.ª. En el formato original, quien crea la sala empieza con una plantilla de principiante en la 6.ª.
- **Pokémon iniciales:** nadie empieza con legendarios ni con evoluciones finales, tampoco los que nunca evolucionan (Lapras, Tauros…). Vale para vuestros 10 clubes, los otros 50, los agentes libres y los clubes de otras regiones. Los Pokémon de vuestros 10 clubes se reparten para que todos empiecen parejos (un 6 % como mucho entre el mejor y el peor en los 3 mundos medidos).
- Después el juego sigue normal: evolucionan jugando, y los legendarios y las formas finales pueden ir llegando más adelante.
- **Dinero inicial:** se elige al crear la liga y es igual para los 10 clubes: 100.000 G (por defecto), 250.000 G o el del juego (cerca de 1.000.000 G, distinto en cada club). Las demás divisiones no empiezan con más que vosotros; los clubes de otras regiones tienen hasta unos 300.000 G con la opción de 100.000. Solo afecta a ligas nuevas.
- Con 100.000 G, un club sin atender no llegó a deber dinero en los 168 primeros días (2 mundos probados).

### Comprobado
- `node probar-cerrada.mjs 3`: tres temporadas con dos mánagers ausentes, sin bloqueos y con los mismos 10 clubes.
- En tres mundos distintos, entre el club más fuerte y el más débil hay un 4-7 % de diferencia al empezar.

### Sin comprobar
- El equilibrio con personas jugando a fondo durante varias temporadas.
- Alguna guía o noticia del juego puede seguir hablando de ascensos.

## 11. Español

El juego sale en español sin elegir nada, también en las ligas ya creadas. Lo que aún no está traducido aparece en inglés.

- **Traducido (5.195 de 6.545 textos):** título, nueva partida, menús, inicio, buzón y cartas, calendario, clasificación, partidos, fichajes, agentes, tienda y subasta, todo Club, ruedas de prensa, fuera de temporada, mensajes de error, ajustes, logros, mejores tiempos, y nombres de tipos, naturalezas, ligas y copas. Además, los nombres y efectos de los movimientos, objetos y habilidades. Los que faltan son casi todos de partes que no se usan en la liga compartida (modo deportista, sesión de Google, chat mundial, mercado mundial, crear partida en solitario).
- **También traducido, aparte de esos textos:** lo que dicen los comentaristas (unas 1.280 frases) y los agentes (unas 670), los tutoriales emergentes, la guía para empezar, la entrega de trofeos, las ruedas de prensa y los titulares y comentarios de la afición.
- **En inglés todavía:** la lista de novedades de cada versión, las marcas de los patrocinadores y casi toda la carrera de jugador (unos 1.000 textos).
- **Botones escondidos:** la carrera de deportista (en la previa del partido) y los partidos privados (en Inicio), porque no funcionan en la liga compartida.
- Los nombres de los Pokémon y de los clubes no se traducen.
- Nombres oficiales: `es/16-oficiales.txt`. Los nombres y las descripciones de las habilidades vienen de PokéAPI (pokeapi.co), descargados una vez; el juego no se conecta a esa página. Los efectos de movimientos y objetos están traducidos del texto del juego.
- PokéAPI no incluye los 33 movimientos Gigamax: esos nombres están escritos de memoria y alguno puede no ser el oficial.

### Corregir o añadir textos
Los textos están en `es/*.txt`, uno por línea: `clave: texto`, dentro de su `[sección]`.

- Ajustes, logros y mejores tiempos: `es/18-ajustes.txt`.
- Tutoriales, trofeos y guía: `es/17-tutoriales.txt`.
- Comentaristas, agentes, afición y prensa: `es/frases/`. Ahí cada línea es `frase inglesa => frase española`; cambia solo la parte española.
- Conserva las palabras entre llaves, como `{name}`. En los plurales, separa las dos formas con ` || `.
- `node es/cargar.mjs` revisa los archivos; con `--falta`, lista lo que queda de las secciones empezadas.
- Para aplicar los cambios: `node aplicar-parche.mjs`, `node aplicar-parche-cliente.mjs` y reiniciar el servidor. Con `--en` en las dos órdenes, el juego vuelve a salir en inglés.
- Un texto mal escrito no rompe nada: se avisa y sale en inglés.

## 12. Orden de trabajo

1. Hecho: separar los datos por mánager y respetar su plantilla y alineación.
2. Hecho: servidor con salas, "Listo", plazo y guardado.
3. Hecho: conectar la interfaz del juego.
4. Hecho: partidos en directo con decisiones entre sets.
5. Hecho: quitar a un mánager o dejar la liga; la IA lleva el club.
6. Hecho: liga cerrada de 10 equipos.
7. Hecho: traducción de menús, partidos, cartas, fichajes, tienda, Club y errores.
8. Hecho: nombres oficiales y efectos de movimientos, objetos y habilidades.
9. Hecho: quien se une a una liga ya creada puede ver sus partidos y repeticiones (antes la pantalla podía quedarse en "Recibiendo el resultado…").
10. Hecho: traducción de comentaristas, agentes, tutoriales, guía y entrega de trofeos.
11. Hecho: traducción de ajustes, logros, mejores tiempos, afición y ruedas de prensa.
12. Hecho: pantalla de título con los tres modos; la liga privada es una tarjeta más.

## 13. Título y modos para uno

`http://localhost:8787` abre la pantalla de título del juego. En **Nueva partida** hay tres tarjetas:

- **Carrera de mánager** y **Carrera de jugador:** las del juego original, para uno solo.
- **Carrera de mánager privada:** la liga con amigos. Sus botones llevan a crear una liga, unirse con un código o continuar una que ya tengas.

La página de las ligas está en `/sala`, y desde ella **Menú principal** vuelve al título. El programa `.exe` no cambia: la tarjeta solo sale en el navegador.

- **Partidas para uno:** se guardan en el navegador, no en el servidor, y van aparte de las del `.exe`. Dependen de la dirección: con un túnel nuevo no aparecen. Para jugar solo, usa siempre `http://localhost:8787`.
- **Sin conexión con otros servidores:** cuenta, clasificaciones en línea, chat y mercado mundial no funcionan.
- El simulador de estos modos se ejecuta en el navegador de cada uno y no carga el servidor.

### Comprobado
En el navegador: las tres tarjetas; crear una liga con el nombre ya escrito y volver al título; y empezar las dos carreras originales y avanzar unos días. En la de mánager, además, recargar y **Continuar**.

### Sin comprobar
Una temporada entera de los modos para uno en el navegador, y pasar una partida del `.exe` al navegador.
