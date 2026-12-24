# Modo teléfono
Objetivo: jugar Salitre acostado, manejando con la inclinación. Rama `feat/telefono`. Pruebas: `tests/telefono.spec.js`.
Entrega: publicar lo decide el usuario.

## Specs
- S1. "que el acelerador sea automático cuando sea el teléfono y en la pantalla solamente queden el botón de nitro y de frenar"
- S2. "movemos el teléfono para la izquierda, para la derecha, va para la derecha el vehículo, para la izquierda, va para la izquierda"
- S3. Acostado, "que pueda como cubrir completamente"
- S4. El derrape sale de frenar doblando (aprobado con "Como tu dices dale")
- S5. Sin permiso de movimiento vuelven las flechas

## Tasks
- [x] T1 (S1 a S5) controles, permiso, aviso de girar, pantalla completa, pantalla encendida y menús acostados. Ruta: inline
- [ ] T2 sentir la inclinación en un teléfono de verdad y ajustar `DEAD` y `FULL` en `src/game/phone.js`

## Log
- L1 (2026-12-24) "Tú sabes que estaba pensando en que cuando lo abran por la pantalla se puede, en vez de frente al teléfono, para que pueda como cubrir completamente y que el acelerador sea automático cuando sea el teléfono y en la pantalla solamente queden el botón de nitro y de frenar y que tú lo vas moviendo por los gestos del teléfono. O sea, movemos el teléfono para la izquierda, para la derecha, va para la derecha el vehículo, para la izquierda, va para la izquierda, freno, un botón en la pantalla."
- L2 (2026-12-24) En iPhone no hay pantalla completa para páginas ni se puede acostar por código: se pide girarlo y se ofrece agregarlo a la pantalla de inicio. Simulado con eventos; falta un teléfono real.
- L3 (2026-12-24) Joel, en su teléfono: "Dobla mucho". `DEAD` 1.5 → 2, `FULL` 26 → 38 y curva 1.25 → 1.3: a 10° el volante baja de 27 % a 14 % y a 20° de 70 % a 41 %. Derrapar frenando pide unos 20° en vez de 13°. Falta que lo vuelva a sentir en su teléfono.
