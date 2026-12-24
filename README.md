# Salitre

Carreras callejeras en 3D para el navegador, en una isla caribeña inventada. Hecho con [Three.js](https://threejs.org) y JavaScript, sin motor de juego: la física, los choques, los rivales, los shaders, los carros y la música están escritos en este repositorio.

| | |
| --- | --- |
| ![Malecón de noche](docs/img/noche.jpg) | ![Malecón al atardecer](docs/img/tarde.jpg) |
| ![La loma con lluvia](docs/img/lluvia.jpg) | ![Una patrulla contra un colmado](docs/img/choque.jpg) |

## Jugar

Requiere Node 20 o más nuevo y un navegador con WebGL 2.

```bash
npm install
npm run dev
```

Abre la dirección que sale en la terminal.

| Tecla | Acción |
| --- | --- |
| WASD o flechas | Manejar |
| Espacio | Freno de mano, para derrapar |
| Shift | Nitro |
| C | Cambiar de cámara |
| R | Volver a la vía |
| M | Música |
| P | Pausa |
| T | Que maneje el piloto automático |
| V | Prender o apagar la cámara de choques |

También funciona con control y en el teléfono. Ahí se juega acostado: acelera solo, doblas inclinando el teléfono y en la pantalla quedan el freno y el nitro. Si frenas mientras doblas, el carro derrapa. En iPhone, para verlo a pantalla completa, agrégalo a la pantalla de inicio.

## Qué trae

- **Dos pistas:** la isla y Los Ángeles, cada una con sus récords.
- **Cuatro modos:** historia de seis capítulos, carrera contra cinco rivales, persecución policial y contrarreloj.
- **Cuatro ambientes:** día, tarde, noche y lluvia.
- **Garaje:** mejoras de potencia y estilo que se compran con lo que ganas.
- **Atajos con riesgo:** en la isla, La Cañada, un camino de tierra que con lluvia se vuelve lodo. En Los Ángeles, el canal: se entra saltando, se cruza a fondo entre pilares, y con lluvia trae agua. Adentro hay dos rampas que te mandan volando de vuelta a la autopista. Ahorran tiempo si los cruzas limpio; los rivales también los toman.
- **Rivales con carácter:** cada uno maneja distinto y guarda rencor si le pegas.
- **Choques físicos:** contorno real por modelo, vuelcos, abolladuras donde fue el golpe y objetos que se tumban.
- **Nitro que premia manejar bien:** rozar, derrapar e ir a rebufo cargan. Los choques seguidos no dan nada.

## Comandos

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Genera el sitio estático en `dist/` |
| `npm run preview` | Sirve `dist/` para revisarlo |
| `npm test` | Pruebas en un navegador real, con carreras simuladas |
| `npm run format` | Da formato al código con Prettier |

La primera vez que corras las pruebas necesitas el navegador: `npx playwright install chromium`.

## Publicarlo en GitHub Pages

1. En el repositorio, ve a **Settings → Pages** y en **Source** elige **GitHub Actions**.
2. Haz push a `main`.

El flujo de `.github/workflows/deploy.yml` corre las pruebas y publica el sitio.

## Cómo está organizado

El código vive en `src/`, separado por responsabilidad. La guía está en [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md).

## Créditos y licencia

Las texturas son de dominio público (CC0). El detalle está en [CREDITOS.md](CREDITOS.md). El código está bajo la licencia [MIT](LICENSE).
