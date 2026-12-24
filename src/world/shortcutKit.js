import * as THREE from 'three';
import { PI, abs, cos, floor, sin } from '../core/util.js';
import { scene } from '../render/renderer.js';
import { STEP, slopes, tanX, tanZ, trackAt, trackPoints } from './track.js';
import { CUT_STEP, cutPath, shortcut } from './shortcut.js';
import { canvasTexture } from './textures.js';
import { box, cyl, matrix4, merge, vertexColorMat } from './geometry.js';
import { solidPost } from './solids.js';
import { props } from './ramps.js';

/* ---------- Herramientas para armar atajos ---------- */
/** Azar propio de cada escena: sumar cosas en un atajo no mueve el resto del mundo. */
export const makeRand = (seed) => {
  return (a = 0, b = 1) => {
    seed = (seed * 16807) % 2147483647;
    return a + (seed / 2147483647) * (b - a);
  };
};
const from0 = floor(shortcut.s0 / STEP) - 15,
  to0 = floor(shortcut.s1 / STEP) + 29;
/** Lado `r` y altura `y` de la vía más cercana, con el mismo cálculo que usa la física. */
export function nearRoad(x, z) {
  let b = 1e12,
    k = 0;
  for (let i = from0; i < to0; i++) {
    const d = (trackPoints[i].x - x) ** 2 + (trackPoints[i].z - z) ** 2;
    if (d < b) {
      b = d;
      k = i;
    }
  }
  const q = trackPoints[k];
  return {
    r: abs((x - q.x) * -tanZ[k] + (z - q.z) * tanX[k]),
    y: q.y + slopes[k] * ((x - q.x) * tanX[k] + (z - q.z) * tanZ[k]),
  };
}
export const fromRoad = (x, z) => nearRoad(x, z).r;
/** Extruye columnas `[d, altura]` a lo largo del atajo; `shape(i, j)` puede moverlas o quitarlas. */
export function ribbon(cols, mat, vScale, shape, from = 0) {
  const P = cutPath,
    m = cols.length,
    p = [],
    u = [],
    keep = [],
    ix = [];
  for (let i = 0; i < P.n; i++)
    for (let j = 0; j < m; j++) {
      const q = shape(i, j, cols[j]);
      p.push(P.x[i] - P.tz[i] * q[0], P.y[i] + q[1], P.z[i] + P.tx[i] * q[0]);
      u.push(j / (m - 1), ((i - from) * CUT_STEP) / vScale);
      keep.push(q[2] !== false);
    }
  for (let i = 0; i < P.n - 1; i++)
    for (let j = 0; j < m - 1; j++) {
      const q = i * m + j;
      if (!keep[q] || !keep[q + 1] || !keep[q + m] || !keep[q + m + 1]) continue;
      ix.push(q, q + 1, q + m, q + 1, q + m + 1, q + m);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
  g.setIndex(ix);
  g.computeVertexNormals();
  const o = new THREE.Mesh(g, mat);
  o.receiveShadow = true;
  scene.add(o);
  return o;
}
/** Objeto suelto: choca, frena según `slow` y sale volando según `up`. `len` es medio largo si está acostado. */
export function addProp(k, list, o, d, s, q) {
  const a = o.h + q.turn,
    e = { m: q.m || matrix4(o.x, o.y + 0.01, o.z, 0, a), h: q.h, onCut: true },
    p = {
      k,
      e,
      s,
      d,
      a,
      x: o.x,
      y: o.y,
      z: o.z,
      r: q.r,
      len: q.len,
      h2: q.h2,
      m: q.slow,
      up: q.up,
      b: null,
    };
  e.prop = p;
  list.push(e);
  props.push(p);
}
/** Letrero con dos postes. Si le das a uno, se cae completo. `draw` pinta la cara. */
export function sign({ s, d, w, h, y, turn = 0, px, frame = '#5f3f24', post = '#6e4b2e' }, draw) {
  const o = trackAt(s, d, {}),
    g = new THREE.Group(),
    f = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshStandardMaterial({
        roughness: 0.85,
        map: canvasTexture(
          px[0],
          px[1],
          (c, a, b) => {
            draw(c, a, b);
          },
          false,
        ),
      }),
    ),
    q = w * 0.38,
    b = new THREE.Mesh(
      merge([
        box(w + 0.2, h + 0.2, 0.14, 0, y, -0.1, frame),
        cyl(0.14, 0.17, y + h / 2 + 1.4, -q, (y + h / 2) / 2 - 0.6, -0.24, post),
        cyl(0.14, 0.17, y + h / 2 + 1.4, q, (y + h / 2) / 2 - 0.6, -0.24, post),
      ]),
      vertexColorMat,
    );
  f.position.y = y;
  g.add(f, b);
  g.position.set(o.x, o.y, o.z);
  g.rotation.y = o.h + PI + turn;
  g.traverse((m) => (m.castShadow = true));
  scene.add(g);
  g.updateMatrix();
  /* los dos postes son un solo letrero: si le das a uno, se cae completo */
  const e = {
    m: g.matrix.clone(),
    ref: [
      {
        i: 0,
        o: {
          setMatrixAt: (_, m) => {
            g.matrixAutoUpdate = false;
            g.matrix.copy(m);
            g.matrixWorldNeedsUpdate = true;
          },
          instanceMatrix: {},
        },
      },
    ],
  };
  for (const x of [-q, q])
    e.col = solidPost(
      'letrero',
      o.x + cos(g.rotation.y) * x,
      o.z - sin(g.rotation.y) * x,
      0.18,
      o.y - 1,
      o.y + y + h / 2,
      e,
    );
}
