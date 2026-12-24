import * as THREE from 'three';
import {
  abs,
  atan2,
  clamp,
  cos,
  floor,
  hypot,
  lerp,
  max,
  min,
  sin,
  smooth,
  sqrt,
  vec3,
  wrapA,
} from '../core/util.js';
import { ROAD_HALF } from '../config/data.js';
import { track } from '../config/tracks.js';
import { STEP, TRACK_N, slopes, tanX, tanZ, terrainCuts, trackAt, trackPoints, wrapIndex } from './track.js';

/* ---------- Atajo ---------- */
/*
 * Un segundo camino que sale de la vía en `s0` y vuelve en `s1`, cortando por dentro. Su forma viene
 * en la ficha de la pista (`config/tracks.js`). Sin atajo, estas listas quedan vacías y nadie entra.
 *
 * Todo lo demás del juego (posiciones, vueltas, radar, distancias) sigue contando en metros de
 * la vía principal. Por eso cada punto del atajo sabe a qué metro `s` de la vía equivale: el que
 * va por la tierra avanza en `s` más rápido de lo que corre, y ahí está la ganancia.
 *
 * `d` conserva su sentido: metros hacia el lado, desde el centro del camino en que vas.
 */
const onRoad = (s, d) => {
  const o = trackAt(s, d, {});
  return vec3(o.x, 0, o.z);
};
const def = track.shortcut;
export const hasCut = !!def;
/** 'tierra' (se vuelve lodo cuando llueve) o 'canal' (concreto con taludes, y agua por el centro). */
export const surface = def?.surface;
export const cutName = def?.name;
/* interpola una lista `[[metros, valor], ...]` con entradas y salidas suaves */
const keyed = (l, m) => {
  if (typeof l == 'number') return l;
  let i = 0;
  while (i < l.length - 1 && l[i + 1][0] <= m) i++;
  const a = l[i],
    b = l[i + 1];
  return b && m > a[0] ? lerp(a[1], b[1], smooth(a[0], b[0], m)) : a[1];
};
const curve =
  def &&
  new THREE.CatmullRomCurve3(
    def.points.map((p) => (p.road ? onRoad(...p.road) : vec3(p[0], 0, p[1]))),
    false,
    'centripetal',
  );
if (def) curve.arcLengthDivisions = 1200;
const N = def ? def.steps || 160 : 0,
  raw = def ? curve.getSpacedPoints(N) : [];
export const cutLength = def ? curve.getLength() : 0,
  CUT_STEP = def ? cutLength / N : 1;

