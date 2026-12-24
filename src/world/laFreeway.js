import * as THREE from 'three';
import { PI, abs, floor, hypot, lerp, max, smooth } from '../core/util.js';
import { ROAD_HALF } from '../config/data.js';
import { track } from '../config/tracks.js';
import { scene } from '../render/renderer.js';
import { STEP, ground, strip, trackAt, trackPoints } from './track.js';
import { canvasTexture, photoMaterial, photos } from './textures.js';
import { box, matrix4, merge, vertexColorMat } from './geometry.js';
import { solidBox, solidPost, solidPosts } from './solids.js';
import { instancedChunks } from './instances.js';
import { inFlight } from './shortcut.js';
import { makeRand } from './shortcutKit.js';
import {
  Batch,
  ADS_N,
  STUCCO,
  cityBatches,
  cityBlocks,
  freeLot,
  nightLit,
  oak,
  paintedMat,
  paneMat,
  place,
  putAd,
  putBlock,
  putBox,
  rgb,
  tallPalm,
  write,
} from './cityKit.js';

/* ---------- La autopista: muros de sonido, pórticos, pasos elevados y barrios bajos ---------- */
function buildFreeway() {
  const R = makeRand(40510),
    { soundWall, overpasses, gantries } = track.zones,
    concrete = photoMaterial(
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: 2 }),
      photos.con,
      photos.panN,
      0.4,
      0.6,
      0.6,
      2.9,
    );

  /* ---------- Muro de sonido ---------- */
  /* bloques color arena con pilastras, enredadera que trepa y una franja en relieve */
  {
    const { side, from, to } = soundWall,
      wall = canvasTexture(256, 1024, (g, w, h) => {
        g.fillStyle = '#c9a987';
        g.fillRect(0, 0, w, h);
        /* a lo ancho del lienzo va el alto del muro; a lo largo, 24 m */
        for (let y = 0; y < 48; y++)
          for (let x = 0; x < 12; x++) {
            const k = R(-14, 14);
            g.fillStyle = `rgba(${k > 0 ? 255 : 60},${k > 0 ? 235 : 40},${k > 0 ? 205 : 25},${abs(k) / 90})`;
            g.fillRect((x * w) / 12, (y * h) / 48 + (x % 2) * 10, w / 12 - 1.5, h / 48 - 1.5);
          }
        for (const x of [0.62, 0.7]) {
          g.fillStyle = '#a5714f';
          g.fillRect(w * x, 0, w * 0.035, h);
        }
        for (let i = 0; i < 4; i++) {
          g.fillStyle = '#b08d6c';
          g.fillRect(0, i * 256, w, 26);
          g.fillStyle = 'rgba(50,34,22,.4)';
          g.fillRect(0, i * 256 + 26, w, 5);
        }
        /* enredadera: manto parejo que trepa más en unos puntos que en otros */
        for (let i = 0; i < 5200; i++) {
          const y = R(0, h),
            t = (y / h) * 2 * PI,
            top = 0.2 + 0.2 * Math.sin(t * 2 + 1) + 0.14 * Math.sin(t * 5) + 0.07 * Math.sin(t * 11 + 2),
            x = w * (0.1 + max(0, top) * R() ** 1.3 * 1.25);
          if (top < 0.03) continue;
          g.fillStyle = ['#38522a', '#4a6a33', '#5f7f3e', '#2c4122'][floor(R(0, 4))];
          g.beginPath();
          g.arc(x, y, R(2, 6), 0, 7);
          g.fill();
        }
      });
    strip(
      [
        [0, -1.6],
        [0, 4.7],
        [0.34, 4.7],
        [0.34, -1.6],
      ].map(([d, y]) => [side * (ROAD_HALF + 5.4 + d), y]),
      floor(from / STEP),
      floor(to / STEP),
      24,
      photoMaterial(
        new THREE.MeshStandardMaterial({ map: wall, roughness: 0.93, side: 2 }),
        photos.con,
        photos.panN,
        0.5,
        0.4,
        0.6,
        3,
      ),
      true,
    ).geometry.attributes.uv.array.forEach((v, i, a) => {
      /* la cara que ve el que maneja se lleva toda la textura */
      if (i % 2 == 0) a[i] = [0.02, 0.98, 1, 0.02][(i / 2) % 4];
    });
    for (let s = from; s < to; s += 8) {
      const o = trackAt(s + 4, side * (ROAD_HALF + 5.57), {});
      solidBox('edif', o.x, o.z, o.h, 0.2, 4.1, o.y - 2, o.y + 4.7);
    }
  }

  /* ---------- Pórticos con letreros verdes ---------- */
  const signFace = (w, h, draw) => {
    const t = canvasTexture(w, h, draw, false);
    return nightLit(
      new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: '#9fb8ac', roughness: 0.55 }),
    );
  };
  const green = ([title, sub, arrow]) =>
    signFace(768, 352, (g, w, h) => {
      g.fillStyle = '#0b6b43';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#eafff2';
      g.lineWidth = 8;
      g.beginPath();
      g.roundRect(12, 12, w - 24, h - 24, 26);
      g.stroke();
      write(g, title, 44, 158, 128, '#f2fff8', w - 230, '700');
      write(g, sub, 46, 280, 92, '#f2fff8', w - 230, '600');
      g.save();
      g.translate(w - 104, h / 2);
      g.rotate({ '↑': 0, '→': PI / 4, '←': -PI / 4 }[arrow]);
      g.fillStyle = '#f2fff8';
      g.beginPath();
      for (const [x, y] of [
        [0, -98],
        [62, -28],
        [22, -28],
        [22, 98],
        [-22, 98],
        [-22, -28],
        [-62, -28],
      ])
        g.lineTo(x, y);
      g.fill();
      g.restore();
    });
  const hang = (o, x, y, z, w, h, mat) => {
    const p = o.q(-x, y, z),
      m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(...p);
    m.rotation.y = o.a + PI;
    scene.add(m);
  };
  const steel = new Batch(vertexColorMat);
  for (const { s, signs } of gantries) {
    const t = trackAt(s, 0, {}),
      o = place(t.x, t.y, t.z, t.h),
      S = steel.at(o.x, o.z),
      grey = rgb('#8b9599'),
      D = ROAD_HALF + 1.9;
    for (const x of [-D, D]) {
      putBox(S, o, x - 0.24, x + 0.24, -1, 9.2, -0.24, 0.24, grey);
      const [X, , Z] = o.q(x, 0, 0);
      solidPost('pilar', X, Z, 0.32, o.y - 1, o.y + 9.2);
    }
    /* cercha: cuatro largueros y diagonales */
    for (const y of [7.5, 9])
      for (const z of [-0.5, 0.5]) putBox(S, o, -D, D, y - 0.09, y + 0.09, z - 0.09, z + 0.09, grey);
    for (let x = -D; x < D; x += 1.36)
      for (const z of [-0.5, 0.5]) {
        const a = o.q(x, 7.5, z),
          b = o.q(x + 0.16, 7.5, z),
          c = o.q(x + 1.4, 9, z),
          d = o.q(x + 1.24, 9, z);
        S.quad(a, b, c, d, o.n(0, z), [0, 0, 0, 0, 0, 0, 0, 0], grey);
      }
    solidBox('tablero', o.x, o.z, o.a, D, 0.8, o.y + 6.4, o.y + 10.4);
    signs.forEach((sg, i) => {
      const x = (i - (signs.length - 1) / 2) * 8.7;
      hang(o, x, 8.35, -0.78, 7.9, 3.62, green(sg));
      putBox(S, o, -x - 4, -x + 4, 6.5, 10.2, -0.74, -0.6, rgb('#5d676b'));
    });
  }

  /* ---------- Pasos elevados ---------- */
  const C = new Batch(concrete),
    pale = rgb('#cfc4b2'),
    shade = rgb('#a99d8b');
  for (const { s, name } of overpasses) {
    const t = trackAt(s, 0, {}),
      o = place(t.x, t.y, t.z, t.h),
      S = C.at(o.x, o.z),
      deck = 7.2, // por debajo
      thick = 1.5,
      half = 5.6,
      right = -34, // en el mundo local, +x es la izquierda del que maneja
      left = 80;
    putBox(S, o, right, left, deck, deck + thick, -half + 0.9, half - 0.9, shade);
    putBox(S, o, right, left, deck + thick - 0.3, deck + thick, -half, half, pale);
    for (const z of [-half, half]) {
      putBox(S, o, right, left, deck + thick, deck + thick + 0.95, z - 0.16, z + 0.16, pale);
      for (let x = right + 2; x < left; x += 4)
        putBox(
          S,
          o,
          x - 0.06,
          x + 0.06,
          deck + thick + 0.95,
          deck + thick + 2.5,
          z - 0.06,
          z + 0.06,
          rgb('#7d868a'),
        );
      putBox(S, o, right, left, deck + thick + 2.4, deck + thick + 2.5, z - 0.05, z + 0.05, rgb('#7d868a'));
    }
    solidBox(
      'tablero',
      ...((q) => [q[0], q[2]])(o.q((right + left) / 2, 0, 0)),
      o.a,
      (left - right) / 2,
      half,
      o.y + deck,
      o.y + deck + thick + 1,
    );
    /* pilares en pareja, con viga cabezal */
    for (const x of [-ROAD_HALF - 3.4, ROAD_HALF + 4.2, 77]) {
      putBox(S, o, x - 1, x + 1, deck - 1.1, deck, -half + 0.4, half - 0.4, shade);
      for (const z of [-2.9, 2.9]) {
        putBox(S, o, x - 0.6, x + 0.6, -7, deck - 1, z - 0.6, z + 0.6, pale);
        const [X, , Z] = o.q(x, 0, z);
        solidBox('pilar', X, Z, o.a, 0.6, 0.6, o.y - 7, o.y + deck);
      }
    }
    /* rampas de tierra armada que bajan al barrio */
    for (const [x0, dir] of [
      [right, -1],
      [left, 1],
    ])
      for (let i = 0; i < 8; i++) {
        const a = x0 + dir * i * 6,
          b = a + dir * 6,
          ya = lerp(deck + thick, 0.4, smooth(0, 8, i) * 0.5 + i / 16),
          yb = lerp(deck + thick, 0.4, smooth(0, 8, i + 1) * 0.5 + (i + 1) / 16),
          [x, X] = dir > 0 ? [a, b] : [b, a],
          [y, Y] = dir > 0 ? [ya, yb] : [yb, ya];
        for (const z of [-half, half])
          S.quad(
            o.q(x, -9, z),
            o.q(X, -9, z),
            o.q(X, Y + 0.95, z),
            o.q(x, y + 0.95, z),
            o.n(0, z / half),
            [0, 0, 0, 0, 0, 0, 0, 0],
            pale,
          );
        S.quad(
          o.q(x, y, half),
          o.q(X, Y, half),
          o.q(X, Y, -half),
          o.q(x, y, -half),
          [0, 1, 0],
          [0, 0, 0, 0, 0, 0, 0, 0],
          rgb('#55575a'),
        );
        if (i == 0)
          S.quad(
            o.q(a, -9, half),
            o.q(a, -9, -half),
            o.q(a, deck + thick, -half),
            o.q(a, deck + thick, half),
            o.n(-dir, 0),
            [0, 0, 0, 0, 0, 0, 0, 0],
            shade,
          );
      }
    hang(
      o,
      -5,
      deck + thick * 0.5 + 0.2,
      -half - 0.22,
      8.4,
      1.35,
      signFace(1024, 160, (g, w, h) => {
        g.fillStyle = '#0b6b43';
        g.fillRect(0, 0, w, h);
        write(g, name, w / 2, 122, 124, '#f2fff8', w - 60, '700', 'center');
      }),
    );
  }
  C.done();
  steel.done();

  /* ---------- Barrios bajos ---------- */
  const wood = '#6d5646',
    trim = '#f4efe4',
    gable = (w, d, h, y, c) => {
      const g = new THREE.BufferGeometry(),
        W = w / 2,
        D = d / 2,
        v = [
          [-W, 0, D, W, 0, D, W, h, 0, -W, h, 0],
          [W, 0, -D, -W, 0, -D, -W, h, 0, W, h, 0],
        ].flatMap(([a, b, c0, d0, e, f, g0, h0, i, j, k, l]) => [
          a,
          b,
          c0,
          d0,
          e,
          f,
          g0,
          h0,
          i,
          a,
          b,
          c0,
          g0,
          h0,
          i,
          j,
          k,
          l,
        ]);
      v.push(-W, 0, -D, -W, 0, D, -W, h, 0, W, 0, D, W, 0, -D, W, h, 0);
      g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      g.computeVertexNormals();
      return { g, m: matrix4(0, y, 0), c };
    },
    /* cada casa: cuerpo pintable y vidrios aparte. Las dos fachadas largas miran a ±z */
    panes = (l) => merge(l.map(([w, h, x, y, z]) => box(w, h, 0.08, x, y, z, '#fff'))),
    HOUSES = [
      [
        merge([
          box(11.5, 5, 8.4, 0, 0.6, 0, '#ffffff'),
          gable(12.9, 10, 2, 3.05, '#8a5a44'),
          box(3.4, 0.2, 2.2, -2.8, 2.7, 5, '#8a5a44'),
          box(0.2, 2.8, 0.2, -4.3, 1.4, 5.9, trim),
          box(0.2, 2.8, 0.2, -1.3, 1.4, 5.9, trim),
          box(3.2, 2.3, 0.12, 3.6, 1.1, 4.24, trim),
        ]),
        panes([
          [2, 1.2, -2.8, 1.7, 4.22],
          [1.6, 1.2, 0.4, 1.7, 4.22],
          [1.8, 1.2, -3, 1.7, -4.22],
          [1.8, 1.2, 2, 1.7, -4.22],
        ]),
      ],
      [
        merge([
          box(12.5, 5.4, 8, 0, 0.7, 0, '#ffffff'),
          box(13.4, 0.35, 9, 0, 3.55, 0, trim),
          box(5, 4.6, 3, 3, 0.5, 4.6, '#efe7dc'),
          box(5.6, 0.3, 3.8, 3, 2.95, 4.7, trim),
          box(3.6, 2.2, 0.12, 3, 1.1, 6.16, wood),
        ]),
        panes([
          [3.4, 1.5, -3, 1.7, 4.03],
          [1.2, 1.2, -5.4, 1.7, 4.03],
          [2.6, 1.2, -2, 1.8, -4.03],
          [1.8, 1.2, 3, 1.8, -4.03],
        ]),
      ],
      [
        /* apartamentos sobre postes, con el parqueo debajo */
        merge([
          box(14, 5.8, 11, 0, 5.6, -1, '#ffffff'),
          box(14, 5.4, 5, 0, 0, -4, '#e3d8c8'),
          ...[-6.4, -2.2, 2.2, 6.4].map((x) => box(0.25, 3, 0.25, x, 1.3, 4, '#5b6468')),
          box(14.5, 0.3, 11.5, 0, 8.6, -1, trim),
          box(5.2, 1.3, 0.1, -3, 6.9, 4.56, '#c98f72'),
        ]),
        panes([
          [2.4, 1.2, -4.2, 4.6, 4.53],
          [2.4, 1.2, 0, 4.6, 4.53],
          [2.4, 1.2, 4.4, 4.6, 4.53],
          [2.4, 1.2, 2.6, 7.2, 4.53],
          [2, 1.2, 5.6, 7.2, 4.53],
          [2.2, 1.2, -4, 4.8, -6.53],
          [2.2, 1.2, 3, 4.8, -6.53],
        ]),
      ],
    ].map(([g, p]) => [
      [g, paintedMat()],
      [p, paneMat()],
    ]),
    homes = [[], [], []],
    palms = [],
    trees = [],
    B = cityBatches();
  const settle = (x, z, turn, gap) => {
    const q = freeLot(x, z, 8, gap);
    if (!q) return;
    /* en pendiente fuerte no se construye */
    const tilt = abs(ground(x + 6, z).y - ground(x - 6, z).y) + abs(ground(x, z + 6).y - ground(x, z - 6).y);
    if (tilt > 5) return;
    const t = R() < 0.44 ? 0 : R() < 0.66 ? 1 : 2;
    homes[t].push({
      m: matrix4(x, q.y + 0.1, z, 0, turn, 0, R(0.92, 1.08), R(0.95, 1.12), R(0.92, 1.05)),
      c: rgb(STUCCO[floor(R(0, STUCCO.length))], R(0.85, 1.05)),
    });
    if (R() < 0.34)
      palms.push({ m: matrix4(x + 7.4, q.y, z + R(-6, 6), 0, R(0, 6), 0, 1.4, R(1.2, 2.1), 1.4) });
    else if (R() < 0.6) {
      const k = R(0.8, 1.35);
      trees.push({ m: matrix4(x + 7.2, q.y, z + R(-7, 7), 0, R(0, 6), 0, k, k, k) });
    }
  };
  for (const m of cityBlocks()) {
    if (m.c >= 0.13) continue;
    /* una de cada seis manzanas es comercio o bodega */
    if (R() < 0.16) {
      const q = freeLot(m.x, m.z, 22, 26);
      if (q) {
        const b = putBlock(B, m.x, m.z, R(34, 46), R(20, 28), R(6, 9), q.y, 0, R, {
          style: 3,
          solid: q.n.r < 60,
        });
        if (R() < 0.6)
          putAd(B, place(m.x, q.y + b.H, m.z, R() < 0.5 ? PI / 2 : -PI / 2), floor(R(0, ADS_N)), 12, 2);
        continue;
      }
    }
    for (const k of [-1, 1])
      for (let i = 0; i < 3; i++) settle(m.x + (i - 1) * 17 + R(-1, 1), m.z + k * 9.5, k > 0 ? 0 : PI, 18);
  }
  B.done();
  /* detrás del muro, palmas sueltas que asoman */
  for (let s = soundWall.from + 6; s < soundWall.to; s += R(13, 34)) {
    const o = trackAt(s, soundWall.side * (ROAD_HALF + R(8, 13)), {});
    if (!inFlight(o.x, o.z))
      palms.push({ m: matrix4(o.x, ground(o.x, o.z).y, o.z, 0, R(0, 6), 0, 1.5, R(1.5, 2.3), 1.5) });
  }
  solidPosts(
    palms.filter((e) => {
      const p = e.m.elements;
      return trackPoints.some((q, i) => i % 4 == 0 && hypot(q.x - p[12], q.z - p[14]) < 40);
    }),
    'palma',
    0.12,
    10,
  );
  HOUSES.forEach((h, i) => instancedChunks(h, homes[i], 950, false, 300));
  instancedChunks(tallPalm(), palms, 620, false, 300);
  instancedChunks(oak(), trees, 420, false, 300);
}
if (track.zones) buildFreeway();
