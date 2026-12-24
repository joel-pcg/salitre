# Arquitectura

## Mapa de `src/`

| Carpeta | Responsabilidad | Para empezar a leer |
| --- | --- | --- |
| `core/` | Matemática, azar con semilla, guardado local y el estado compartido | `game.js` |
| `config/` | Datos: carros, modos, ambientes y rivales | `data.js` |
| `world/` | La pista y todo lo que la rodea: terreno, ciudad, vegetación, túnel y rampas | `track.js` |
| `cars/` | Carrocerías, pintura y vidrios | `model.js` |
| `physics/` | Jugador, demás carros, choques, vuelcos y objetos sueltos | `collisions.js` |
| `ai/` | Personalidad de los rivales y piloto automático | `rivals.js` |
| `game/` | Partida: arranque, reglas, garaje, ambiente, repetición y bucle | `loop.js` |
| `story/` | Personajes, capítulos y escenas | `story.js` |
| `render/` | Escena, postproceso y cámaras | `draw.js` |
| `audio/` | Motor, golpes y música, sintetizados con Web Audio | `audio.js` |
| `ui/` | Menú, botones y marcador | `hud.js` |
| `fx/` | Humo, chispas y marcas de goma | `particles.js` |
| `dev/` | `window.SALITRE`, la puerta que usan las pruebas | `api.js` |

## Un cuadro del juego

`game/loop.js` lleva el ritmo:

1. `frame` mide el tiempo real y llama a `advance`.
2. `advance` aplica la cámara lenta y parte el tiempo en pasos de 12.5 ms como máximo.
3. `step` mueve al jugador, a los demás carros y a los objetos, y resuelve los choques.
4. `visuals` coloca los modelos, las partículas y la cámara.
5. `draw`, en `render/draw.js`, dibuja la escena y aplica el postproceso.

La simulación no depende del dibujo. Por eso las pruebas corren carreras completas en segundos.

## Las pistas

Cada pista es una ficha en `config/tracks.js`: trazado, terreno, ciudad, túnel, letreros, luz y atajo. `world/` lee la ficha elegida una sola vez, al cargar. Para cambiar de pista se guarda la nueva y se recarga la página; así no hace falta desmontar el mundo.

- `?pista=la` en la dirección abre una pista sin guardarla. Lo usan las pruebas.
- Los récords van por pista: `recordKey('lap')`. La isla conserva los nombres de siempre.
- La historia siempre se corre en la isla.

La ciudad y los árboles de la isla salen de `world/city.js` y `world/vegetation.js`. Si la ficha trae `zones`, no se ponen: la pista arma su propio paisaje. Los Ángeles lo hace por tramos, con las piezas de `world/cityKit.js`: `laDowntown.js` (centro), `laFreeway.js` (autopista), `laHills.js` (mirador, observatorio y letras) y `laCoast.js` (playa y muelle).

Para sumar una pista, agrega su ficha a `TRACKS`. No metas coordenadas de una pista dentro de `world/`.

## La cámara de acción

Los choques, saltos y trompos se filman desde el medio de la vía, donde pasan carros. `render/cameraGuard.js` sabe qué ocupa cada punto. `crashCamera`, en `physics/wrecks.js`, tiene una lista de tomas y usa la primera libre desde donde se vea al protagonista. Si viene un carro, sube para que pase por debajo; si no alcanza, corta a otra toma en vez de cruzar por dentro.

## El teléfono

`game/phone.js` lee la inclinación (`deviceorientation`) y la convierte en volante con `tilt`. Usa hacia dónde queda «arriba» y no la brújula. El centro es como esté el teléfono al arrancar. El permiso solo se puede pedir al tocar un botón; mientras contesta, o si el teléfono está de pie, `game.hold` detiene el juego. Sin permiso o sin sensor salen las flechas. `game/input.js` decide cuándo el freno derrapa. La inclinación solo funciona en `https` o en `localhost`.

## Coordenadas de pista

Casi todo se ubica con dos números en vez de `x, z`:

- `s`: metros recorridos a lo largo del centro de la vía. Da la vuelta en `trackLength`.
- `d`: metros hacia el lado, desde el centro. El muro queda en `±WALL`.

`trackAt(s, d, out)` los convierte a posición del mundo. `deltaS(a - b)` da la distancia corta entre dos puntos de la vuelta.

El jugador se simula en coordenadas del mundo. Los demás carros se simulan en `(s, d)` y pasan al mundo solo para chocar.

## Los atajos

Cada pista puede tener un atajo, descrito en su ficha (`shortcut` en `config/tracks.js`): trazado, ancho, superficie y obstáculos. `world/shortcut.js` lo convierte en camino. El dibujo depende de `surface`:

