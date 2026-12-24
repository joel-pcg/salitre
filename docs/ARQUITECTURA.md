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

## Coordenadas de pista

Casi todo se ubica con dos números en vez de `x, z`:

- `s`: metros recorridos a lo largo del centro de la vía. Da la vuelta en `trackLength`.
- `d`: metros hacia el lado, desde el centro. El muro queda en `±WALL`.

`trackAt(s, d, out)` los convierte a posición del mundo. `deltaS(a - b)` da la distancia corta entre dos puntos de la vuelta.

El jugador se simula en coordenadas del mundo. Los demás carros se simulan en `(s, d)` y pasan al mundo solo para chocar.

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
| `a.hit` | Segundos que le quedan sin control tras un golpe |
| `a.w` | Cuerpo rígido, si está volcado |
| `hy`, `vy`, `air` | Altura sobre la vía, velocidad vertical y si va en el aire |
| `rel` | Velocidad con que se cierran dos carros en el punto de contacto |

## Lo que sigue

- **Pistas como datos.** Hoy la isla está escrita dentro de `world/`. Para tener varias pistas, cada una debe ser una definición (trazado, bioma, ciudad, vegetación y cordillera) y `world/` debe construirla y desmontarla.
- **Atajos.** Necesitan ramas en la pista: hoy `s` asume un solo camino.
- **Modelos glTF.** `cars/model.js` devuelve un objeto con el grupo, la pintura y las ruedas. Un cargador que devuelva lo mismo puede reemplazarlo carro por carro.
