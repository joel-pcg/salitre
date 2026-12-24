import * as THREE from 'three';
import { PI, abs, atan2, color3, cos, lerp, randRange, rnd, sin, vec3 } from '../core/util.js';
import { ROAD_HALF } from '../config/data.js';
import { track } from '../config/tracks.js';
import { scene } from '../render/renderer.js';
import { STEP, TRACK_N, atA, curvature, deltaS, trackAt, wrapIndex } from './track.js';
import { inMouth } from './shortcut.js';
import { urbanEnd, urbanStart } from './ground.js';
import { box, cyl, matrix4, merge, vertexColorMat } from './geometry.js';
import { solidBox, solidPost } from './solids.js';
import { instancedChunks } from './instances.js';
import { Panels, carGeometry, carPaint, shadowGeo, shadowMat } from '../cars/model.js';

/* ---------- Vida en la calle ---------- */
{
  /* postes de luz con cables */
  const ps = [],
    ln = [];
  let prev = null;
  for (let i = urbanStart + 3; i < TRACK_N + urbanEnd; i += 13) {
    const o = trackAt(i * STEP, -(ROAD_HALF + 3.4), atA),
      h = o.h,
      m = matrix4(o.x, o.y, o.z, 0, h);
    ps.push({ m });
    solidPost('poste', o.x, o.z, 0.2, o.y - 1, o.y + 9.6);
    const ends = [
      [-0.95, 8.9],
      [0, 9.05],
      [0.95, 8.9],
      [0.25, 7.3],
      [0.25, 6.9],
    ].map(([a, y]) => vec3(a, y, 0).applyMatrix4(m));
    if (prev)
      ends.forEach((e, j) => {
        const a = prev[j];
        let q = a;
        for (let k = 1; k <= 8; k++) {
          const t = k / 8,
            p = a.clone().lerp(e, t);
          p.y -= sin(PI * t) * (j > 2 ? 0.95 : 0.6);
          ln.push(q, p);
          q = p;
        }
      });
    prev = ends;
  }
  instancedChunks(
    [
      [
        merge([
          cyl(0.13, 0.2, 10.4, 0, 4.6, 0, '#8f8674'),
          box(2.2, 0.12, 0.14, 0, 8.75, 0.0, '#6b5b48'),
          cyl(0.05, 0.06, 0.2, -0.95, 8.88, 0, '#3e5a58'),
          cyl(0.05, 0.06, 0.2, 0, 8.95, 0, '#3e5a58'),
          cyl(0.05, 0.06, 0.2, 0.95, 8.88, 0, '#3e5a58'),
          cyl(0.28, 0.28, 0.85, 0.5, 7.7, 0, '#7d8583', 0, 0, 16),
          box(0.4, 0.5, 0.25, -0.2, 2.2, 0, '#a7aba4'),
        ]),
        vertexColorMat,
      ],
    ],
    ps,
    420,
    true,
  );
  scene.add(
    new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(ln),
      new THREE.LineBasicMaterial({ color: '#1b1f20' }),
    ),
  );
  /* postes de la defensa y señales */
  const gp = [];
  for (let i = urbanEnd; i < urbanStart; i++)
    for (const s of [-1, 1]) {
      if (s < 0 && inMouth(i, -1)) continue;
      const o = trackAt(i * STEP, s * (ROAD_HALF + 0.32), atA);
      gp.push({ m: matrix4(o.x, o.y, o.z, 0, o.h) });
    }
  instancedChunks(
    [
      [
        merge([
          box(0.12, 1.2, 0.14, 0, 0.2, 0, '#8d9492'),
          box(0.09, 0.1, 0.02, -0.0, 0.72, -0.08, '#ffb02e'),
        ]),
        vertexColorMat,
      ],
    ],
    gp,
    170,
    false,
  );
  /* carros parqueados */
  const cols = ['#d8d5cc', '#7c8c94', '#2b5468', '#9c382f', '#c99538', '#47614e', '#24282b', '#e9e6dd'],
    by = { sedan: [], suv: [], van: [] };
  for (let i = urbanStart + 6; i < TRACK_N + urbanEnd - 6; i += 3)
    for (const s of [-1, 1])
      if (rnd() < 0.13 && abs(curvature[wrapIndex(i)]) < 0.01 && abs(deltaS(i * STEP)) > 45) {
        const k = ['sedan', 'sedan', 'suv', 'van'][(rnd() * 4) | 0],
          o = trackAt(i * STEP, s * (ROAD_HALF + (s < 0 ? 5.6 : 5.2)), atA);
        by[k].push({
          m: matrix4(o.x, o.y + 0.14, o.z, 0, o.h + (rnd() < 0.3 ? PI : 0) + randRange(-0.03, 0.03)),
          c: color3(cols[(rnd() * 8) | 0]),
        });
        i += 1;
      }
  for (const k in by)
    for (const e of by[k]) {
      const p = e.m.elements;
      e.col = solidBox(
        'carro',
        p[12],
        p[14],
        atan2(p[8], p[10]),
        0.92,
        2.2,
        p[13] - 0.3,
        p[13] + (k == 'van' ? 1.95 : k == 'suv' ? 1.7 : 1.42),
        e,
      );
    }
  for (const k in by) {
    const G = carGeometry(k, 0.4),
      m = carPaint(k, '#fff', 0, { solid: 1 });
    m.tint = true;
    m.U.uTL.value.w *= 0.999;
    m.U.uNight = { value: -1 };
    const W = new Panels();
    for (const z of [-G.s.ax, G.s.ax])
      for (const x of [-1, 1]) {
        const w = G.wheel,
          a = w.attributes;
        for (let i = 0; i < a.position.count; i++) {
          W.p.push(a.position.getX(i) + x * G.wx(z), a.position.getY(i) + G.s.rr, a.position.getZ(i) + z);
          W.n.push(a.normal.getX(i), a.normal.getY(i), a.normal.getZ(i));
          W.i.push(a.aI.getX(i));
          W.q.push(0, 0, 0, 0);
        }
      }
    W.weld = () => {};
    instancedChunks(
      [
        [G.body, m],
        [W.done(), m],
      ],
      by[k],
      230,
      true,
    );
    instancedChunks([[shadowGeo.clone().translate(0, 0.03, 0), shadowMat]], by[k], 230, false);
  }
  /* yolas, veleros y faro */
  const hull = (L, w, h, c, c2) => {
    const B = [];
    const g = new THREE.CylinderGeometry(1, 0.62, 1, 20, 1);
    B.push(
      { g, m: matrix4(0, 0, 0, 0, 0, 0, w, h, L), c },
      {
        g: new THREE.CylinderGeometry(1.03, 1.03, 0.14, 20),
        m: matrix4(0, h * 0.5, 0, 0, 0, 0, w, 1, L),
        c: c2,
      },
      {
        g: new THREE.CylinderGeometry(0.86, 0.86, 0.05, 20),
        m: matrix4(0, h * 0.5 + 0.06, 0, 0, 0, 0, w, 1, L),
        c: '#8b6f4e',
      },
    );
    return B;
  };
  const sail = (pts, c) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    g.computeVertexNormals();
    return { g, m: matrix4(0, 0, 0), c };
  };
  const yola = merge([
      ...hull(3.2, 1, 0.9, '#2c86a8', '#f5efe0'),
      box(1.7, 0.08, 0.4, 0, 0.35, 0.6, '#e4553f'),
      box(1.7, 0.08, 0.4, 0, 0.35, -1, '#e4553f'),
      box(0.4, 0.8, 0.4, 0, 0.6, -3.1, '#2b2f31'),
    ]),
    vel = merge([
      ...hull(6, 1.7, 1.7, '#f3efe6', '#1f4e6b'),
      cyl(0.09, 0.12, 14, 0, 7, 0.6, '#d8d2c4'),
      sail([0, 1.8, 0.3, 0, 13.6, 0.5, 0, 2, -5.4], '#fbf4e6'),
      sail([0, 1.6, 5.6, 0, 12.4, 0.8, 0, 1.8, 1], '#f2c9a4'),
      box(1.8, 0.8, 2.6, 0, 1.2, -1, '#e9e3d6'),
    ]);
  const Y = [],
    Ve = [];
  for (let i = 0; i < 14; i++)
    Y.push({
      m: matrix4(randRange(...track.boats.near.x), 0.1, randRange(...track.boats.near.z), 0, randRange(0, 6)),
    });
  for (let i = 0; i < 8; i++)
    Ve.push({
      m: matrix4(
        randRange(...track.boats.far.x),
        0.2,
        randRange(...track.boats.far.z),
        0,
        randRange(0, 6),
        randRange(-0.06, 0.06),
      ),
    });
  instancedChunks([[yola, vertexColorMat]], Y, 1500);
  instancedChunks([[vel, vertexColorMat]], Ve, 3000);
  if (track.lighthouse) {
    const [lx, lz] = track.lighthouse,
      L = [];
    for (let i = 0; i < 7; i++)
      L.push(
        cyl(
          3.1 - i * 0.24 - 0.24,
          3.1 - i * 0.24,
          4.2,
          0,
          3 + i * 4.2,
          0,
          i % 2 ? '#d9503d' : '#f6efe2',
          0,
          0,
          28,
        ),
      );
    L.push(
      cyl(2.6, 2.6, 0.4, 0, 30.4, 0, '#2d3b40', 0, 0, 28),
      cyl(1.2, 1.2, 2.4, 0, 31.7, 0, '#ffe2a6', 0, 0, 16),
      cyl(0.15, 1.8, 1.4, 0, 33.6, 0, '#d9503d', 0, 0, 20),
      box(9, 4, 6, 6.5, 1.5, 0, '#f3e9d6'),
      box(9.6, 0.5, 6.6, 6.5, 3.7, 0, '#d9503d'),
    );
    for (let i = 0; i < 16; i++) {
      const g = new THREE.DodecahedronGeometry(randRange(2.5, 6), 0),
        a = randRange(0, 6.28);
      L.push({
        g,
        m: matrix4(
          cos(a) * randRange(6, 15),
          -1.8,
          sin(a) * randRange(6, 13),
          randRange(0, 3),
          randRange(0, 3),
        ),
        c: ['#6d6255', '#7f7363', '#5b5248'][i % 3],
      });
    }
    L.push(cyl(16, 19, 3, 0, -1.4, 0, '#8a7a62', 0, 0, 24));
    const f = new THREE.Mesh(merge(L), vertexColorMat);
    f.position.set(lx, 1.2, lz);
    f.castShadow = true;
    scene.add(f);
  }
  /* banderines sobre la salida */
  const fl = [];
  for (const s of [-46, -30, -14, 16, 32, 48]) {
    const a = trackAt(s, -ROAD_HALF - 1.2, {}),
      b = trackAt(s, ROAD_HALF + 1.2, {});
    for (let i = 0; i < 22; i++) {
      const t = (i + 0.5) / 22,
        y = 7.4 - sin(PI * t) * 1.1;
      fl.push(
        sail([-0.34, 0, 0, 0.34, 0, 0, 0, -0.75, 0], ['#d9503d', '#f6efe2', '#1f9c90', '#efb12f'][i % 4]),
      );
      fl.at(-1).m = matrix4(lerp(a.x, b.x, t), a.y + y, lerp(a.z, b.z, t), randRange(-0.3, 0.3), a.h);
    }
    for (const q of [a, b]) fl.push(cyl(0.06, 0.08, 7.6, q.x, q.y + 3.8, q.z, '#e9e2d4'));
  }
  const fm = new THREE.Mesh(merge(fl), vertexColorMat);
  fm.castShadow = true;
  scene.add(fm);
}