- `'tierra'`, La Cañada: `world/shortcutScene.js`. Con lluvia es lodo.
- `'canal'`, en Los Ángeles: `world/canalScene.js`. Se entra saltando (`jump`), tiene taludes y puentes con pilares. Con lluvia corre agua por el centro (`flow`).

Las piezas comunes están en `world/shortcutKit.js`.

La pared del canal se sube y se baja en todo su largo, sin chocar: `cutLift` da la altura, `cutTilt` la inclinación y `cutEdge` hasta dónde llega el jugador. Como ese piso se dobla, el carro no se apoya en su centro: `settle` (`physics/stance.js`) mide el piso bajo cada rueda y bajo los parachoques, y de ahí salen la altura y la inclinación, para el jugador y para los rivales.

Para salir volando están las rampas, `kickers` en la ficha. El vuelo se calcula al despegar (`startLeap`, en `physics/player.js`): la velocidad decide altura y distancia, y el volante elige el carril en el aire. `fx/landing.js` dibuja en el piso, justo debajo del carro, su sombra con la silueta real: en lo alto no se ve, y al bajar aparece y se define hasta juntarse con él. `touchDown` resuelve la caída, limpia o torcida, e `impact` le da el peso: resortes, sacudida, un instante de tiempo frenado, chispas, polvo y sonido. `inFlight` mantiene despejado el pasillo de vuelo. Los rivales no usan las rampas.

- **Todo sigue contando en `s` de la vía.** Cada punto del atajo sabe a qué metro de la vía equivale. Por eso las posiciones, las vueltas y el radar funcionan sin saber que existe.
- **`cut` dice por dónde va cada quien.** Si `player.cut` o `a.cut` es verdadero, `d` se mide desde el centro del atajo. Para ubicar algo usa `roadAt(cut, s, d, out)` y para saber dirección, altura y ancho, `roadFrame`.
- **Dos carros en caminos distintos pueden tener la misma `s`.** Antes de comparar distancias, pregunta con `sameRoad(a, b)`.
- **En las bocas se puede estar en los dos caminos.** `mouthWalls` mide cada esquina del carro contra ambos y manda aquel en que está más adentro.

Con lluvia (`isWet()`), la tierra es lodo: menos agarre, menos freno y un tirón lateral que depende del lugar, no del azar. Los charcos están en `mudPools`, y la física y el shader leen los mismos números.

### Objetos del atajo

Todo lo que el carro puede tocar en un atajo choca. Hay dos familias:

- **Fijos:** `solidPost` o `solidBox`. Rocas, pilares y puntas detienen el carro; los de `SOFT`, como los letreros, ceden y se caen.
- **Sueltos:** `addProp`. Troncos, piedras y tanques frenan según `slow` y salen volando según `up`.

`SALITRE.ghosts()` lista las piedras que asoman sin cuerpo, y una prueba exige que esté vacía.

## Estado compartido

Un módulo ES no puede modificar una variable que importa de otro. Lo que más de un módulo necesita cambiar vive en el objeto `game`, en `core/game.js`. Lo que solo cambia su propio módulo se queda en él y se exporta.

## El orden de los módulos importa

Los módulos de `world/` arman la escena al cargarse y consumen números de un generador con semilla. Si cambia el orden de `src/main.js`, la isla sale distinta: otros edificios, otros árboles. Para sumar contenido sin mover lo demás, ponlo después de lo que ya existe.

## Abreviaturas frecuentes

El código nació compacto y conserva nombres cortos en las variables locales y en los campos de los carros:

| Nombre | Significado |
| --- | --- |
| `player.vf`, `player.slip` | Velocidad hacia adelante y ángulo de derrape del jugador |
| `a.v`, `a.vl` | Velocidad a lo largo de la vía y de lado |
| `a.td` | Carril al que quiere ir |
| `cut`, `ci` | Si va por el atajo, y en qué punto de él |
| `a.hit` | Segundos que le quedan sin control tras un golpe |
| `a.w` | Cuerpo rígido, si está volcado |
| `hy`, `vy`, `air` | Altura sobre la vía, velocidad vertical y si va en el aire |
| `rel` | Velocidad con que se cierran dos carros en el punto de contacto |

## Lo que sigue

- **Ciudad propia para Los Ángeles.** Hoy usa los edificios y árboles de la isla.
- **Más de un atajo por pista.** `world/shortcut.js` describe uno solo. Para tener varios, `cut` debe pasar de sí o no a decir cuál.
- **Modelos glTF.** `cars/model.js` devuelve un objeto con el grupo, la pintura y las ruedas. Un cargador que devuelva lo mismo puede reemplazarlo carro por carro.
