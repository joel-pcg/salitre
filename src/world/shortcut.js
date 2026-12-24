import * as THREE from 'three';
import { abs, atan2, clamp, floor, hypot, lerp, max, min, smooth, sqrt, vec3, wrapA } from '../core/util.js';
import { ROAD_HALF } from '../config/data.js';
import { STEP, slopes, tanX, tanZ, terrainCuts, trackAt, trackPoints, wrapIndex } from './track.js';

/* ---------- Atajo: La Cañada ---------- */
/*
 * Un segundo camino que sale de la vía en `s0` y vuelve en `s1`, cortando la loma por dentro.
 *
 * Todo lo demás del juego (posiciones, vueltas, radar, distancias) sigue contando en metros de
 * la vía principal. Por eso cada punto del atajo sabe a qué metro `s` de la vía equivale: el que
 * va por la tierra avanza en `s` más rápido de lo que corre, y ahí está la ganancia.
 *
 * `d` conserva su sentido: metros hacia el lado, desde el centro del camino en que vas.
 */
export const CUT_HALF = 4.7; // del centro a la pared de tierra
const onRoad = (s, d) => {
  const o = trackAt(s, d, {});
  return vec3(o.x, 0, o.z);
};
const curve = new THREE.CatmullRomCurve3(
  [
    onRoad(1560, -3.6),
    onRoad(1588, -5.4),
    onRoad(1614, -10),
    vec3(555, 0, -252),
    vec3(572, 0, -316),
    vec3(579, 0, -368),
    vec3(589, 0, -416),
    vec3(598, 0, -454),
    vec3(599, 0, -485),
    onRoad(2007, -14.7),
    onRoad(2025, -8.6),
    onRoad(2043, -3.8),
  ],
  false,
  'centripetal',
);
curve.arcLengthDivisions = 1200;
const N = 160,
  raw = curve.getSpacedPoints(N);
export const cutLength = curve.getLength(),
  CUT_STEP = cutLength / N;

