import { lerp, smooth, store } from '../core/util.js';

/* ---------- Pistas ---------- */
/*
 * Cada pista es una ficha. Los módulos de `world/` arman la escena una sola vez, al cargar la
 * página, leyendo la ficha elegida; para cambiar de pista se guarda la nueva y se recarga.
 *
 * - `points`: por dónde pasa el centro de la vía, en `[x, altura, z]`.
 * - `leavesCity` y `outsideCity`: dónde termina y dónde empieza el tramo urbano, que siempre abraza la salida.
 * - `zones`: paisaje propio por tramos. Con esto, la ciudad y los árboles de la isla no se ponen.
 * - `terrain`: el suelo lejos de la vía. Cerca, manda la vía.
 * - `shortcut`: el atajo, o `null` si todavía no tiene.
 */
const isla = {
  id: 'isla',
  name: 'La isla',
  tagline: 'Carreras de costa, de la bahía a la loma',
  points: [
    [-250, 5, 468],
    [50, 5, 455],
    [330, 5, 478],
    [560, 6, 440],
    [715, 8, 300],
    [705, 9, 90],
    [560, 12, -30],
    [555, 20, -200],
    [690, 32, -370],
    [570, 44, -540],
    [320, 50, -535],
    [150, 46, -390],
    [-30, 42, -330],
    [-180, 48, -460],
    [-390, 40, -545],
    [-610, 30, -430],
    [-600, 20, -210],
    [-430, 13, -70],
    [-470, 9, 110],
    [-690, 7, 200],
    [-745, 6, 330],
    [-560, 5, 440],
  ],
  leavesCity: (p) => p.z <= -20,
  outsideCity: (p) => p.z <= 40,
  /* mar del lado de afuera, loma hacia el norte */
  terrain(x, z, { r, d, y }, fbm2) {
    const out = d > 0,
      no = 1 - smooth(-160, 60, z),
      hill = y + (fbm2(x * 0.006 + 9, z * 0.006) * 150 - 28) * no,
      beach = out && no < 0.5;
    return {
      far: out ? lerp(-14, hill, no) - smooth(180, 420, r) * 160 : lerp(5.5, hill, no),
      from: beach ? 22 : 17,
      to: beach ? 62 : 110,
      no,
      out,
    };
  },
  city: {
    x: [-620, 900],
    z: [-90, 430],
    core: [300, 250, 190, 140],
    tall: 105,
    /* del lado del mar no hay edificios */
    keepOut: (s, z) => s > 0 && z > 395,
  },
  tunnel: (p) => p.z < -490 && p.x > 290 && p.x < 560,
  lampless: (p) => p.z < -486 && p.x > 286 && p.x < 564,
  /* el asfalto techado no se moja */
  dryRoad: 'smoothstep(-488.,-494.,vW.z)*smoothstep(286.,292.,vW.x)*smoothstep(566.,560.,vW.x)',
  forest: { x: [-1000, 1000], z: [-950, 60], max: 2300 },
  beach: { x: [-900, 950], z: [150, 640] },
  birds: { x: [-300, 760], z: [500, 640] },
  boats: { near: { x: [-600, 560], z: [585, 700] }, far: { x: [-700, 1100], z: [730, 1250] } },
  lighthouse: [835, 470],
  signs: [
    ['Colmado', 'La Esquina', 520, '#12a596', '#fff6ea'],
    ['Frío frío', 'de tamarindo', 1080, '#f2b705', '#3b1420'],
    ['Radio Marea', '99.9', 1900, '#1d3fb8', '#ffd08a'],
    ['Gomas', 'El Primo', 3050, '#fff6ea', '#e4553f'],
    ['Playa', 'La Boya, 2 km', 3900, '#e4553f', '#fff6ea'],
  ],
  map: { x: 10, z: 35, scale: 0.182 },
  shortcut: {
    name: 'La Cañada',
    surface: 'tierra',
    half: 4.7,
    /* velocidad que aguanta el camino y agarre en las curvas, para rivales y piloto */
    top: 65,
    grip: 32,
    /* el terreno baja hasta `carve[0]` metros de la pared y vuelve a lo suyo en `carve[1]` */
    carve: [8, 35.3, 0.7],
    /* `road` va en metros de la vía y metros al lado; el resto, en coordenadas del mundo */
    points: [
      { road: [1560, -3.6] },
      { road: [1588, -5.4] },
      { road: [1614, -10] },
      [555, -252],
      [572, -316],
      [579, -368],
      [589, -416],
      [598, -454],
      [599, -485],
      { road: [2007, -14.7] },
      { road: [2025, -8.6] },
      { road: [2043, -3.8] },
    ],
    gates: [
      { s: 1690, lane: 2 },
      { s: 1794, lane: -2 },
      { s: 1892, lane: 2 },
    ],
    pools: [
      { s: 1652, d: -1.9, r: 2.3 },
      { s: 1742, d: 1.5, r: 2.7 },
      { s: 1846, d: -1.8, r: 2.6 },
      { s: 1934, d: 2, r: 2.3 },
      { s: 1968, d: -1.7, r: 2.5 },
    ],
  },
};
const la = {
  id: 'la',
  name: 'Los Ángeles',
  tagline: 'A fondo, del centro al mirador y de vuelta por la costa',
  points: [
    [-330, 12, 470],
    [-40, 12, 478],
    [250, 12, 476],
    [520, 12, 470],
    [760, 14, 410],
    [900, 19, 230],
    [930, 21, 0],
    [880, 22, -220],
    [700, 30, -370],
    [500, 41, -360],
    [370, 52, -470],
    [210, 64, -590],
    [20, 74, -560],
    [-50, 78, -400],
    [-190, 75, -330],
    [-330, 64, -440],
    [-500, 48, -520],
    [-690, 32, -430],
    [-800, 18, -250],
    [-850, 9, -20],
    [-840, 8, 210],
    [-740, 9, 390],
    [-560, 11, 460],
  ],
  /* termina justo antes de la boca del canal */
  leavesCity: (p) => p.x >= 398,
  outsideCity: (p) => p.x <= -600,
  /* ciudad plana al sur, lomas secas al norte, playa ancha y mar al oeste, y sierra que cierra el valle */
  terrain(x, z, { r, d, y }, fbm2) {
    const no = 1 - smooth(-330, -90, z),
      shore = smooth(-868, -900, x),
      sea = smooth(-988, -1070, x),
      noise = fbm2(x * 0.0052 + 31, z * 0.0052 + 4),
      rim = Math.max(smooth(1090, 1240, x), smooth(770, 1040, z)) * (1 - smooth(-700, -860, x)),
      flat = lerp(11, 8, smooth(-300, -800, x)),
      /* desde el mirador la loma cae de golpe, para que se vea toda la ciudad */
      [vx, vz, vw] = this.zones.view,
      open = d < 0 ? Math.exp(-(((x - vx) / vw) ** 2) - ((z - vz) / vw) ** 2) : 0,
      hill = lerp(y + (noise * 135 - 38) * smooth(20, 190, r), 14, smooth(0.15, 0.6, open)),
      /* las lomas del letrero y del observatorio */
      mound = this.zones.mounds.reduce(
        (h, [mx, mz, top, wx, wz]) =>
          Math.max(h, (top + (noise - 0.5) * 70) * Math.exp(-(((x - mx) / wx) ** 2) - ((z - mz) / wz) ** 2)),
        0,
      ),
      land = lerp(flat, Math.max(hill, mound), no) + rim * (30 + noise * 210);
    return {
      far: lerp(lerp(land, lerp(3.4, 1.5, smooth(-895, -985, x)), shore), -16, sea),
      from: 17,
      to: shore > 0.02 ? 44 : 110,
      no: Math.max(no, rim),
      out: shore > 0.02,
    };
  },
  /* dónde el suelo es ciudad, con calles: 1 sí, 0 no. Entre la autopista y el canal queda tierra */
  paved: (x, z, q) =>
    q.out
      ? 0
      : smooth(-130, -60, z) *
        smooth(-850, -800, x) *
        smooth(1120, 1060, x) *
        smooth(800, 740, z) *
        (q.n.d < 0 ? lerp(1, smooth(72, 90, q.n.r), smooth(520, 600, x)) : 1),
  city: {
    x: [-780, 1090],
    z: [-70, 740],
    core: [240, 300, 330, 190],
    tall: 150,
    /* medidas de una manzana, de eje a eje de calle */
    block: '64.,46.',
    /* rótulos de las tiendas, en el orden de sus interiores */
    shops: [
      'Tacos',
      'Discos',
      'Barbería',
      'Farmacia',
      'Empeños',
      'Donas',
      'Gomas y aros',
      'Licores',
      'Fideos',
      'Tatuajes',
      'Lavandería',
      'Videoclub',
    ],
    keepOut: () => false,
    /* franja reservada para el canal */
    skip: (x, z) => x > 440 && x < 900 && z < 470,
  },
  /* lo que hace reconocible cada tramo: lo arman `world/la*.js` */
  zones: {
    /* lomas hechas a mano: `[x, z, altura, ancho, fondo]` */
    mounds: [
      [120, -800, 168, 270, 190],
      [-196, -452, 112, 84, 84],
    ],
    letters: { text: 'SALITRE', x: 134, z: -738, turn: 0.5, size: 32 },
    view: [40, -200, 300],
    /* terraza del mirador, en metros de la vía */
    terrace: [3006, 3094],
    observatory: { x: -196, z: -452, turn: -0.5 },
    soundWall: { side: 1, from: 905, to: 1960 },
    overpasses: [
      { s: 1398, name: 'CALLE CEIBA' },
      { s: 1868, name: 'AVE. LAS LOMAS' },
    ],
    gantries: [
      {
        s: 900,
        signs: [
          ['CANAL', 'Solo valientes', '←'],
          ['MIRADOR', 'Lomas del Norte', '↑'],
        ],
      },
      {
        s: 1330,
        signs: [
          ['LOMAS DEL NORTE', '2 km', '↑'],
          ['CALLE CEIBA', 'Salida 14', '→'],
        ],
      },
      {
        s: 1780,
        signs: [
          ['MIRADOR', '700 m', '↑'],
          ['AVE. LAS LOMAS', 'Salida 15', '→'],
        ],
      },
      {
        s: 4740,
        signs: [
          ['CENTRO', 'Meta', '↑'],
          ['PLAYA LA BOYA', 'Regreso', '→'],
        ],
      },
    ],
    pier: { z: 172, from: -872, to: -1128, name: 'LA BOYA' },
    huts: [-176, -108, -34, 44, 108, 236, 300, 352],
  },
  tunnel: null,
  lampless: null,
  dryRoad: null,
  forest: { x: [-1000, 1000], z: [-950, -120], max: 0 },
  beach: { x: [-985, -885], z: [-260, 460] },
  birds: { x: [-1080, -880], z: [-300, 420] },
  boats: { near: { x: [-1230, -1090], z: [-300, 60] }, far: { x: [-1700, -1200], z: [-700, 800] } },
  lighthouse: null,
  signs: [
    ['Tacos', 'Don Chuy', 560, '#e4553f', '#fff6ea'],
    ['Este', 'Autopista, a fondo', 1286, '#0c7a4c', '#eafff2'],
    ['Mirador', '2 km, curvas', 2130, '#1d3fb8', '#ffd08a'],
    ['Radio Esmog', '101.7', 3380, '#3b1f52', '#6fe3d6'],
    ['Muelle', 'La Boya, 300 m', 4060, '#6fe3d6', '#14303a'],
  ],
  map: { x: -40, z: 55, scale: 0.152 },
  shortcut: {
    name: 'El canal',
    surface: 'canal',
    steps: 340,
    /* angosto en las bocas, ancho adentro */
    half: [
      [0, 5.4],
      [68, 6.2],
      [98, 9.6],
      [960, 9.6],
      [1050, 5.6],
    ],
    banks: [
      [84, 0],
      [130, 1],
      [940, 1],
      [1020, 0],
    ],
    /* metros por debajo del nivel de la calle: se cae de golpe y se sale de a poco */
    depth: [
      [0, 0],
      [82, 0],
      [95, 4.8],
      [760, 5.4],
      [1050, 0],
    ],
    jump: 82,
    top: 74,
    grip: 33,
    verge: 9,
    carve: [7, 30, 1],
    points: [
      { road: [752, -4] },
      { road: [782, -6] },
      { road: [812, -11.4] },
      { road: [856, -24] },
      { road: [920, -38] },
      { road: [1000, -47] },
      { road: [1130, -51] },
      { road: [1300, -52] },
      { road: [1500, -52] },
      { road: [1680, -50] },
      { road: [1800, -42] },
      { road: [1880, -30] },
      { road: [1935, -18] },
      { road: [1975, -10] },
      { road: [2010, -6] },
      { road: [2040, -4] },
    ],
    /* cada puente deja un lado bueno (`lane`) y otro que se paga caro */
    bridges: [
      { s: 1128, piers: [-5.4, 4.2], lane: -0.8 },
      { s: 1376, piers: [0], lane: -4.4 },
      { s: 1640, piers: [-6.2, 2.4], lane: -1.8 },
    ],
    flow: 3.4,
    /* rampas que sacan a la autopista: `s` donde empiezan, `d` su centro y `turn` cuánto miran hacia la vía */
    kickers: [
      { s: 1012, d: 3.5, turn: 0.2 },
      { s: 1476, d: 3.5, turn: 0.2 },
    ],
  },
  /* tarde de esmog: durazno abajo, lila arriba */
  light: {
    tarde: {
      top: '#46629a',
      mid: '#bd9298',
      hor: '#f7bd8c',
      sun: '#ffb27c',
      hs: '#a8b2d4',
      hg: '#7d6a5c',
      fog: '#d3a596',
      fd: 0.00115,
      sea: '#2a4a66',
      se2: '#5a7f92',
      gn: [1.05, 1, 0.94],
    },
    dia: { hor: '#e6dccb', mid: '#a3b7c6', fog: '#cdc6b8', fd: 0.0009 },
  },
};
export const TRACKS = [isla, la];
const byId = (id) => TRACKS.find((t) => t.id == id);
/** La pista de esta sesión. `?pista=la` en la dirección manda sobre lo guardado. */
export const track =
  byId(new URLSearchParams(location.search).get('pista')) || byId(store.get('pista', 'isla')) || isla;
/** Los récords de la isla conservan su nombre de siempre; las demás llevan el suyo. */
export const recordKey = (k) => (track === isla ? k : k + '-' + track.id);
/** Cambia de pista y recarga. `then` deja un recado para el arranque: 'historia' abre los capítulos. */
export function switchTrack(id, then) {
  store.set('pista', id);
  if (then) store.set('recado', then);
  location.assign(location.pathname);
}
