# Pista de Los Ángeles
Objetivo: segunda pista jugable, inspirada en Los Ángeles, con su propio atajo. Rama `feat/pista-los-angeles`.
Entrega: `ask-on-risk`; publicar (push, merge) lo decide el usuario. Pruebas: `npm test` con `CHROMIUM_PATH` apuntando a Chrome.

## Specs
- S1. "con el tema de atajo igual los objetos que salgan allí tienen que tener los colliders y las físicas": todo objeto al alcance del carro en un atajo choca y reacciona. Vale para La Cañada y para el canal.
- S2. Etapa 1: preparar el juego para varias pistas. La isla queda idéntica (mismos objetos, misma carrera simulada).
- S3. Etapa 1: Los Ángeles se maneja completa, "todavía sin decorar": circuito de unos 5 km con centro, autopista, mirador y costa.
- S4. Etapa 1: selector de pista en el menú y récords separados. Pista abierta desde el principio; la historia sigue en la isla.
- S5. Etapa 2: atajo por un canal de concreto, con rampa de entrada y pilares; con lluvia baja agua por el centro.
- S8. La pared del canal se sube y se baja. Del canal a la autopista se sale por rampas fijas, visibles, con el vuelo despejado y una caída que se sienta (reemplaza el salto desde la pared, ver L6).
- S6. Etapa 3: ciudad por zonas, sin marcas; letras gigantes SALITRE en la loma.
- S7. Etapa 4: lluvia, ajustes y publicar.

## Tasks
- [x] T1 (S1) choques y física de los objetos de La Cañada. Ruta: inline. RED: 18 piedras y 1 poste se atravesaban. GREEN: 18 pruebas
- [x] T2 (S2) pista como datos, isla idéntica. Ruta: inline. 28,718 objetos antes y después, 0 movidos; misma carrera
- [x] T3 (S3, S4) Los Ángeles manejable, selector y récords. Ruta: inline. Vuelta del piloto: 75.5 s; 2 carreras y 1 persecución completas
- [x] T4 (S5, S1) el canal. Ruta: inline. Piloto: gana 0.97 s en seco, pierde 0.37 s con lluvia (premio 30% nitro). 100,800 pasos al azar sin salirse; 3 partidas completas. Isla: 0 objetos movidos
- [x] T7 (S8) la pared del canal como rampa. Ruta: inline. Piloto por el canal: gana 0.77 s en seco, pierde 0.28 s con lluvia
- [x] T8 (S8) rampas, control en el aire y caída pesada. Ruta: inline. Seco, contra la autopista: canal entero 0.76 s mejor, rampa 2 0.66 s mejor, rampa 1 0.25 s peor
- [x] T9 (S8) carro apoyado en sus cuatro ruedas y sombra de caída. Ruta: inline. Hundimiento máximo en la pared: de 172 cm a 0
- [x] T5 (S6) la ciudad por zonas. Ruta: sesión aparte, unida en 23edee2. Isla: 0 objetos movidos; 2 carreras y 1 persecución completas; el dibujo no cuesta más que antes. Sin probar en teléfono
- [ ] T6 (S7) lluvia, ajustes y publicar

## Log
- L1 (2026-12-24) Pedido original: "crear otras pista donde correr tipo, monaco, alemania los angeles obviamente con sus respetivos atajos y eso". Diseño aprobado con: "Dale etapa 1 / co el tema de atajo igual los objetos que saln alli tiene que tener el colaiders y las fisicas.."
- L2 (2026-12-24) Etapa 1 terminada. El canal reserva la franja x 470..770, z < 440 en la ficha (`city.skip`). Siguiente: T4.
- L3 (2026-12-24) "Dale al canal". Etapa 2 terminada. Siguiente: T5, la ciudad propia.
- L4 (2026-12-24) Pedido: "deberias ajustar la camara para que no traspase ningun objeto cuando llega el momento de hace el slow motion ya sea por salto o por chocar uno cualquiera". Medido con rayos contra la geometría: antes 9 de 688 cuadros con problemas; después 0 de 1,021.
- L5 (2026-12-24) Pedido: "que no haya como un collider con las paredes, sino que pueda como subir por la pared y saltar y caer en la pista de nuevo". Es S8, T7.
- L6 (2026-12-24) Después de jugarlo: "traspase un letrero y choque con una palma y cai suave no cai como deberia caer [...] cunado entre al canal y de una vez quise saltar me choco y luego en una zona especifica fue que me permitio saltar, quizas debamos en vez de hacer una rampa de la pared poner una rampa especifica en el canal que salte y salga adelante o junto con los demas ya eso depede de como se maneje". Reproducido: saltaba en 940 y 980, no en 860, 900 ni 1020; 17 objetos en el camino del vuelo.
- L7 (2026-12-24) "ajustar el canal no tiene las phisicas adecuadas como es que el carro puede tener la mitad adentro de la pared si se pega mucho jajjaa hay q arreglar eso. y el circulo deberia ser un tipo de shadow que sale que refleja al vehiculo cayendo". Causa: el carro se apoyaba solo en su centro y se inclinaba al revés que la pared. De paso se corrigió la altura del despegue, que sumaba rampa y talud.
- L8 (2026-12-24) "mientras más lejos está, no se ve la sombra. Mientras más cercano está cayendo, debería ir visualizándose. Como la vida real [...] la sombra no puede tener un punto ya específico, sino tiene que ir avanzando con el carro, con el vehículo, y caer justamente donde cae el vehículo". Reemplaza la marca fija y el aviso rojo. La ciudad (T5) se hace aparte, en la rama de la sesión "ciudad-la".
- L9 (2026-12-24) "Únela": la ciudad entra a `feat/pista-los-angeles`. Siguiente: T6.