/** Arreglos por punto: posición, dirección, pendiente, curva, `s` equivalente y lado `dm` respecto a la vía. */
export const cutPath = {
  n: N + 1,
  x: raw.map((p) => p.x),
  z: raw.map((p) => p.z),
  y: [],
  tx: [],
  tz: [],
  slope: [],
  curvature: [],
  speed: [],
  s: [],
  dm: [],
};
{
  const P = cutPath,
    at = (l, i) => l[clamp(i, 0, N)];
  for (let i = 0; i <= N; i++) {
    const dx = at(P.x, i + 1) - at(P.x, i - 1),
      dz = at(P.z, i + 1) - at(P.z, i - 1),
      l = hypot(dx, dz);
    P.tx[i] = dx / l;
    P.tz[i] = dz / l;
  }
  /* cerca de la vía manda la vía: su metro y su altura. En el medio se reparte parejo */
  const near = [];
  for (let i = 0; i <= N; i++) {
    let b = 1e12,
      k = 0;
    for (let j = floor(1500 / STEP); j < 2120 / STEP; j++) {
      const q = trackPoints[j],
        d = (q.x - P.x[i]) ** 2 + (q.z - P.z[i]) ** 2;
      if (d < b) {
        b = d;
        k = j;
      }
    }
    const q = trackPoints[k],
      al = (P.x[i] - q.x) * tanX[k] + (P.z[i] - q.z) * tanZ[k];
    P.dm[i] = (P.x[i] - q.x) * -tanZ[k] + (P.z[i] - q.z) * tanX[k];
    P.s[i] = k * STEP + al;
    P.y[i] = q.y + slopes[k] * al;
    near[i] = abs(P.dm[i]) < ROAD_HALF + 9;
  }
  const a = near.indexOf(false) - 1,
    b = near.lastIndexOf(false) + 1,
    ma = (P.y[a] - P.y[a - 3]) / 3,
    mb = (P.y[b + 3] - P.y[b]) / 3,
    w = b - a;
  for (let i = a + 1; i < b; i++) {
    const t = (i - a) / w,
      t2 = t * t,
      t3 = t2 * t;
    P.s[i] = lerp(P.s[a], P.s[b], t);
    P.y[i] =
      (2 * t3 - 3 * t2 + 1) * P.y[a] +
      (t3 - 2 * t2 + t) * w * ma +
      (3 * t2 - 2 * t3) * P.y[b] +
      (t3 - t2) * w * mb;
  }
  for (let i = 0; i <= N; i++) {
    P.slope[i] = (at(P.y, i + 1) - at(P.y, i - 1)) / ((min(N, i + 1) - max(0, i - 1)) * CUT_STEP);
    const j = clamp(i + 2, 0, N),
      k = clamp(i - 2, 0, N);
    P.curvature[i] = wrapA(atan2(P.tx[j], P.tz[j]) - atan2(P.tx[k], P.tz[k])) / ((j - k) * CUT_STEP);
    P.speed[i] = min(65, sqrt(32 / max(abs(P.curvature[i]), 0.001)));
  }
  for (let i = N - 1; i >= 0; i--)
    P.speed[i] = min(P.speed[i], sqrt(P.speed[i + 1] ** 2 + 2 * 20 * CUT_STEP));
}
export const shortcut = {
  s0: cutPath.s[0],
  s1: cutPath.s[N],
};
/** Punto del atajo (con decimales) que equivale al metro `s` de la vía. */
export function cutIndex(s) {
  let a = 0,
    b = N;
  if (s <= cutPath.s[0]) return 0;
  if (s >= cutPath.s[N]) return N;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    cutPath.s[m] <= s ? (a = m) : (b = m);
  }
  return a + (s - cutPath.s[a]) / (cutPath.s[b] - cutPath.s[a]);
}
const at = (l, i, j, f) => lerp(l[i], l[j], f);
/** Igual que `trackAt`, pero sobre el atajo. */
export function cutAt(s, d, o) {
  const P = cutPath,
    q = cutIndex(s),
    i = min(floor(q), N - 1),
    f = q - i,
    tx = at(P.tx, i, i + 1, f),
    tz = at(P.tz, i, i + 1, f);
  o.x = at(P.x, i, i + 1, f) - tz * d;
  o.z = at(P.z, i, i + 1, f) + tx * d;
  o.y = at(P.y, i, i + 1, f);
  o.h = atan2(tx, tz);
  o.sl = at(P.slope, i, i + 1, f);
  o.i = wrapIndex(floor(s / STEP));
  o.ci = i;
  return o;
}
/** Posición de cualquiera que se mida en `(s, d)`, vaya por donde vaya. */
export const roadAt = (cut, s, d, o) => (cut ? cutAt(s, d, o) : trackAt(s, d, o));
/** Proyecta un punto del mundo sobre el atajo, buscando alrededor de `hint`. */
export function projectCut(x, z, hint, o, span = 8) {
  const P = cutPath;
  let b = 1e12,
    k = 0;
  for (let i = max(0, hint - span); i <= min(N, hint + span); i++) {
    const d = (P.x[i] - x) ** 2 + (P.z[i] - z) ** 2;
    if (d < b) {
      b = d;
      k = i;
    }
  }
  const al = (x - P.x[k]) * P.tx[k] + (z - P.z[k]) * P.tz[k],
    j = clamp(k + (al < 0 ? -1 : 1), 0, N),
    f = j == k ? 0 : min(1, abs(al) / CUT_STEP);
  o.ci = k;
  o.d = (x - P.x[k]) * -P.tz[k] + (z - P.z[k]) * P.tx[k];
  o.s = lerp(P.s[k], P.s[j], f);
  o.y = lerp(P.y[k], P.y[j], f);
  o.r = sqrt(b);
  /* antes del primer punto o después del último ya no hay camino */
  o.end = (k == 0 && al < -1) || (k == N && al > 1);
  return o;
}
/** Dirección, altura y pendiente del camino en que va algo: `i` es de la vía y `ci`, del atajo. */
const frameOut = {};
export function roadFrame(cut, i, ci) {
  const P = cutPath,
    o = frameOut;
  if (cut) {
    o.x = P.x[ci];
    o.y = P.y[ci];
    o.z = P.z[ci];
    o.tx = P.tx[ci];
    o.tz = P.tz[ci];
    o.slope = P.slope[ci];
  } else {
    const q = trackPoints[i];
    o.x = q.x;
    o.y = q.y;
    o.z = q.z;
    o.tx = tanX[i];
    o.tz = tanZ[i];
    o.slope = slopes[i];
  }
  o.half = cut ? CUT_HALF : ROAD_HALF + 0.1;
  return o;
}
export const sameRoad = (a, b) => !a.cut == !b.cut;

