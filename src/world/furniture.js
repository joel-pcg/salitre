import * as THREE from 'three';
import { PI, abs, color3, cos, randRange, rnd, sin } from '../core/util.js';
import { ROAD_HALF } from '../config/data.js';
import { scene } from '../render/renderer.js';
import { STEP, TRACK_N, atA, atB, curvature, deltaS, trackAt } from './track.js';
import { inMouth } from './shortcut.js';
import { canvasTexture } from './textures.js';
import { urbanEnd, urbanStart } from './ground.js';
import { box, cyl, matrix4, merge, vertexColorMat } from './geometry.js';
import { solidBox, solidPost, solidPosts } from './solids.js';
import { instancedChunks } from './instances.js';
import { canopy, clump, leafMat } from './vegetation.js';

/* ---------- Mobiliario del malecón: cada pieza se puede volar de un golpe ---------- */
{
  const bn = [],
    zf = [],
    ks = [],
    mc = [],
    bo = [];
  let j = 0;
  for (let i = urbanStart + 10; i < TRACK_N + urbanEnd; i += 7) {
    if (abs(deltaS(i * STEP)) < 30) continue;
    j++;
    const o = trackAt(i * STEP, ROAD_HALF + 3.6, atA),
      r = o.h;
    if (j % 3 == 0) {
      bn.push({ m: matrix4(o.x, o.y + 0.14, o.z, 0, r) });
      const q = trackAt(i * STEP + 1.9, ROAD_HALF + 3.6, atB);
      zf.push({ m: matrix4(q.x, q.y + 0.14, q.z, 0, r), h: 0.45 });
    } else if (j % 3 == 1 && rnd() < 0.6) {
      const q = trackAt(i * STEP, ROAD_HALF + 6.6, atB);
      mc.push({ m: matrix4(q.x, q.y + 0.14, q.z, 0, r + randRange(-0.2, 0.2)), h: 0.4 });
    }
    if (j % 11 == 5) {
      const q = trackAt(i * STEP + 4, ROAD_HALF + 5.6, atB);
      ks.push({ m: matrix4(q.x, q.y + 0.14, q.z, 0, r - PI / 2), c: color3('#fff') });
    }
  }
  for (const e of bn) e.h = 0.45;
  const slat = (y, x, rz) => box(0.105, 0.045, 1.95, x, y, 0, '#9c6c42', 0, 0, rz);
  const bench = merge([
    slat(0.47, -0.02),
    slat(0.475, 0.11),
    slat(0.47, 0.24),
    slat(0.62, -0.17, 0.18),
    slat(0.76, -0.2, 0.18),
    slat(0.9, -0.225, 0.18),
    ...[-0.8, 0.8].flatMap((z) => [
      box(0.05, 0.46, 0.05, 0.24, 0.23, z, '#26363b'),
      box(0.05, 0.98, 0.05, -0.2, 0.47, z, '#26363b', 0, 0, 0.13),
      box(0.5, 0.045, 0.05, 0.03, 0.43, z, '#26363b'),
      box(0.42, 0.04, 0.05, 0.03, 0.66, z, '#26363b'),
      box(0.05, 0.24, 0.05, 0.24, 0.55, z, '#26363b'),
    ]),
  ]);
  const bin = merge([
    cyl(0.27, 0.21, 0.78, 0, 0.42, 0, '#1f7f78', 0, 0, 18),
    cyl(0.29, 0.29, 0.06, 0, 0.82, 0, '#e9e2d2', 0, 0, 18),
    cyl(0.22, 0.22, 0.02, 0, 0.856, 0, '#101617', 0, 0, 18),
    cyl(0.275, 0.27, 0.05, 0, 0.6, 0, '#e9e2d2', 0, 0, 18),
    cyl(0.23, 0.23, 0.05, 0, 0.05, 0, '#26363b', 0, 0, 14),
  ]);
  const pot = merge([
    cyl(0.52, 0.36, 0.7, 0, 0.35, 0, '#b9694a', 0, 0, 20),
    cyl(0.57, 0.57, 0.1, 0, 0.68, 0, '#c67a59', 0, 0, 20),
    cyl(0.48, 0.48, 0.04, 0, 0.71, 0, '#3a2a1e', 0, 0, 16),
  ]);
  const um = [];
  for (let i = 0; i < 10; i++) {
    const g = new THREE.ConeGeometry(1.75, 0.62, 1, 1, true, (i / 10) * 2 * PI, (2 * PI) / 10);
    um.push({ g, m: matrix4(0, 2.75, 0), c: i % 2 ? '#e4553f' : '#f6efe2' });
  }
  const cart = merge([
    box(1.9, 0.72, 0.95, 0, 0.82, 0, '#f2b705'),
    box(1.94, 0.1, 0.99, 0, 1.22, 0, '#f6efe2'),
    box(1.7, 0.34, 0.02, 0, 0.82, 0.49, '#1d6f86'),
    box(0.62, 0.5, 0.62, -0.5, 1.5, 0, '#cfe6ea'),
    box(0.66, 0.06, 0.66, -0.5, 1.78, 0, '#e4553f'),
    ...[0.1, 0.32, 0.54, 0.76].map((x, i) =>
      cyl(0.07, 0.07, 0.3, x, 1.42, -0.1, ['#d92f4a', '#2e9e57', '#f2852c', '#7a3fb0'][i], 0, 0, 10),
    ),
    ...[-0.62, 0.62].flatMap((x) => [
      cyl(0.34, 0.34, 0.07, x, 0.34, 0.5, '#1c2224', PI / 2, 0, 20),
      cyl(0.24, 0.24, 0.08, x, 0.34, 0.5, '#c9ced0', PI / 2, 0, 12),
      cyl(0.34, 0.34, 0.07, x, 0.34, -0.5, '#1c2224', PI / 2, 0, 20),
    ]),
    cyl(0.035, 0.035, 2.9, 0, 1.5, 0, '#e9e2d2'),
    box(0.05, 0.05, 0.7, 1.2, 1.02, 0.3, '#26363b'),
    box(0.6, 0.05, 0.05, 1.1, 1.02, 0.3, '#26363b'),
    ...um,
  ]);
  instancedChunks([[bench, vertexColorMat]], bn, 220, true);
  instancedChunks([[bin, vertexColorMat]], zf, 220, true);
  instancedChunks(
    [
      [pot, vertexColorMat],
      [
        canopy([[0, 1.0, 0, 0.55, 0.45, 0.55]], 12, 0.3, 0.7),
        leafMat(clump(['#2d4c22', '#53752f', '#b0246a', '#d93a86', '#f27bb0'], 4, 30, 0.45), {
          vertexColors: true,
        }),
      ],
    ],
    mc,
    240,
    true,
  );
  instancedChunks([[cart, vertexColorMat]], ks, 320, true);
  solidPosts(bn, 'mueble', 0.75, 1);
  solidPosts(zf, 'mueble', 0.28, 0.9);
  solidPosts(mc, 'mueble', 0.5, 1);
  solidPosts(ks, 'mueble', 0.95, 1.6);
  for (const e of ks) e.h = 0.8;
}
/* meta, vallas y curvas */
const signM = (w, h, f, rep) =>
  new THREE.MeshStandardMaterial({
    map: canvasTexture(w, h, f, false),
    emissiveMap: null,
    roughness: 0.7,
    side: rep ? 2 : 0,
  });
