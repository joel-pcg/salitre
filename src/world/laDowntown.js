import { PI, abs, floor, min } from '../core/util.js';
import { ROAD_HALF } from '../config/data.js';
import { track } from '../config/tracks.js';
import { STEP, TRACK_N, curvature, deltaS, ground, trackAt, wrapIndex } from './track.js';
import { urbanEnd, urbanStart } from './ground.js';
import { matrix4 } from './geometry.js';
import { solidBox, solidPosts } from './solids.js';
import { instancedChunks } from './instances.js';
import { makeRand } from './shortcutKit.js';
import {
  ADS_N,
  GLASS,
  cityBatches,
  cityBlocks,
  freeLot,
  place,
  putAd,
  putBlock,
  putBox,
  putHalo,
  putTower,
  rgb,
  shapes,
  tallPalm,
} from './cityKit.js';

/* ---------- El centro: torres de vidrio, bloques con tiendas y palmas en hilera ---------- */
function buildDowntown() {
  const R = makeRand(90210),
    B = cityBatches(),
    pick = (l) => l[floor(R(0, l.length))],
    red = '#ff2a1c';

  /* luz roja para los aviones, en lo más alto */
  const beacon = (o, x, y, z) =>
    putBox(B.glow.at(o.x, o.z), o, x - 0.5, x + 0.5, y, y + 1, z - 0.5, z + 0.5, rgb(red));
  const mast = (o, y, h) => {
    const S = B.solid.at(o.x, o.z);
    putBox(S, o, -0.5, 0.5, y, y + h * 0.5, -0.5, 0.5, rgb('#c9ced0'));
    putBox(S, o, -0.2, 0.2, y + h * 0.5, y + h, -0.2, 0.2, rgb('#c9ced0'));
    beacon(o, 0, y + h, 0);
  };
  const machines = (o, y, w, d) => {
    const S = B.solid.at(o.x, o.z);
    putBox(S, o, -w * 0.5, w * 0.5, y, y + 4.5, -d * 0.5, d * 0.5, rgb('#77797a'));
    putBox(S, o, -w * 0.3, w * 0.1, y + 4.5, y + 7, -d * 0.3, d * 0.2, rgb('#8e9192'));
  };
  /* azotea para helicóptero: un disco con su aro */
  const helipad = (o, y) => {
    const p = shapes.redondo(7, 7, 14),
      S = B.solid.at(o.x, o.z);
    putBox(S, o, -3, 3, y, y + 3.4, -3, 3, rgb('#6f7476'));
    p.forEach(([x, z], i) => {
      const [X, Z] = p[(i + 1) % p.length];
      S.tri(o.q(0, y + 3.6, 0), o.q(X, y + 3.6, Z), o.q(x, y + 3.6, z), [0, 1, 0], rgb('#4a5054'));
    });
    putHalo(B, o, p, y + 3.3, 0.5, '#ff8a3c');
  };

  /* siete siluetas distintas; `w` y `d` son medios anchos y `h`, la altura */
  const TOWERS = [
    /* escalonada, con corona encendida */
    (o, w, d, h) => {
      const g = { frame: '#d9dcd8', glass: GLASS.plata, grid: [0.13, 0.3, R(0, 90), 0.42] };
      putTower(B, o, shapes.chaflan(w, d, 4), 0, h * 0.62, g);
      putTower(B, o, shapes.chaflan(w * 0.82, d * 0.82, 4), h * 0.62, h * 0.86, g);
      putHalo(B, o, shapes.chaflan(w * 0.82, d * 0.82, 4), h * 0.86 - 0.8, 0.9, '#ffd9a0');
      const s = shapes.chaflan(w * 0.6, d * 0.6, 3);
      putTower(B, o, s, h * 0.86, h, g);
      putHalo(B, o, s, h - 3.2, 3, '#fff0cf');
      mast(o, h, 16);
    },
    /* haz de cilindros */
    (o, w, d, h) => {
      const r = min(w, d),
        g = { frame: '#4c5358', glass: GLASS.bronce, grid: [0.05, 0.36, R(0, 90), 0.5], bay: 1.9 };
      for (const [x, z, k] of [
        [-0.55, -0.55, 0.78],
        [0.55, -0.55, 0.64],
        [0.55, 0.55, 0.84],
        [-0.55, 0.55, 0.7],
      ]) {
        const [X, , Z] = o.q(x * r, 0, z * r),
          p = place(X, o.y, Z, o.a);
        putTower(B, p, shapes.redondo(r * 0.5, r * 0.5, 16), 0, h * k, g);
        putHalo(B, p, shapes.redondo(r * 0.5, r * 0.5, 16), h * k - 0.5, 0.6, '#ff9a4d');
      }
      putTower(B, o, shapes.redondo(r * 0.62, r * 0.62, 20), 0, h, g);
      helipad(o, h);
    },
    /* vela: planta de lente y techo inclinado */
    (o, w, d, h) => {
      putTower(B, o, shapes.lente(w * 1.1, d * 0.8), 0, h, {
        frame: '#e6ecee',
        glass: GLASS.azul,
        grid: [0.05, 0.12, R(0, 90), 0.38],
        slant: h * 0.09,
      });
      beacon(o, w, h * 1.09, 0);
    },
    /* la que gira */
    (o, w, d, h) => {
      const r = min(w, d);
      putTower(B, o, shapes.chaflan(r, r, r * 0.3), 0, h, {
        frame: '#cfd8d8',
        glass: GLASS.verde,
        grid: [0.06, 0.2, R(0, 90), 0.4],
        twist: 0.95,
        s1: 0.8,
      });
      mast(o, h, 9);
    },
    /* losa de piedra clara con ventanas hondas */
    (o, w, d, h) => {
      putTower(B, o, shapes.rect(w, d * 0.72), 0, h, {
        frame: pick(['#d8c7a8', '#c9b9a4', '#b98f73']),
        glass: GLASS.noche,
        grid: [0.24, 0.34, R(0, 90), 0.5],
        bay: 2.6,
      });
      putBox(
        B.solid.at(o.x, o.z),
        o,
        -w - 0.4,
        w + 0.4,
        h,
        h + 2.2,
        -d * 0.72 - 0.4,
        d * 0.72 + 0.4,
        rgb('#cdbfa8'),
      );
      machines(o, h + 2.2, w, d * 0.6);
    },
    /* cruz de vidrio oscuro, con filos encendidos */
    (o, w, d, h) => {
      const s = shapes.cruz(w, d, 5);
      putTower(B, o, s, 0, h, { frame: '#23282c', glass: GLASS.humo, grid: [0.07, 0.24, R(0, 90), 0.46] });
      const G = B.glow.at(o.x, o.z),
        k = rgb('#6fe3d6');
      for (const x of [-w, w])
        for (const z of [-d, d])
          putBox(
            G,
            o,
            x - 5 * (x > 0 ? 1 : -1) - 0.2,
            x - 5 * (x > 0 ? 1 : -1) + 0.2,
            6,
            h,
            z - 0.2,
            z + 0.2,
            k,
          );
      machines(o, h, w * 0.9, d * 0.9);
    },
    /* aguja que se angosta */
    (o, w, d, h) => {
      const s = shapes.chaflan(w * 0.9, d * 0.9, 6);
      putTower(B, o, s, 0, h * 0.9, {
        frame: '#aab4ba',
        glass: GLASS.azul,
        grid: [0.09, 0.16, R(0, 90), 0.36],
        s1: 0.6,
      });
      const t = s.map(([x, z]) => [x * 0.6, z * 0.6]);
      putTower(B, o, t, h * 0.9, h, {
        frame: '#dfe5e8',
        glass: GLASS.plata,
        grid: [0.2, 0.05, 3, 0.9],
        s1: 0.35,
      });
      mast(o, h, 26);
    },
  ];
  let turn = 0;
  const tower = (x, z, w, d, h, y, a, solid) => {
    const o = place(x, y, z, a);
    /* vestíbulo de vidrio, más ancho que la torre */
    putTower(B, o, shapes.rect(w + 1.6, d + 1.6), -4, 7.5, {
      frame: '#8f959a',
      glass: GLASS.humo,
      grid: [0.035, 0.05, R(0, 90), 0.62],
      bay: 2.6,
    });
    TOWERS[turn++ % TOWERS.length](o, w, d, h);
    if (solid) solidBox('edif', x, z, a, w + 1.6, d + 1.6, y - 4, y + h);
    return o;
  };

  /* ---------- Primera línea de la avenida ---------- */
  let ad = 0;
  for (const side of [-1, 1])
    for (let i = urbanStart + 5; i < TRACK_N + urbanEnd - 5;) {
      const s = i * STEP,
        at = deltaS(s),
        heart = at > 300 && at < 690,
        big = heart && R() < 0.42,
        w = big ? 30 : R(15, 25),
        d = big ? 26 : R(13, 18),
        n = Math.ceil(w / STEP) + (R() < 0.34 ? 4 : 1),
        o = trackAt(s + w / 2, side * (ROAD_HALF + 9.4 + d / 2), {}),
        q = ground(o.x, o.z);
      i += n;
      if (
        abs(at + w / 2) < 42 ||
        q.n.r < ROAD_HALF + 7.5 + d / 2 ||
        abs(curvature[wrapIndex(floor((s + w / 2) / STEP))]) > 0.013
      )
        continue;
      if (big) {
        tower(o.x, o.z, d / 2 - 1.6, w / 2 - 1.6, R(70, 125), o.y, o.h, true);
        continue;
      }
      const h = heart ? R(14, 30) : R(5.5, 14),
        b = putBlock(B, o.x, o.z, d, w, h, o.y, o.h, R, {
          front: side > 0 ? 1 : -1,
          mural: R() < 0.55 ? [floor(R(0, 4)), -1] : undefined,
        });
      /* cartel en la azotea, de cara al que viene */
      if (b.H < 19 && R() < 0.42) {
        const p = place(...[o.x, o.y + b.H, o.z], o.h + PI - side * 0.3),
          S = B.solid.at(o.x, o.z);
        for (const x of [-4.4, 0, 4.4]) putBox(S, p, x - 0.12, x + 0.12, 0, 2.6, -0.5, -0.2, rgb('#30383c'));
        putAd(B, p, ad++ % ADS_N, 13, 2.4);
      }
      /* rótulo de neón colgado de la fachada */
      if (R() < 0.5) {
        const G = B.glow.at(o.x, o.z),
          x = side > 0 ? d / 2 + 0.2 : -d / 2 - 1.4,
          z = R(-w / 3, w / 3),
          c = rgb(pick(['#ff3f7f', '#35e0d0', '#ffb02e', '#8a5bff', '#ff5b3a'])),
          y0 = 5,
          y1 = min(b.H, 5 + R(4, 7));
        putBox(B.solid.at(o.x, o.z), b.o, x + 0.1, x + 1.1, y0, y1, z - 0.16, z + 0.16, rgb('#20262a'));
        for (const y of [y0 - 0.1, y1]) putBox(G, b.o, x, x + 1.2, y, y + 0.12, z - 0.2, z + 0.2, c);
        for (const e of [x, x + 1.08]) putBox(G, b.o, e, e + 0.12, y0, y1, z - 0.2, z + 0.2, c);
        for (let y = y0 + 0.7; y < y1 - 0.6; y += 1.15)
          putBox(G, b.o, x + 0.35, x + 0.85, y, y + 0.6, z - 0.2, z + 0.2, c);
      }
    }

  /* ---------- Manzanas de atrás ---------- */
  for (const m of cityBlocks()) {
    if (m.c < 0.13) continue;
    const q = freeLot(m.x, m.z, 18, 30);
    if (!q) continue;
    if (m.c > 0.5) {
      const w = R(13, 18),
        d = R(11, 14.5),
        h = 48 + m.c ** 2 * R(50, track.city.tall);
      tower(m.x + R(-5, 5), m.z + R(-1, 1), w, d, h, q.y, 0, q.n.r < 70);
      if (R() < 0.5) putBlock(B, m.x + R(21, 22), m.z, 9, 26, R(8, 18), q.y, 0, R, { solid: false });
    } else {
      /* hacia afuera se va aplanando */
      for (const k of [-1, 1]) {
        const h = R(6, 10) + m.c * R(10, 52);
        putBlock(B, m.x + k * 13, m.z + R(-3, 3), R(17, 23), R(18, 29), h, q.y, 0, R, {
          solid: q.n.r < 70,
          mural: R() < 0.2 ? [floor(R(0, 4)), R() < 0.5 ? 1 : -1] : undefined,
        });
      }
    }
  }
  B.done();

  /* ---------- Palmas: altas, delgadas y en hilera ---------- */
  const palms = [],
    plant = (x, y, z, k, h) =>
      palms.push({ m: matrix4(x, y, z, R(-0.03, 0.03), R(0, 6.28), R(-0.03, 0.03), k, h, k) });
  for (let i = urbanStart; i < TRACK_N + urbanEnd; i += 5)
    for (const s of [-1, 1]) {
      if (abs(deltaS(i * STEP)) < 17) continue;
      const o = trackAt(i * STEP + R(-0.8, 0.8), s * (ROAD_HALF + 2.1), {});
      plant(o.x, o.y, o.z, R(1.35, 1.7), R(1.65, 2.35));
    }
  /* un grupo junto a la salida, donde no hay edificios */
  for (const [s, d, h] of [
    [-13, 14, 1.5],
    [-9, 19, 2],
    [-4, 15.5, 1.75],
    [2, 21, 2.2],
    [6, 14.5, 1.6],
  ]) {
    const o = trackAt(s, ROAD_HALF + d - 5, {});
    plant(o.x, o.y - 0.4, o.z, 1.5, h);
  }
  solidPosts(palms, 'palma', 0.12, 10);
  for (const m of cityBlocks())
    if (m.c > 0.1 && m.c < 0.7 && freeLot(m.x, m.z, 18, 30))
      for (const k of [-1, 1])
        if (R() < 0.7)
          plant(m.x + k * 25.6, 7.5 + 3 * (m.x > -300), m.z + R(-14, 14), R(1.3, 1.7), R(1.5, 2.3));
  instancedChunks(tallPalm(), palms, 700, true);
}
if (track.zones) buildDowntown();
