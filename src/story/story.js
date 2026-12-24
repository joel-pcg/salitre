import { game } from '../core/game.js';
import { $, calm, clamp, cos, fmt, max, min, sin, store } from '../core/util.js';
import { cam } from '../render/renderer.js';
import { H, W } from '../render/post.js';
import { deltaS, trackLength } from '../world/track.js';
import { audioCtx, beep, initAudio } from '../audio/audio.js';
import { player, settings } from '../game/state.js';
import { applyBuild, money } from '../game/garage.js';
import { setAmbience } from '../game/ambience.js';
import { bigMessage, clearAgents, openMenu, placeCar, spawnAgent, startRace } from '../game/session.js';
import { currentRank, earnings, finish, showPanel } from '../game/rules.js';
import { bot } from '../ai/autopilot.js';

/* ---------- Historia: La lista de Nena ---------- */
/* retratos originales dibujados con SVG */
const face = (o) => {
  const id = 'g' + o.k,
    s = o.skin,
    d = o.dark;
  return `<svg viewBox="0 0 120 120" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" x2="1" y2=".4"><stop offset="0" stop-color="${s}"/><stop offset=".62" stop-color="${s}"/><stop offset="1" stop-color="${d}"/></linearGradient><linearGradient id="${id}b" x2="0" y2="1"><stop stop-color="${o.bg[0]}"/><stop offset="1" stop-color="${o.bg[1]}"/></linearGradient></defs><rect width="120" height="120" fill="url(#${id}b)"/>${o.back || ''}<path d="M10 122c2-24 20-31 38-34h24c18 3 36 10 38 34z" fill="${o.cl}"/><path d="M72 88c18 3 36 10 38 34H82z" fill="#000" opacity=".2"/><path d="M49 74v17c5 8 17 8 22 0V74z" fill="${d}"/><path d="M36 50c0-22 11-31 24-31s24 9 24 31c0 20-11 37-24 37S36 70 36 50z" fill="url(#${id})"/><ellipse cx="36" cy="55" rx="4" ry="7" fill="${s}"/><ellipse cx="84" cy="55" rx="4" ry="7" fill="${d}"/><path d="M43 47q6-4 12-1M65 46q6-3 12 1" stroke="${o.br}" stroke-width="${o.bw || 2.6}" fill="none" stroke-linecap="round"/><path d="M44 54q5.500-4.500 11 0q-5.500 3.500-11 0zM65 54q5.500-4.500 11 0q-5.500 3.500-11 0z" fill="#f8f3ea"/><circle cx="50" cy="53.600" r="2.500" fill="#2a1a12"/><circle cx="70.500" cy="53.600" r="2.500" fill="#2a1a12"/><path d="M60 54l-3.500 11q3.500 2.500 7 0" stroke="${d}" stroke-width="2.200" fill="none" stroke-linecap="round"/><path d="${o.mouth || 'M51 74q9 5 18 0'}" stroke="${o.lip || '#7d3a30'}" stroke-width="2.800" fill="none" stroke-linecap="round"/>${o.top}</svg>`;
};
const curls = (c, l) => l.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`).join('');
const CHARACTERS = {
  yo: {
    n: 'Tú',
    svg: `<svg viewBox="0 0 120 120" aria-hidden="true"><defs><linearGradient id="hv" x2="1" y2="1"><stop stop-color="#0d2229"/><stop offset=".5" stop-color="#2f6f7c"/><stop offset="1" stop-color="#e98a55"/></linearGradient></defs><rect width="120" height="120" fill="#7a4a39"/><path d="M12 122c2-20 18-28 34-30h28c16 2 32 10 34 30z" fill="#1c3138"/><path d="M26 58c0-28 14-42 34-42s34 14 34 42c0 24-10 38-34 38S26 82 26 58z" fill="#efe6d6"/><path d="M72 18c14 6 22 20 22 40 0 24-10 38-34 38 20-8 22-50 12-78z" fill="#000" opacity=".16"/><path d="M54 16h12v24H54z" fill="#ff5b45"/><path d="M32 48q28-10 56 0q3 14-3 22q-25 8-50 0q-6-8-3-22z" fill="url(#hv)"/><path d="M38 52q14-5 24-4l-8 18q-10 0-15-3z" fill="#fff" opacity=".2"/><path d="M48 82h24" stroke="#1c3138" stroke-width="4" stroke-linecap="round"/></svg>`,
  },
  mireya: {
    n: 'Mireya, mecánica',
    svg: face({
      k: 'm',
      skin: '#a9683f',
      dark: '#7b4527',
      bg: ['#2f8d85', '#174d52'],
      cl: '#33566e',
      br: '#1d120d',
      lip: '#8e3434',
      mouth: 'M50 73q10 7 20-1',
      back: curls('#20130e', [
        [34, 32, 15],
        [28, 50, 14],
        [30, 68, 12],
        [86, 32, 15],
        [92, 50, 14],
        [90, 68, 12],
        [60, 20, 20],
        [45, 22, 15],
        [76, 22, 15],
      ]),
      top:
        curls('#2a1913', [
          [42, 26, 8],
          [53, 20, 9],
          [66, 20, 9],
          [78, 26, 8],
        ]) +
        '<path d="M34 34q26-14 52 0l-1 7q-25-12-50 0z" fill="#e4553f"/><path d="M44 92l4 28M76 92l-4 28" stroke="#e9b44a" stroke-width="5"/>',
    }),
  },
  chispa: {
    n: 'Chispa',
    svg: face({
      k: 'c',
      skin: '#c98a5b',
      dark: '#99603a',
      bg: ['#e2a53a', '#a45a24'],
      cl: '#22282c',
      br: '#241812',
      mouth: 'M51 73q11 6 19-3',
      top: '<path d="M35 44c-2-20 9-29 25-29s27 9 25 29q-25-9-50 0z" fill="#f2b705"/><path d="M34 43q26-10 58 1q4 4-3 5q-28-6-54-2z" fill="#c78e00"/><path d="M54 80q6 3 12 0" stroke="#3a241a" stroke-width="3" fill="none"/><path d="M46 92q14 12 28 0" stroke="#f2b705" stroke-width="3" fill="none"/>',
    }),
  },
  tormenta: {
    n: 'Doña Tormenta',
    svg: face({
      k: 't',
      skin: '#8b5434',
      dark: '#623620',
      bg: ['#6d5a86', '#2f2847'],
      cl: '#5b2a86',
      br: '#b9b4b0',
      mouth: 'M51 74q9 2 18 0',
      lip: '#9c2f45',
      back: '<circle cx="60" cy="14" r="14" fill="#c9c5c0"/>',
      top: '<path d="M34 50c-2-24 10-34 26-34s28 10 26 34c-4-14-12-20-26-20s-22 6-26 20z" fill="#dedad5"/><path d="M44 66q3 2 6 1M70 67q3 1 6-1" stroke="#623620" stroke-width="1.500" fill="none"/><circle cx="36" cy="66" r="3" fill="#e9b44a"/><circle cx="84" cy="66" r="3" fill="#e9b44a"/><path d="M48 90l12 16 12-16" stroke="#e9d9a8" stroke-width="4" fill="none"/>',
    }),
  },
  rosario: {
    n: 'Comandante Rosario',
    svg: face({
      k: 'r',
      skin: '#b98258',
      dark: '#895735',
      bg: ['#51666a', '#1b2a2f'],
      cl: '#0f4d54',
      br: '#1f1713',
      bw: 4,
      mouth: 'M52 78q8-3 16 0',
      top: '<path d="M46 71q14-9 28 0q-7 3-14 1q-7 2-14-1z" fill="#231915"/><path d="M30 38q2-24 30-24t30 24q-30-9-60 0z" fill="#0f4d54"/><path d="M33 37q27-9 54 0l1 7q-28-8-56 0z" fill="#0a2d32"/><circle cx="60" cy="27" r="6" fill="#e9b44a"/><path d="M26 98h14M80 98h14" stroke="#e9b44a" stroke-width="4"/>',
    }),
  },
  cocuyo: {
    n: 'Cocuyo',
    svg: `<svg viewBox="0 0 120 120" aria-hidden="true"><rect width="120" height="120" fill="#17555c"/><circle cx="60" cy="60" r="40" fill="none" stroke="#fff6ea" stroke-width="11"/><path d="M22 56h76M60 62v36" stroke="#fff6ea" stroke-width="10"/><circle cx="60" cy="60" r="13" fill="#ff5b45"/></svg>`,
  },
  compadre: {
    n: 'El Compadre',
    svg: face({
      k: 'cp',
      skin: '#b5774a',
      dark: '#80502e',
      bg: ['#4c8a5b', '#1d4230'],
      cl: '#7a3b22',
      br: '#1d140f',
      bw: 3.4,
      mouth: 'M50 74q10 8 20 0',
      top: '<path d="M36 62q2 28 24 28t24-28q-5 8-11 7-13-4-26 0-6 1-11-7z" fill="#2a1c14"/><path d="M52 74q8 5 16 0" stroke="#e9ded0" stroke-width="3" fill="none"/><path d="M35 46c-2-20 8-29 25-29s27 9 25 29q-4-12-10-15-15 5-30 0-6 3-10 15z" fill="#2a1c14"/><path d="M34 38q26-11 52 0v7q-26-10-52 0z" fill="#2f7d46"/>',
    }),
  },
  yaguaza: {
    n: 'Yaguaza',
    svg: face({
      k: 'yg',
      skin: '#d9a67a',
      dark: '#a87650',
      bg: ['#8fb6c4', '#3c5f70'],
      cl: '#e9e4da',
      br: '#5a3b22',
      lip: '#b34a52',
      mouth: 'M51 73q9 6 18-1',
      back: '<path d="M34 40c-10 20-8 50 2 62h48c10-12 12-42 2-62z" fill="#6b4426"/>',
      top: '<path d="M35 52c-3-24 9-35 25-35s28 11 25 35c-3-12-10-19-22-20-10 8-20 6-28 20z" fill="#7a5030"/><path d="M40 26q20-12 40 0" stroke="#2fd6c3" stroke-width="5" fill="none"/>',
    }),
  },
  tranquilo: {
    n: 'Tranquilo',
    svg: face({
      k: 'tq',
      skin: '#c58f63',
      dark: '#91623f',
      bg: ['#c98a55', '#6e3d22'],
      cl: '#5e6b52',
      br: '#8d8780',
      bw: 3,
      mouth: 'M52 75q8 1 16 0',
      top: '<path d="M37 40c2-15 11-22 23-22s21 7 23 22c-6-9-13-12-23-12s-17 3-23 12z" fill="#a39d95"/><path d="M42 50h14v9H42zM64 50h14v9H64zM56 54h8" fill="none" stroke="#2a2f31" stroke-width="2.4"/><path d="M48 70q12-6 24 0-12 5-24 0z" fill="#a39d95"/>',
    }),
  },
  pipo: {
    n: 'Don Pipo, Radio Marea',
    svg: face({
      k: 'p',
      skin: '#6f4128',
      dark: '#4b2918',
      bg: ['#d98a5a', '#7e3b2c'],
      cl: '#efe6d6',
      br: '#e6e1da',
      mouth: 'M52 73q8 4 16 0',
      top: '<path d="M38 64q2 28 22 28t22-28q-6 9-12 6q-10-5-20 0q-6 3-12-6z" fill="#ece7df"/><path d="M53 74q7 4 14 0" stroke="#7d3a30" stroke-width="3" fill="none"/><ellipse cx="60" cy="36" rx="46" ry="8" fill="#d8b878"/><path d="M36 35c0-18 8-25 24-25s24 7 24 25q-24 6-48 0z" fill="#e6cb90"/><path d="M36 30q24 7 48 0v6q-24 6-48 0z" fill="#8c2f28"/>',
    }),
  },
};
/* cada retrato lleva identificadores propios para que sus degradados no choquen */
let portraitCache = 0;
const portrait = (k) => {
  portraitCache++;
  return CHARACTERS[k].svg
    .replace(/id="(\w+)"/g, `id="$1_${portraitCache}"`)
    .replace(/url\(#(\w+)\)/g, `url(#$1_${portraitCache})`);
};
export const CHAPTERS = [
  {
    t: 'El taller de Nena',
    g: 'Queda entre los tres primeros',
    type: 'race',
    amb: 'dia',
    laps: 1,
    riv: [
      [0, 0.86],
      [2, 0.83],
      [4, 0.8],
    ],
    need: 3,
    cars: 4,
    at: -22,
    cast: ['mireya', 'chispa'],
    pre: [
      [
        'pipo',
        'Buenos días, isla. Aquí Don Pipo en Radio Marea. Se fue la luz, volvió la luz, y Rosario cerró otro taller.',
      ],
      ['mireya', 'El nuestro es el próximo. Llegó la multa: treinta mil, y vence el domingo.'],
      ['yo', '¿Y el Búfalo de mi abuela?'],
      ['mireya', 'Preso en el patio de la patrulla, por "ruido excesivo". Llevaba once años apagado.'],
      [
        'chispa',
        '¿Tú eres la sangre de Nena? Hoy se corre una vuelta por dinero. Si llegas entre los tres primeros, hablamos.',
      ],
      ['mireya', 'Le puse gomas buenas. Tú ponle las manos.'],
    ],
    radio: [
      [6, 'mireya', 'Suelta el gas antes de la curva, no adentro.'],
      [34, 'mireya', 'El nitro se guarda para las rectas.'],
    ],
    post: [
      ['chispa', 'Manejas feo, pero llegas.'],
      ['mireya', 'Con esto pagamos la mitad. Y ya saben tu nombre en la calle.'],
    ],
  },
  {
    t: 'La nevera azul',
    g: 'Completa la vuelta en 1:50',
    type: 'time',
    amb: 'tarde',
    limit: 110,
    traffic: 9,
    at: 900,
    cast: ['mireya'],
    pre: [
      ['mireya', 'Llamaron de la clínica de la loma. Se dañó la planta y necesitan esta nevera con vacunas.'],
      ['yo', '¿Y la ambulancia?'],
      [
        'mireya',
        'Decomisada, igual que el Búfalo. Tienes un minuto cincuenta antes de que se caliente el hielo.',
      ],
      ['yo', 'Agárrame la puerta.'],
    ],
    radio: [
      [5, 'mireya', 'Hay tráfico. Pasa cerquita y recargas nitro, pero no me los rayes.'],
      [60, 'mireya', 'Vas por la mitad del hielo. ¡Dale!'],
    ],
    post: [
      ['mireya', 'Llegaron frías. La doctora dice que te debe un sancocho.'],
      ['mireya', 'Y me dio esto: la factura de venta de la ambulancia. Firmada por Rosario.'],
      ['yo', 'Entonces no los guarda. Los vende.'],
    ],
  },
  {
    t: 'Noche de redada',
    g: 'Escapa de la patrulla por 1:10',
    type: 'chase',
    amb: 'noche',
    limit: 70,
    at: 2600,
    cast: ['rosario', 'rosario'],
    pre: [
      ['rosario', 'Apague el motor. Me dicen que anda preguntando por facturas.'],
      ['yo', 'Me dicen que usted anda vendiendo ambulancias.'],
      ['rosario', 'En esta isla la carretera es mía. Los carros, también.'],
      ['mireya', 'No te bajes. Las unidades no aguantan mucho en la loma. ¡Písalo!'],
    ],
    radio: [
      [4, 'mireya', 'Si te paras, te trancan. Muévete siempre.'],
      [38, 'rosario', 'A todas las unidades: cierren la avenida.'],
    ],
    post: [
      ['mireya', 'Los perdiste. Apaga las luces y entra por atrás.'],
      ['yo', 'Alguien le avisó que yo tenía esa factura.'],
      ['mireya', 'Esa carrera la arregló Chispa. Pregúntale a él.'],
    ],
  },
  {
    t: 'Cara a cara con Chispa',
    g: 'Gánale el duelo a Chispa',
    type: 'race',
    amb: 'tarde',
    laps: 2,
    riv: [[0, 0.87]],
    need: 1,
    at: -22,
    cast: ['chispa'],
    pre: [
      ['yo', 'Tú le diste mi nombre a Rosario.'],
      ['chispa', 'Me tiene la guagua de mi hermano. Con esa guagua come mi casa.'],
      ['yo', 'A mí me tiene el carro de mi abuela, y yo no vendí a nadie.'],
      ['chispa', 'Pues vamos a hacerlo como se hace aquí. Dos vueltas. Si ganas, te digo dónde los esconde.'],
    ],
    radio: [
      [8, 'chispa', '¡Eso es todo lo que da ese carro!'],
      [80, 'chispa', 'Tu abuela frenaba más tarde que tú.'],
    ],
    post: [
      ['chispa', 'Está bien. Cada viernes sale una guagua blanca hacia el muelle viejo.'],
      ['chispa', 'Ahí está todo. La de mi hermano también. Ve, y no te dejes ver.'],
    ],
  },
  {
    t: 'La guagua blanca',
    g: 'Síguela por 1:15 sin que te vea ni se te pierda',
    type: 'follow',
    amb: 'noche',
    limit: 75,
    traffic: 6,
    at: 300,
    cast: ['blanca'],
    pre: [
      ['mireya', 'Ahí va. Ni muy cerca, ni muy lejos.'],
      ['yo', '¿Cuánto es muy cerca?'],
      ['mireya', 'Si puedes leerle la placa, frena. Si dejas de verle las luces, acelera.'],
    ],
    radio: [
      [8, 'mireya', 'Tranquilo. Que piense que eres un vecino.'],
      [45, 'mireya', 'Está bajando la velocidad. Cuidado.'],
    ],
    post: [
      ['yo', 'Mireya, hay como cuarenta carros aquí. Y un cuaderno con nombres, precios y fechas.'],
      ['tormenta', 'Ese cuaderno lo busqué yo por diez años.'],
      ['yo', '¿Doña Tormenta?'],
      [
        'tormenta',
        'Tu abuela y yo corrimos juntas en el 71. Quien gana la Vuelta del Faro habla en vivo por la radio. Rosario no puede cortar esa señal.',
      ],
      ['tormenta', 'Yo también voy a correr. Conmigo nadie gana regalado, ni la nieta ni el nieto de Nena.'],
    ],
  },
  {
    t: 'La Vuelta del Faro',
    g: 'Gana la carrera. La patrulla entra en la segunda vuelta',
    type: 'race',
    amb: 'lluvia',
    laps: 2,
    riv: [
      [1, 0.88],
      [0, 0.865],
      [2, 0.85],
      [3, 0.84],
      [4, 0.82],
    ],
    need: 1,
    cops: 1,
    at: -22,
    cast: ['tormenta', 'chispa'],
    pre: [
      [
        'pipo',
        '¡Señoras y señores, con lluvia y todo, se corre la Vuelta del Faro! La isla entera está pegada a esta emisora.',
      ],
      ['rosario', 'Gane quien gane, nadie llega a ese micrófono.'],
      ['chispa', 'Si la patrulla se mete, yo te abro el camino. Se lo debo a mi hermano.'],
      ['mireya', 'Le hice todo lo que se le puede hacer a un carro. Lo demás es tuyo.'],
      ['tormenta', 'Nena frenaba después del faro. Todo el mundo frena antes.'],
    ],
    radio: [
      [5, 'pipo', '¡Arrancaron! ¡Agárrense de la radio!'],
      [50, 'tormenta', 'Vienes bien. Pero vienes detrás.'],
      [95, 'rosario', 'Sáquenlos de la vía. ¡A todos!'],
    ],
    post: [
      [
        'pipo',
        '¡Ganó el taller de Nena! El micrófono es suyo. Está en vivo. ¿Qué le dice a la isla?',
        [
          ['Leer la lista completa al aire', 'lista'],
          ['Llamar a los dueños a buscar sus carros', 'duenos'],
        ],
      ],
    ],
  },
];
const ENDS = {
  lista: [
    ['yo', 'Aquí hay cuarenta y tres nombres. Empiezo por la ambulancia de la loma.'],
    ['pipo', 'Rosario salió de la emisora con el sombrero en la mano, y esta vez lo escoltaron a él.'],
    ['mireya', 'El fiscal pidió el cuaderno. Le mandé copia. El original se queda en el taller.'],
    ['tormenta', 'Nena habría leído más rápido. Pero no mejor.'],
  ],
  duenos: [
    ['yo', 'Si le quitaron un carro, está en el muelle viejo. Vaya ahora. Lleve a su gente.'],
    ['pipo', 'Fueron todos, en motores, en guaguas, a pie. La patrulla no supo a quién parar.'],
    ['chispa', 'Mi hermano prendió la guagua a la primera. Lloró como un niño. Yo no, a mí me cayó lluvia.'],
    ['mireya', 'Y mira quién salió de último, tosiendo humo: el Búfalo de tu abuela.'],
  ],
};
export let storyProgress = clamp(store.get('hist', 0) | 0, 0, CHAPTERS.length);
game.mission = null;
game.missionIndex = 0;
export let fails = 0;
export let cutscene = null;
game.radioIndex = 0;
game.subtitleTime = 0;
game.suspicion = 0;
game.won = false;
game.followTarget = null;
export function storyMenu() {
  game.state = 'menu';
  game.mission = null;
  clearAgents();
  $('hud').hidden = $('menu').hidden = $('panel').hidden = $('cine').hidden = true;
  $('story').hidden = false;
  $('chs').replaceChildren(
    ...CHAPTERS.map((c, i) => {
      const b = document.createElement('button'),
        t = document.createElement('b'),
        g = document.createElement('span'),
        e = document.createElement('em');
      t.textContent = i + 1 + '. ' + c.t;
      g.textContent = c.g;
      e.textContent = i < storyProgress ? 'Completado' : i == storyProgress ? 'Jugar' : 'Bloqueado';
      b.append(t, g, e);
      b.disabled = i > storyProgress;
      if (i == storyProgress) b.className = 'now';
      b.onclick = () => chapter(i);
      return b;
    }),
  );
  ($('chs').querySelector('.now') || $('sback')).focus({ preventScroll: true });
}
export function chapter(i) {
  initAudio();
  game.missionIndex = i;
  game.mission = CHAPTERS[i];
  fails = 0;
  settings.amb = game.mission.amb;
  setAmbience();
  playCutscene(game.mission.pre, () => startRace());
}
export function playCutscene(lines, done) {
  clearAgents();
  $('story').hidden = $('menu').hidden = $('panel').hidden = $('hud').hidden = true;
  $('cine').hidden = false;
  applyBuild();
  game.state = 'cine';
  game.paused = false;
  const s = game.mission.at;
  placeCar(player, s, -2.2);
  player.st = player.roll = player.pitch = 0;
  player.boost = false;
  player.brk = 0;
  const mk = {
    mireya: ['suv', '#c9b48c'],
    chispa: ['wedge', '#f2b705'],
    tormenta: ['coupe', '#7d2bd0'],
    rosario: ['sedan', '#0f6f78'],
    blanca: ['van', '#e9e7e0'],
  };
  game.mission.cast.forEach((k, j) => {
    const m = mk[k];
    spawnAgent(
      k == 'rosario' ? 'cop' : 'npc',
      m[0],
      m[1],
      s + (k == 'blanca' ? 26 : [1.4, -6.5][j]),
      [2.4, 4.6][j],
      0,
      { who: k, yaw: k == 'blanca' ? 0 : [-0.35, -0.8][j] },
    );
  });
  cutscene = { lines, i: -1, done, t: 0, shot: 0, ch: 0 };
  nextLine();
}
export function nextLine(pick) {
  if (!cutscene) return;
  const c = cutscene,
    l = c.lines[c.i];
  if (l && c.ch < l[1].length) {
    c.ch = l[1].length;
    typeOut();
    return;
  }
  if (l && l[2] && !pick) return;
  c.i++;
  if (c.i >= c.lines.length) {
    const d = c.done;
    cutscene = null;
    $('cine').hidden = true;
    d();
    return;
  }
  const n = c.lines[c.i],
    k = CHARACTERS[n[0]];
  c.t = 0;
  c.ch = calm ? n[1].length : 0;
  c.shot = (c.shot * 5 + c.i * 3 + 1) % 6;
  $('cp').innerHTML = portrait(n[0]);
  $('cn').textContent = k.n;
  const bt = (t, f, cl) => {
    const b = document.createElement('button');
    b.textContent = t;
    if (cl) b.className = cl;
    b.onclick = (e) => {
      e.stopPropagation();
      f();
    };
    return b;
  };
  $('ck').replaceChildren(
    ...(n[2]
      ? n[2].map(([t, e]) =>
          bt(
            t,
            () => {
              c.ch = n[1].length;
              c.lines = c.lines.concat(ENDS[e]);
              store.set('final', e);
              nextLine(true);
            },
            'ch',
          ),
        )
      : [bt('Saltar escena', skipCutscene), bt('Seguir', () => nextLine())]),
  );
  typeOut();
}
function typeOut() {
  const l = cutscene && cutscene.lines[cutscene.i];
  if (l) $('ct').textContent = l[1].slice(0, cutscene.ch | 0);
}
export function skipCutscene() {
  const c = cutscene;
  if (!c) return;
  const j = c.lines.findIndex((l, i) => i >= c.i && l[2]);
  if (j >= 0) {
    if (j == c.i) return;
    c.i = j - 1;
    c.ch = 1e4;
    nextLine();
    return;
  }
  cutscene = null;
  $('cine').hidden = true;
  c.done();
}
$('cine').onclick = () => nextLine();
$('sback').onclick = () => {
  $('story').hidden = true;
  openMenu();
};
addEventListener('keydown', (e) => {
  if (game.state != 'cine' || e.repeat || (e.target.tagName == 'BUTTON' && e.code != 'Escape')) return;
  if (['Enter', 'Space', 'ArrowRight'].includes(e.code)) {
    e.preventDefault();
    nextLine();
  }
  if (e.code == 'Escape') skipCutscene();
});
export function stepCutscene(dt) {
  const c = cutscene;
  if (!c) return;
  c.t += dt;
  const l = c.lines[c.i],
    o = c.ch | 0;
  if (o < l[1].length) {
    c.ch = min(l[1].length, c.ch + dt * 46);
    typeOut();
    if ((c.ch | 0) % 3 == 0 && (c.ch | 0) != o)
      beep(
        l[0] == 'yo' ? 210 : l[0] == 'rosario' ? 130 : l[0] == 'pipo' ? 170 : 290,
        0.03,
        0.025,
        audioCtx?.currentTime,
        'triangle',
      );
  }
}
export function cutsceneCamera() {
  const c = cutscene;
  if (!c) return;
  const l = c.lines[c.i],
    a = game.agents.find((a) => a.who == l[0]),
    g = (a ? a.car : player.car).g,
    p = g.position,
    h = g.rotation.y,
    m = calm ? 0 : c.t,
    [an, r, y, f, sd] = [
      [0.55, 5.6, 0.75, 38, 0.05],
      [2.5, 6.4, 1.5, 40, -0.05],
      [1.45, 5.2, 0.55, 42, 0.07],
      [-0.6, 7.4, 2.6, 36, 0.04],
      [0.15, 8.5, 0.9, 28, 0.03],
      [-2.3, 6.6, 1.0, 40, 0.05],
    ][c.shot],
    q = h + an + m * sd * 0.5;
  cam.clearViewOffset();
  cam.up.set(0, 1, 0);
  cam.fov = f * (W < H ? 1.5 : 1);
  cam.position.set(p.x + sin(q) * r, p.y + y, p.z + cos(q) * r);
  cam.lookAt(p.x, p.y + 0.62, p.z);
  cam.updateProjectionMatrix();
  game.cameraReset = true;
}
/* radio y reglas durante la misión */
export function radioLine(w, t) {
  $('sub').hidden = false;
  $('sub').innerHTML = portrait(w) + '<span></span>';
  $('sub').lastChild.textContent = t;
  game.subtitleTime = 4.6;
  beep(620, 0.06, 0.06);
}
export function missionRules(dt) {
  if (!game.mission) return;
  const r = game.mission.radio[game.radioIndex];
  if (r && game.raceTime > r[0]) {
    radioLine(r[1], r[2]);
    game.radioIndex++;
  }
  if (game.mode == 'time' && game.raceTime > game.mission.limit) finish(false);
  if (game.mode == 'chase' && game.raceTime >= game.mission.limit) {
    game.freeTime = game.busted <= 0 && player.vf > 14 ? game.freeTime + dt : 0;
    if (game.freeTime > 1) finish(true);
    else if (!game.over) {
      game.over = true;
      bigMessage('¡Quítatelos de encima!', 2.2);
      radioLine('mireya', 'Ya casi. No pares hasta que los sueltes.');
    }
  }
  if (game.mode == 'follow' && game.followTarget) {
    const g = deltaS(game.followTarget.s - player.s),
      near = g < 22,
      far = g > 150;
    game.suspicion =
      game.raceTime < 5 ? 0 : clamp(game.suspicion + (near ? dt / 2.6 : far ? dt / 4 : -dt * 0.35), 0, 1);
    followMsg = near ? '¡Muy cerca, te va a ver!' : far ? '¡Se te pierde!' : 'A ' + Math.round(g) + ' metros';
    if (game.suspicion >= 1) finish(false);
    else if (game.raceTime >= game.mission.limit) finish(true);
  }
  if (
    game.mission.cops &&
    player.prog > trackLength * 0.92 &&
    game.raceTime > game.nextCopAt &&
    !game.agents.some((a) => a.type == 'cop')
  )
    for (let i = 0; i < 2; i++)
      spawnAgent('cop', 'sedan', '#0f6f78', player.s - 70 - i * 15, i * 6 - 3, player.vf);
}
export let followMsg = '';
export function missionEnd() {
  const I = game.missionIndex,
    ok = game.won,
    row = [
      ['Tiempo', fmt(game.raceTime)],
      ...(game.wreckCount ? [['Patrullas volcadas', game.wreckCount]] : []),
      ['Puntos de drift', Math.round(game.driftTotal)],
      ...(game.takedowns ? [['Rivales que sacaste', game.takedowns]] : []),
      ...(earnings ? [['Dinero ganado', '+' + money(earnings), 1]] : []),
    ];
  if (game.mode == 'race') row.unshift(['Posición', currentRank() + 'º']);
  if (ok) {
    if (!bot.used) {
      storyProgress = max(storyProgress, I + 1);
      store.set('hist', storyProgress);
    }
    showPanel('Misión cumplida', row, 'Seguir');
    game.afterPanel = () =>
      playCutscene(game.mission.post, () => {
        if (I + 1 < CHAPTERS.length) chapter(I + 1);
        else {
          storyMenu();
        }
      });
  } else {
    fails++;
    if (game.mode == 'race') row.push(['Próximo intento', 'Rivales más suaves']);
    showPanel(
      game.mode == 'chase'
        ? 'Te trancaron'
        : game.mode == 'follow'
          ? 'Fallaste el seguimiento'
          : game.mode == 'time'
            ? 'Se acabó el tiempo'
            : 'No alcanzó',
      [['Objetivo', game.mission.g], ...row],
      'Intentar otra vez',
    );
    game.afterPanel = () => startRace();
  }
}
game.afterPanel = null;
