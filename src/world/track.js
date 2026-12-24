import * as THREE from 'three';
import { abs, atan2, floor, hypot, lerp, max, min, sin, smooth, sqrt, vec3, wrapA } from '../core/util.js';
import { scene } from '../render/renderer.js';

/* ---------- Pista ---------- */
const CONTROL_POINTS = [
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
];
const curve = new THREE.CatmullRomCurve3(
  CONTROL_POINTS.map((p) => vec3(...p)),
  true,
  'centripetal',
);
curve.arcLengthDivisions = 3000;
export const TRACK_N = 1500,
  trackLength = curve.getLength(),
  STEP = trackLength / TRACK_N,
  trackPoints = curve.getSpacedPoints(TRACK_N).slice(0, TRACK_N);
export const wrapIndex = (i) => ((i % TRACK_N) + TRACK_N) % TRACK_N,
  wrapS = (s) => ((s % trackLength) + trackLength) % trackLength,
  deltaS = (d) => {
    d = wrapS(d);
    return d > trackLength / 2 ? d - trackLength : d;
  };
export const tanX = [],
  tanZ = [],
  slopes = [],
  curvature = [],
  cornerSpeed = [];
for (let i = 0; i < TRACK_N; i++) {
  const a = trackPoints[wrapIndex(i - 1)],
    b = trackPoints[wrapIndex(i + 1)],
    l = hypot(b.x - a.x, b.z - a.z);
  tanX[i] = (b.x - a.x) / l;
  tanZ[i] = (b.z - a.z) / l;
  slopes[i] = (b.y - a.y) / l;
}
{
  const k0 = tanX.map(
    (_, i) =>
      wrapA(
        atan2(tanX[wrapIndex(i + 3)], tanZ[wrapIndex(i + 3)]) -
          atan2(tanX[wrapIndex(i - 3)], tanZ[wrapIndex(i - 3)]),
      ) /
      (6 * STEP),
  );
  for (let i = 0; i < TRACK_N; i++) {
    let s = 0;
    for (let j = -5; j <= 5; j++) s += k0[wrapIndex(i + j)];
    curvature[i] = s / 11;
  }
}
for (let i = 0; i < TRACK_N; i++) cornerSpeed[i] = min(90, sqrt(33 / max(abs(curvature[i]), 0.001)));
for (let j = 0; j < 2; j++)
  for (let i = TRACK_N - 1; i >= 0; i--)
    cornerSpeed[i] = min(cornerSpeed[i], sqrt(cornerSpeed[wrapIndex(i + 1)] ** 2 + 2 * 20 * STEP));
export function trackAt(s, d, o) {
  s = wrapS(s) / STEP;
  const i = floor(s) % TRACK_N,
    j = (i + 1) % TRACK_N,
    f = s - floor(s);
  const tx = lerp(tanX[i], tanX[j], f),
    tz = lerp(tanZ[i], tanZ[j], f);
  o.x = lerp(trackPoints[i].x, trackPoints[j].x, f) - tz * d;
  o.z = lerp(trackPoints[i].z, trackPoints[j].z, f) + tx * d;
  o.y = lerp(trackPoints[i].y, trackPoints[j].y, f);
  o.h = atan2(tx, tz);
  o.sl = lerp(slopes[i], slopes[j], f);
  o.i = i;
  return o;
}
export const atA = {},
  atB = {};
export function nearestTrack(x, z) {
  let b = 1e12,
    k = 0;
  for (let i = 0; i < TRACK_N; i += 5) {
    const d = (trackPoints[i].x - x) ** 2 + (trackPoints[i].z - z) ** 2;
    if (d < b) {
      b = d;
      k = i;
    }
  }
  const d = (x - trackPoints[k].x) * -tanZ[k] + (z - trackPoints[k].z) * tanX[k];
  return { k, r: sqrt(b), d };
}
export const hash2 = (x, z) => {
  const s = sin(x * 127.1 + z * 311.7) * 43758.5;
  return s - floor(s);
};
const valueNoise = (x, z) => {
  const i = floor(x),
    j = floor(z);
  let f = x - i,
    g = z - j;
  f = f * f * (3 - 2 * f);
  g = g * g * (3 - 2 * g);
  return lerp(lerp(hash2(i, j), hash2(i + 1, j), f), lerp(hash2(i, j + 1), hash2(i + 1, j + 1), f), g);
};
export const fbm2 = (x, z) =>
  valueNoise(x, z) * 0.55 + valueNoise(x * 2.1, z * 2.1) * 0.3 + valueNoise(x * 4.3, z * 4.3) * 0.15;
/* caminos que cortan el terreno: cada uno recibe (x, z, altura) y devuelve la altura nueva */
export const terrainCuts = [];
export function ground(x, z) {
  const n = nearestTrack(x, z),
    y = trackPoints[n.k].y,
    out = n.d > 0,
    no = 1 - smooth(-160, 60, z);
  const hill = y + (fbm2(x * 0.006 + 9, z * 0.006) * 150 - 28) * no;
  let w;
  if (out) {
    const mount = lerp(-14, hill, no) - smooth(180, 420, n.r) * 160;
    w = mount;
  } else w = lerp(5.5, hill, no);
  const near0 = out && no < 0.5 ? 22 : 17;
  let gy = lerp(y - 0.7, w, smooth(near0, out && no < 0.5 ? 62 : 110, n.r));
  for (const cut of terrainCuts) gy = cut(x, z, gy);
  return { y: gy, n, no, out };
}
/* extruye un perfil [[d,y]...] a lo largo de la pista */
export function strip(prof, a, b, vs, mat, sh) {
  const n = b - a,
    m = prof.length,
    p = [],
    u = [],
    ix = [];
  for (let i = 0; i <= n; i++) {
    const k = wrapIndex(a + i);
    for (let j = 0; j < m; j++) {
      const d = prof[j][0];
      p.push(trackPoints[k].x - tanZ[k] * d, trackPoints[k].y + prof[j][1], trackPoints[k].z + tanX[k] * d);
      u.push(j / (m - 1), (i * STEP) / vs);
    }
  }
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m - 1; j++) {
      const q = i * m + j;
      ix.push(q, q + 1, q + m, q + 1, q + m + 1, q + m);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
  g.setIndex(ix);
  g.computeVertexNormals();
  const o = new THREE.Mesh(g, mat);
  o.receiveShadow = true;
  o.castShadow = !!sh;
  scene.add(o);
  return o;
}