function board(s, d, y, w, h, mat, ry = 0, legs = true) {
  const o = trackAt(s, d, atA),
    g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.y = y;
  g.add(m);
  if (legs) {
    const b = new THREE.Mesh(
      merge([
        box(w + 0.5, h + 0.5, 0.25, 0, y, -0.2, '#24434c'),
        box(0.4, y, 0.4, -w * 0.3, y / 2 - 1, -0.2, '#24434c'),
        box(0.4, y, 0.4, w * 0.3, y / 2 - 1, -0.2, '#24434c'),
      ]),
      vertexColorMat,
    );
    b.castShadow = true;
    g.add(b);
  }
  g.position.set(o.x, o.y, o.z);
  g.rotation.y = o.h + PI + ry;
  scene.add(g);
  if (legs)
    for (const q of [-1, 1])
      solidPost(
        'pilar',
        o.x + cos(g.rotation.y) * q * w * 0.3,
        o.z - sin(g.rotation.y) * q * w * 0.3,
        0.28,
        o.y - 1,
        o.y + y,
      );
  return g;
}
const txt = (g, t, x, y, f, c) => {
  g.font = f;
  g.fillStyle = c;
  g.fillText(t, x, y);
};
board(
  0,
  0,
  8.6,
  20,
  2.6,
  signM(1024, 134, (g, w, h) => {
    g.fillStyle = '#ff5b45';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < w / 33; i++)
      for (let j = 0; j < 4; j++)
        if (i < 5 || i > 25) {
          g.fillStyle = (i + j) % 2 ? '#fff6ea' : '#10282f';
          g.fillRect(i * 33.5, j * 33.5, 33.5, 33.5);
        }
    g.textAlign = 'center';
    txt(g, 'SALITRE', w / 2, 108, 'italic 900 118px "Barlow Condensed",Arial Narrow,sans-serif', '#fff6ea');
  }),
  0,
  false,
);
{
  const o = trackAt(0, 0, atA),
    g = new THREE.Mesh(
      merge([
        box(0.7, 10.5, 0.7, -10.4, 4.5, 0, '#24434c'),
        box(0.7, 10.5, 0.7, 10.4, 4.5, 0, '#24434c'),
        box(21.4, 3, 0.5, 0, 8.6, 0.3, '#24434c'),
      ]),
      vertexColorMat,
    );
  g.position.set(o.x, o.y, o.z);
  g.rotation.y = o.h;
  g.castShadow = true;
  scene.add(g);
  for (const q of [-10.4, 10.4])
    solidBox('pilar', o.x + cos(o.h) * q, o.z - sin(o.h) * q, o.h, 0.35, 0.35, o.y - 1, o.y + 9.7);
  const ln = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 3).rotateX(-PI / 2),
    new THREE.MeshStandardMaterial({
      map: canvasTexture(
        576,
        96,
        (g) => {
          for (let i = 0; i < 18; i++)
            for (let j = 0; j < 3; j++) {
              g.fillStyle = (i + j) % 2 ? '#f4ead8' : '#1c1f22';
              g.fillRect(i * 32, j * 32, 32, 32);
            }
        },
        false,
      ),
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  ln.position.set(o.x, o.y + 0.03, o.z);
  ln.rotation.y = o.h;
  ln.receiveShadow = true;
  scene.add(ln);
}
[
  ['Colmado', 'La Esquina', 520, '#12a596', '#fff6ea'],
  ['Frío frío', 'de tamarindo', 1080, '#f2b705', '#3b1420'],
  ['Radio Marea', '99.9', 1900, '#1d3fb8', '#ffd08a'],
  ['Gomas', 'El Primo', 3050, '#fff6ea', '#e4553f'],
  ['Playa', 'La Boya, 2 km', 3900, '#e4553f', '#fff6ea'],
].forEach(([a, b, s, bg, fg], i) =>
  board(
    s,
    i % 2 ? -17 : 17,
    8,
    13,
    6,
    signM(832, 384, (g, w, h) => {
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      g.globalAlpha = 0.16;
      g.fillStyle = fg;
      g.beginPath();
      g.arc(700, 330, 190, 0, 7);
      g.fill();
      g.globalAlpha = 1;
      txt(g, a, 44, 190, 'italic 800 160px "Barlow Condensed",Arial Narrow,sans-serif', fg);
      txt(g, b, 48, 310, '600 96px "Barlow Condensed",Arial Narrow,sans-serif', fg);
    }),
    i % 2 ? -0.35 : 0.35,
  ),
);
{
  const chP = merge([box(0.1, 2, 0.1, 0, 0.7, 0.08, '#8d9492')]);
  const mk = (f) =>
      signM(
        128,
        128,
        (g) => {
          g.fillStyle = '#fff6ea';
          g.fillRect(0, 0, 128, 128);
          g.fillStyle = '#e4553f';
          g.beginPath();
          const X = f ? (x) => 128 - x : (x) => x;
          g.moveTo(X(22), 10);
          g.lineTo(X(62), 10);
          g.lineTo(X(108), 64);
          g.lineTo(X(62), 118);
          g.lineTo(X(22), 118);
          g.lineTo(X(68), 64);
          g.fill();
        },
        true,
      ),
    mr = mk(0),
    ml = mk(1);
  for (let i = 0; i < TRACK_N; i += 5)
    if (abs(curvature[i]) > 0.0085) {
      const l = curvature[i] > 0;
      if (!l && inMouth(i, 3)) continue;
      const sg = board(
        i * STEP,
        l ? ROAD_HALF + 0.9 : -ROAD_HALF - 0.9,
        1.9,
        1.7,
        1.7,
        l ? ml : mr,
        l ? -0.35 : 0.35,
        false,
      );
      const o = trackAt(i * STEP, l ? ROAD_HALF + 0.95 : -ROAD_HALF - 0.95, atA),
        p = new THREE.Mesh(chP, vertexColorMat);
      p.position.set(o.x, o.y, o.z);
      p.rotation.y = o.h;
      scene.add(p);
      sg.updateMatrixWorld();
      p.updateMatrixWorld();
      sg.attach(p);
      sg.traverse((q) => (q.castShadow = true));
      const e = {
        m: sg.matrix.clone(),
        ref: [
          {
            o: {
              setMatrixAt: (_, m) => {
                sg.matrixAutoUpdate = false;
                sg.matrix.copy(m);
                sg.matrixWorldNeedsUpdate = true;
              },
              instanceMatrix: {},
            },
            i: 0,
          },
        ],
      };
      e.col = solidPost(
        'senal',
        sg.position.x,
        sg.position.z,
        0.16,
        sg.position.y - 1,
        sg.position.y + 2.6,
        e,
      );
    }
}