/* ---------- Bocas: donde el muro de la vía se abre ---------- */
const box = {
  x0: min(...cutPath.x) - 60,
  x1: max(...cutPath.x) + 60,
  z0: min(...cutPath.z) - 60,
  z1: max(...cutPath.z) + 60,
};
const probe = {};
/* proyección sin pista previa: primero a saltos, después fino */
function projectAnywhere(x, z) {
  let b = 1e12,
    k = 0;
  for (let i = 0; i <= N; i += 10) {
    const d = (cutPath.x[i] - x) ** 2 + (cutPath.z[i] - z) ** 2;
    if (d < b) {
      b = d;
      k = i;
    }
  }
  return projectCut(x, z, k, probe, 10);
}
/** Distancia al centro del atajo, o infinito si está lejos. */
export function cutDistance(x, z) {
  if (x < box.x0 || x > box.x1 || z < box.z0 || z > box.z1) return Infinity;
  projectAnywhere(x, z);
  return probe.end ? probe.r : abs(probe.d);
}
/** Tramos de la vía `[desde, hasta]`, en índices, sin muro del lado izquierdo. */
export const mouths = [];
{
  let a = -1;
  for (let i = floor(shortcut.s0 / STEP) - 4; i < shortcut.s1 / STEP + 4; i++) {
    const o = trackAt(i * STEP, -ROAD_HALF - 0.4, {}),
      open = cutDistance(o.x, o.z) < CUT_HALF + 0.3;
    if (open && a < 0) a = i;
    if (!open && a >= 0) {
      mouths.push([a, i]);
      a = -1;
    }
  }
}
export const inMouth = (i, pad = 0) => mouths.some(([a, b]) => i >= a - pad && i <= b + pad);
/** La punta donde se separan los dos caminos: ahí el muro es una esquina. */
export const noses = mouths.map(([a, b], i) => {
  const k = i ? a - 1 : b + 1,
    o = trackAt(k * STEP, -ROAD_HALF - 1.1, {});
  return { x: o.x, y: o.y, z: o.z, h: o.h, r: 0.8, i: k };
});

/* ---------- Barreras de troncos ---------- */
/* `lane` es el lado libre a la altura de cada barrera: lo usan los rivales y el piloto automático */
export const cutGates = [
  { s: 1690, lane: 2 },
  { s: 1794, lane: -2 },
  { s: 1892, lane: 2 },
];

/* ---------- Lodo ---------- */
/* charcos que se forman cuando llueve: `d` hacia el lado y `r` de radio, en metros. Siempre queda
   por dónde esquivarlos. La física y el dibujo usan estos mismos números: lo que ves es lo que pisas */
export const mudPools = [
  { s: 1652, d: -1.9, r: 2.3 },
  { s: 1742, d: 1.5, r: 2.7 },
  { s: 1846, d: -1.8, r: 2.6 },
  { s: 1934, d: 2, r: 2.3 },
  { s: 1968, d: -1.7, r: 2.5 },
];
for (const p of mudPools) {
  const o = cutAt(p.s, p.d, {});
  p.x = o.x;
  p.z = o.z;
}
/** Qué tan hundido en un charco está ese punto: 0 fuera, 1 en el medio. */
export function mudDepth(x, z) {
  let k = 0;
  for (const p of mudPools) k = max(k, smooth(p.r * 1.15, p.r * 0.6, hypot(x - p.x, z - p.z)));
  return k;
}

/* ---------- La loma se abre ---------- */
/* el terreno baja hasta el camino y sube como cañón; donde está la vía, manda la vía */
terrainCuts.push((x, z, y) => {
  if (x < box.x0 || x > box.x1 || z < box.z0 || z > box.z1) return y;
  projectAnywhere(x, z);
  const r = probe.r;
  if (r > 40) return y;
  return lerp(min(y, probe.y - 0.7), y, smooth(CUT_HALF + 8, 40, r) ** 1.35);
});
/** Altura del piso si el punto cae en el camino de tierra; si no, `null`. */
export function cutFloor(x, z) {
  if (x < box.x0 || x > box.x1 || z < box.z0 || z > box.z1) return null;
  projectAnywhere(x, z);
  return !probe.end && abs(probe.d) < CUT_HALF + 0.4 ? probe.y : null;
}
/** ¿Estorba el camino? Lo usan las plantas y los postes para no nacer en el medio. */
export const blocksCut = (x, z, margin) => cutDistance(x, z) < CUT_HALF + margin;