/** Arreglos por punto: posición, dirección, pendiente, curva, `s` equivalente y lado `dm` respecto a la vía. */
export const cutPath = {
  n: raw.length,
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
  half: [], // del centro a la pared
  sunk: [], // metros por debajo del nivel de la calle
  bank: [], // cuánto talud hay: 0 en las bocas, 1 adentro
};
if (def) {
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
    for (let j = 0; j < TRACK_N; j++) {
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
    /* el canal va paralelo a la vía: ahí cada punto ya tiene su metro de verdad, y se puede saltar de uno a otra */
    if (def.surface != 'canal') P.s[i] = lerp(P.s[a], P.s[b], t);
    P.y[i] =
      (2 * t3 - 3 * t2 + 1) * P.y[a] +
      (t3 - 2 * t2 + t) * w * ma +
      (3 * t2 - 2 * t3) * P.y[b] +
      (t3 - t2) * w * mb;
  }
  for (let i = 0; i <= N; i++) {
    P.half[i] = keyed(def.half, i * CUT_STEP);
    P.bank[i] = def.banks ? keyed(def.banks, i * CUT_STEP) : 0;
    P.sunk[i] = def.depth ? keyed(def.depth, i * CUT_STEP) : 0;
    P.y[i] -= P.sunk[i];
  }
  for (let i = 0; i <= N; i++) {
    P.slope[i] = (at(P.y, i + 1) - at(P.y, i - 1)) / ((min(N, i + 1) - max(0, i - 1)) * CUT_STEP);
    const j = clamp(i + 2, 0, N),
      k = clamp(i - 2, 0, N);
    P.curvature[i] = wrapA(atan2(P.tx[j], P.tz[j]) - atan2(P.tx[k], P.tz[k])) / ((j - k) * CUT_STEP);
    P.speed[i] = min(def.top, sqrt(def.grip / max(abs(P.curvature[i]), 0.001)));
  }
  for (let i = N - 1; i >= 0; i--)
    P.speed[i] = min(P.speed[i], sqrt(P.speed[i + 1] ** 2 + 2 * 20 * CUT_STEP));
}
export const shortcut = {
  s0: def ? cutPath.s[0] : Infinity,
  s1: def ? cutPath.s[N] : -Infinity,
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
/* ---------- Taludes y paredes del canal ---------- */
/* de adentro hacia afuera: piso, talud suave, pared empinada y borde. Todo se puede subir */
const BANK_WIDTH = 3.2,
  BANK_RISE = 0.42;
/** Alto del borde sobre el piso: el nivel de la calle, o un murito en las bocas. */
export const rimHeight = (i) => max(cutPath.sunk[i] + 0.45, 0.95);
/** Metros que se abre la pared entre su pie y el borde. */
export const wallRun = (i) => 0.35 + (rimHeight(i) - BANK_WIDTH * BANK_RISE * cutPath.bank[i]) * 1.25;
/* cuánta pared se puede subir: 0 en las bocas y 1 adentro, abriéndose de a poco para no empujar al carro de golpe */
const OPENING = 22;
const wallOpen = cutPath.bank.map((_, i) => {
  let m = 0;
  while (m * CUT_STEP < OPENING && cutPath.bank[i - m] > 0.98 && cutPath.bank[i + m] > 0.98) m++;
  return smooth(0, OPENING, m * CUT_STEP);
});
/** Hasta dónde llega el jugador: el borde de la pared donde se puede subir, o su pie donde no. */
export const cutEdge = (i) => cutPath.half[i] + (wallRun(i) - 0.25) * wallOpen[i];
/** Lo que sube el concreto a `d` metros del centro. */
export function cutLift(i, d) {
  const k = cutPath.bank[i];
  if (!k) return 0;
  const out = abs(d) - cutPath.half[i];
  if (out <= 0) return max(0, out + BANK_WIDTH) * BANK_RISE * k;
  const foot = BANK_WIDTH * BANK_RISE * k;
  return foot + (rimHeight(i) - foot) * min(1, out / wallRun(i));
}
/** Inclinación bajo el carro, con signo: positiva si sube hacia la derecha. */
export function cutTilt(i, d) {
  const k = cutPath.bank[i],
    out = abs(d) - cutPath.half[i];
  if (!k || out < -BANK_WIDTH) return 0;
  const slope = out <= 0 ? BANK_RISE * k : (rimHeight(i) - BANK_WIDTH * BANK_RISE * k) / wallRun(i);
  return d > 0 ? slope : -slope;
}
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
  o.y = at(P.y, i, i + 1, f) + cutLift(i, d);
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
  o.half = cut ? P.half[ci] : ROAD_HALF + 0.1;
  o.edge = cut ? cutEdge(ci) : o.half;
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
/** ¿Cae dentro del camino, con `margin` metros de más? */
export const onCutRoad = (x, z, margin) => {
  const d = cutDistance(x, z);
  return d < Infinity && d < cutPath.half[probe.ci] + margin;
};
/** ¿Estorba el camino? Lo usan las plantas y los postes para no nacer en el medio. */
export const blocksCut = (x, z, margin) => onCutRoad(x, z, margin + (def?.verge || 0));
/** Tramos de la vía `[desde, hasta]`, en índices, sin muro del lado izquierdo. */
export const mouths = [];
if (def) {
  let a = -1;
  for (let i = floor(shortcut.s0 / STEP) - 4; i < shortcut.s1 / STEP + 4; i++) {
    const o = trackAt(i * STEP, -ROAD_HALF - 0.4, {}),
      open = onCutRoad(o.x, o.z, 0.3);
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
export const cutGates = def?.gates || [
  ...(def?.bridges || []),
  /* rivales y piloto pasan por el lado de las rampas, salvo que quieran saltar */
  ...(def?.kickers || []).map((k) => ({ s: k.s + 24, lane: -4.4 })),
];
cutGates.sort((a, b) => a.s - b.s);
/** Puentes que cruzan el canal: `piers` son sus pilares, en metros desde el centro. */
export const bridges = def?.bridges || [];

/* ---------- Lodo ---------- */
/* charcos que se forman cuando llueve: `d` hacia el lado y `r` de radio, en metros. Siempre queda
   por dónde esquivarlos. La física y el dibujo usan estos mismos números: lo que ves es lo que pisas */
export const mudPools = (def?.pools || []).map((p) => ({ ...p }));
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

/** Con lluvia, el agua corre por el centro del canal: 1 en medio, 0 en las orillas. */
export const flowDepth = (d) => (def?.flow ? smooth(def.flow * 1.25, def.flow * 0.8, abs(d)) : 0);

/* ---------- La loma se abre ---------- */
/* el terreno baja hasta el camino y sube como cañón; donde está la vía, manda la vía */
if (def)
  terrainCuts.push((x, z, y) => {
    if (x < box.x0 || x > box.x1 || z < box.z0 || z > box.z1) return y;
    projectAnywhere(x, z);
    const r = probe.r;
    const h = cutPath.half[probe.ci],
      [a, b, drop] = def.carve;
    if (r > h + b) return y;
    return lerp(min(y, probe.y - drop), y, smooth(h + a, h + b, r) ** 1.35);
  });
/** Altura del piso si el punto cae en el camino de tierra; si no, `null`. */
export function cutFloor(x, z) {
  if (x < box.x0 || x > box.x1 || z < box.z0 || z > box.z1) return null;
  projectAnywhere(x, z);
  return !probe.end && abs(probe.d) < cutEdge(probe.ci) + 0.4 ? probe.y + cutLift(probe.ci, probe.d) : null;
}

/* ---------- El salto de entrada ---------- */
const LIP = def?.jump ? Math.round(def.jump / CUT_STEP) : 0;
/**
 * Altura de un carro dentro del atajo cuando el piso se le va de abajo. Guarda en `o` su altura
 * sobre el camino (`hy`). Devuelve 1 al despegar y 2 al caer, como `stepHeight` en las rampas.
 */
export function stepCutAir(o, ci, y, v, dt) {
  const drop = (o.cutY ?? y) - y;
  let r = 0;
  if (o.air) {
    o.vy -= 12.5 * dt;
    o.hy += o.vy * dt + drop;
    if (o.hy <= 0) {
      o.hy = 0;
      o.air = false;
      r = 2;
    }
  } else if (LIP && o.cutAt < LIP && ci >= LIP && v > 17) {
    o.air = true;
    o.vy = 1.2 + v * 0.03;
    o.hy = max(0.01, drop);
    r = 1;
  }
  o.cutY = y;
  o.cutAt = ci;
  return r;
}

/* ---------- Rampas del canal ---------- */
/** Medidas comunes: largo, medio ancho y alto en la punta. */
export const KICK = { len: 21, half: 3, high: 3.3 };
/** Cada rampa con su esquina de arranque y su dirección en el mundo. */
export const kickers = (def?.kickers || []).map((k) => {
  const o = cutAt(k.s, k.d, {}),
    h = o.h - k.turn;
  return { ...k, x: o.x, y: o.y, z: o.z, h, sin: sin(h), cos: cos(h) };
});
/** Posición sobre una rampa: `a` metros desde el arranque, `b` hacia el lado y `y`, la altura de la tabla. */
const onKick = {};
export function kickerAt(x, z, pad = 0) {
  for (const k of kickers) {
    const dx = x - k.x,
      dz = z - k.z,
      a = dx * k.sin + dz * k.cos,
      b = dx * -k.cos + dz * k.sin;
    if (a < -pad || a > KICK.len + pad || abs(b) > KICK.half + pad) continue;
    onKick.k = k;
    onKick.a = a;
    onKick.b = b;
    /* curva: arranca plana y termina empinada, para que despegue y no se estrelle */
    onKick.y = KICK.high * clamp(a / KICK.len, 0, 1) ** 1.7;
    return onKick;
  }
  return null;
}
/* por dónde se vuela entre el canal y la autopista: ahí no se planta nada alto */
export function inFlight(x, z) {
  if (!kickers.length || x < box.x0 - 80 || x > box.x1 + 80 || z < box.z0 - 80 || z > box.z1 + 80)
    return false;
  let b = 1e12,
    i = 0;
  for (let j = 0; j < TRACK_N; j += 4) {
    const q = (trackPoints[j].x - x) ** 2 + (trackPoints[j].z - z) ** 2;
    if (q < b) {
      b = q;
      i = j;
    }
  }
  const s = i * STEP,
    d = (x - trackPoints[i].x) * -tanZ[i] + (z - trackPoints[i].z) * tanX[i];
  return d < 4 && d > -60 && kickers.some((k) => s > k.s - 6 && s < k.s + 250);
}
