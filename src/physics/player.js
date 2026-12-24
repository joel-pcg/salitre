import { game } from '../core/game.js';
import {
  PI,
  abs,
  atan2,
  clamp,
  cos,
  exp,
  floor,
  hypot,
  max,
  min,
  randRange,
  sign,
  sin,
  wrapA,
} from '../core/util.js';
import { outputPass } from '../render/post.js';
import {
  STEP,
  atA,
  curvature,
  deltaS,
  tanX,
  tanZ,
  trackAt,
  trackPoints,
  wrapIndex,
  wrapS,
} from '../world/track.js';
import {
  canLeap,
  cutAt,
  cutEdge,
  cutIndex,
  cutLift,
  cutPath,
  cutTilt,
  flowDepth,
  inMouth,
  mudDepth,
  projectCut,
  roadFrame,
  shortcut,
  stepCutAir,
  surface,
  underBridge,
} from '../world/shortcut.js';
import { puff } from '../fx/particles.js';
import { RAMP_HEIGHT, RAMP_LEN, stepHeight } from '../world/ramps.js';
import { land, startShot } from './wrecks.js';
import { isWet, player } from '../game/state.js';
import { thump } from '../audio/audio.js';
import { popup } from '../game/session.js';
import { cleanNitro } from '../ai/rivals.js';
import { WALL, flyThrough, mouthWalls, playerRamps, playerWalls } from './collisions.js';

/* ---------- Física del jugador ---------- */
export const sparkColor = [4, 1.7, 0.5];
export const mudColor = [0.075, 0.052, 0.036];
export const waterColor = [0.5, 0.56, 0.6];
export function sparks(x, y, z, n) {
  for (let i = 0; i < n; i++)
    puff(
      x,
      y + 0.4,
      z,
      player.vx * 0.6 + randRange(-6, 6),
      randRange(1, 6),
      player.vz * 0.6 + randRange(-6, 6),
      randRange(0.2, 0.5),
      0.13,
      0,
      sparkColor,
      1,
      true,
    );
}
/* abolla la lata justo donde pega el golpe; un segundo golpe en el mismo sitio la hunde más */
export function addDent(c, x, y, z, d) {
  const D = c.paint.U.uD.value;
  let k = D.findIndex((q) => q.w > 0 && hypot(q.x - x, q.y - y, q.z - z) < 0.55);
  if (k >= 0) {
    D[k].w = min(0.27, D[k].w + d * 0.45);
    return;
  }
  k = D.findIndex((q) => q.w <= 0);
  if (k < 0) {
    k = 0;
    for (let i = 1; i < 6; i++) if (D[i].w < D[k].w) k = i;
  }
  D[k].set(x, y, z, min(0.27, d));
}
/* entrar a un charco: lodo por los aires y un golpe sordo */
function splashMud(k, color = mudColor) {
  thump(170, 0.3 + 0.5 * k, 0.35);
  game.shake = max(game.shake, 0.35 * k);
  for (let i = 0; i < 26; i++) {
    const w = i % 2 ? 1 : -1;
    puff(
      player.x - cos(player.h) * w + randRange(-0.4, 0.4),
      player.y + 0.2,
      player.z + sin(player.h) * w + randRange(-0.4, 0.4),
      player.vx * 0.55 - cos(player.h) * w * randRange(2, 7),
      randRange(2, 7) * (0.5 + 0.5 * k),
      player.vz * 0.55 + sin(player.h) * w * randRange(2, 7),
      randRange(0.5, 1),
      randRange(0.12, 0.34),
      0.25,
      color,
      color === mudColor ? 0.92 : 0.5,
      'mud',
    );
  }
}
export function cleanPaint(c) {
  c.paint.U.uDmg.value = 0;
  c.paint.U.uD.value.forEach((q) => q.set(0, 0, 0, 0));
}
export function damagePlayer(v) {
  const u = player.car.paint.U.uDmg;
  u.value = min(1, u.value + v);
  outputPass.uniforms.hit.value = 1;
}
/* En qué camino va el jugador. En las bocas los dos se pisan: manda aquel en que está más adentro */
const cutHere = {};
function followCut() {
  const near = player.s > shortcut.s0 && player.s < shortcut.s1;
  if (!player.cut && !(near && inMouth(player.i, 3))) return false;
  projectCut(player.x, player.z, player.cut ? player.ci : Math.round(cutIndex(player.s)), cutHere);
  player.ci = cutHere.ci;
  const i = player.cut ? floor(cutHere.s / STEP) : player.i;
  if (player.cut && !cutHere.end && !inMouth(i, 6)) return true;
  const d = (player.x - trackPoints[i].x) * -tanZ[i] + (player.z - trackPoints[i].z) * tanX[i],
    offRoad = abs(d) - WALL,
    offCut = cutHere.end ? 99 : abs(cutHere.d) - cutPath.half[cutHere.ci];
  if (player.cut ? offRoad < offCut - 0.4 || d > -WALL + 1.6 : offRoad < offCut + 0.8 || d > -WALL + 0.8) {
    if (player.cut) player.i = i;
    player.cut = false;
  } else player.cut = true;
  return player.cut;
}
/* tierra bajo las gomas: fuera del asfalto se agarra menos y se corre menos */
export const onDirt = () => !!player.cut && !player.air && surface == 'tierra';
/* concreto del canal: casi como la vía, salvo por el agua del centro cuando llueve */
const onConcrete = () => !!player.cut && !player.air && surface == 'canal';
/* con lluvia es lodo: patina, no acelera, no frena, y los charcos lo empeoran todo */
export const inMud = () => onDirt() && isWet();
/* el lodo tira del carro para un lado y para el otro. Depende del lugar y no del azar: se puede aprender */
const mudPull = (s) => sin(s * 0.17 + 1) + 0.7 * sin(s * 0.063);
/* ---------- Del canal a la autopista ---------- */
/*
 * El que llega al borde con impulso, del lado de la vía, sale volando y cae en ella. El vuelo se calcula al
 * despegar para que siempre termine en un carril: de lado arranca con lo que traía y llega más suave.
 */
const LEAP_G = 12.5,
  LANDING = -4.3; // carril donde se cae
function tryLeap() {
  const ci = player.ci;
  if (player.air || !canLeap(ci) || player.d < cutEdge(ci) - 1.5) return false;
  const f = roadFrame(true, 0, ci),
    out = player.vx * -f.tz + player.vz * f.tx,
    along = player.vx * f.tx + player.vz * f.tz;
  if (out < 8.5 || along < 22 || underBridge(player.s)) return false;
  const i = player.i,
    q = trackPoints[i],
    d0 = (player.x - q.x) * -tanZ[i] + (player.z - q.z) * tanX[i],
    s0 = wrapS(i * STEP + (player.x - q.x) * tanX[i] + (player.z - q.z) * tanZ[i]),
    T = clamp((LANDING - d0) / (0.8 * max(out, 17)), 1.1, 2.7),
    y1 = trackAt(s0 + along * T, LANDING, atA).y;
  player.prog += deltaS(s0 - player.s);
  Object.assign(player, { s: s0, d: d0, cut: false, air: true, drift: false, js: s0, cutY: null });
  player.leap = { t: 0, T, d0, along, y: player.y, vy: (y1 - player.y) / T + (LEAP_G * T) / 2 };
  startShot('salto');
  thump(140, 0.7, 0.5);
  sparks(player.x, player.y, player.z, 14);
  return true;
}
function stepLeap(dt) {
  const l = player.leap;
  l.t = min(l.T, l.t + dt);
  const u = l.t / l.T,
    D = LANDING - l.d0,
    d = l.d0 + D * (1.25 * u - 0.25 * u * u),
    side = (D * (1.25 - 0.5 * u)) / l.T,
    ds = (l.along * dt) / max(0.6, 1 + d * curvature[player.i]);
  player.s = wrapS(player.s + ds);
  player.prog += ds;
  player.d = d;
  const o = trackAt(player.s, d, atA),
    done = u >= 1,
    /* al tocar el piso las gomas ya van casi derechas */
    lat = done ? side * 0.35 : side,
    nx = -cos(o.h),
    nz = sin(o.h);
  player.i = o.i;
  player.x = o.x;
  player.z = o.z;
  player.y = l.y + l.vy * l.t - (LEAP_G * l.t * l.t) / 2;
  player.hy = player.y - o.y;
  player.vy = l.vy - LEAP_G * l.t;
  player.vx = sin(o.h) * l.along + nx * lat;
  player.vz = cos(o.h) * l.along + nz * lat;
  player.vf = l.along;
  player.h = o.h - atan2(side, l.along) * (1 - 0.75 * u);
  player.slip = player.wr = player.st = 0;
  player.sl = o.sl + clamp(player.vy / max(l.along, 20), -0.3, 0.4);
  player.tilt = (player.tilt || 0) * exp(-3 * dt);
  player.car.sh.visible = false;
  l.along *= 1 - flyThrough();
  if (!done) return;
  Object.assign(player, { leap: null, air: false, hy: 0, y: o.y, tilt: 0 });
  land();
  cleanNitro(14);
  game.score += 400;
  popup('¡Del canal a la autopista!', 2);
}
export function stepPlayer(I, dt) {
  if (player.leap) return stepLeap(dt);
  if (player.air) I = { s: 0, g: 0, b: 0, h: false, n: false };
  if (player.so > 0) {
    player.so = max(0, player.so - dt);
    const q = exp(-0.5 * dt);
    player.vx *= q;
    player.vz *= q;
    player.yv = player.so > 0 ? player.sod * 4 * PI * (1 - (player.so / 1.7) ** 1.7) : 0;
    const f = roadFrame(player.cut, player.i, player.ci);
    player.h += wrapA(atan2(f.tx, f.tz) - player.h) * min(1, dt * 3);
    I = { s: 0, g: 0, b: 0, h: false, n: false };
  }
  const c = player.spec,
    fx = sin(player.h),
    fz = cos(player.h),
    rx = -fz,
    rz = fx;
  let vf = player.vx * fx + player.vz * fz,
    vl = player.vx * rx + player.vz * rz;
  const sp = hypot(vf, vl);
  player.st += clamp(
    I.s - player.st,
    -dt * (abs(I.s) < abs(player.st) ? 9 : 5.5),
    dt * (abs(I.s) < abs(player.st) ? 9 : 5.5),
  );
  player.slip = sp > 4 ? atan2(vl, abs(vf)) : 0;
  if (I.h && sp > 15 && abs(I.s) > 0.15) player.drift = true;
  if (player.drift && ((!I.h && abs(player.slip) < 0.09) || sp < 9)) player.drift = false;
  player.boost = I.n && player.nitro > 0 && vf > 5 && I.g > 0;
  if (player.boost) player.nitro = max(0, player.nitro - 27 * (1 - 0.08 * (player.gear?.nit || 0)) * dt);
  else player.nitro = min(100, player.nitro + 1.6 * dt);
  const dirt = onDirt(),
    mud = inMud(),
    pool = mud ? mudDepth(player.x, player.z) : 0,
    concrete = onConcrete(),
    flow = concrete && isWet() ? flowDepth(player.d) : 0,
    vm =
      c.vmax *
      (player.boost ? 1.24 : 1) *
      (player.draft ? 1.05 : 1) *
      (mud ? 0.86 : dirt ? 0.93 : concrete ? 0.96 : 1),
    ac = (c.acc + (player.boost ? 17 : 0)) * (mud ? 0.8 - 0.3 * pool : 1);
  if (I.g) vf += ac * I.g * (1 - (max(vf, 0) / vm) ** 2) * dt * (player.drift ? 0.85 : 1);
  else vf -= vf * 0.22 * dt;
  if (vf > vm) vf -= (vf - vm) * 0.9 * dt;
  if (I.b) {
    if (vf > 1) {
      vf -= (mud ? 25 : 34) * I.b * dt;
      player.rv = 0;
    } else if (!I.g) {
      player.rv = (player.rv || 0) + dt;
      vf = vf < -0.4 || player.rv > 0.28 ? max(-11, vf - 12 * dt) : vf * exp(-9 * dt);
    }
  } else {
    player.rv = 0;
    if (!I.g && !player.air) vf *= exp(-(vf < -0.05 ? 4 : abs(vf) < 1.4 ? 6 : 0) * dt);
  }
  if (I.h && !player.drift) vf -= min(abs(vf), 18 * dt) * sign(vf);
  if (I.g || abs(vf) > 1.4) vf -= 9.8 * 0.5 * roadFrame(player.cut, player.i, player.ci).slope * dt;
  if (pool > 0) vf *= exp(-0.75 * pool * dt);
  if (flow > 0) vf *= exp(-0.085 * flow * dt);
  const hold = concrete ? (isWet() ? 7 - 4.4 * flow : 8.2) : mud ? 2.7 - 1.3 * pool : dirt ? 5 : 9,
    gk = player.drift ? (mud || flow > 0.5 ? 1.3 : 1.75) : hold * c.grip,
    nl = vl * exp(-gk * dt);
  vf += (abs(vl) - abs(nl)) * (player.drift ? 0.72 : 0.35) * sign(vf || 1);
  vl = nl;
  player.vx = fx * vf + rx * vl;
  player.vz = fz * vf + rz * vl;
  player.vf = vf;
  let yr = min(abs(vf) / 7, 1.9, (33 * c.grip) / max(abs(vf), 1)) * sign(vf);
  if (player.drift) yr = yr * 1.4 + 0.35 * sign(vf);
  player.h -= player.st * yr * dt;
  if (player.drift) player.h -= player.slip * (abs(player.slip) > 0.75 ? 4 : 0.9) * dt;
  player.wr = (player.wr || 0) * exp(-(player.air ? 0.5 : 4.6) * dt);
  if (mud && abs(vf) > 8) player.wr += mudPull(player.s) * (0.55 + 1.5 * pool) * min(1, abs(vf) / 45) * dt;
  if (pool > 0.3 && !(player.pool > 0.3) && abs(vf) > 8) splashMud(min(1, abs(vf) / 45));
  player.pool = pool;
  if (flow > 0 && abs(vf) > 8) player.wr += mudPull(player.s) * 0.5 * flow * min(1, abs(vf) / 45) * dt;
  if (flow > 0.5 && !(player.flow > 0.5) && abs(vf) > 12) splashMud(min(1, abs(vf) / 60), waterColor);
  player.flow = flow;
  player.h += player.wr * dt;
  if (concrete && cutPath.bank[player.ci]) {
    /* en el talud y la pared la gravedad te devuelve: dobla el rumbo cuesta abajo, como en una curva peraltada */
    const slope = cutTilt(player.ci, player.d),
      g = -slope * (abs(slope) > 0.5 ? 17 : 7) * dt,
      f = roadFrame(true, 0, player.ci);
    player.vx += -f.tz * g;
    player.vz += f.tx * g;
    if (vf > 4) player.h -= g / max(vf, 14);
  }
  player.x += player.vx * dt;
  player.z += player.vz * dt;
  const cut = followCut();
  let b = 1e9,
    k = player.i;
  for (let j = -8; j <= 8; j++) {
    const i = wrapIndex(player.i + j),
      d = (trackPoints[i].x - player.x) ** 2 + (trackPoints[i].z - player.z) ** 2;
    if (d < b) {
      b = d;
      k = i;
    }
  }
  player.i = cut ? floor(cutHere.s / STEP) : k;
  let al = (player.x - trackPoints[k].x) * tanX[k] + (player.z - trackPoints[k].z) * tanZ[k];
  const ns = cut ? cutHere.s : wrapS(k * STEP + al);
  player.prog += deltaS(ns - player.s);
  player.s = ns;
  const o = cut ? cutAt(ns, 0, atA) : trackAt(ns, 0, atA),
    nx = -cos(o.h),
    nz = sin(o.h);
  player.d = (player.x - o.x) * nx + (player.z - o.z) * nz;
  {
    const e = cut ? stepCutAir(player, player.ci, o.y, vf, dt) : stepHeight(player, ns, player.d, vf, dt);
    if (!cut) player.cutY = null;
    if (e == 1) {
      player.js = ns;
      player.jx = player.x;
      player.jz = player.z;
      if (vf > 27) startShot('salto');
    } else if (e == 2) land();
  }
  const tilt = cut && !player.air ? cutTilt(player.ci, player.d) : 0;
  player.tilt = (player.tilt || 0) + (tilt - (player.tilt || 0)) * min(1, dt * 10);
  player.y = o.y + (player.hy || 0) + (cut && !player.air ? cutLift(player.ci, player.d) : 0);
  player.car.sh.visible = !player.air;
  {
    const q = player.air
      ? o.sl + clamp(player.vy / max(vf, 20), -0.16, 0.16)
      : player.hy > 0
        ? o.sl + RAMP_HEIGHT / RAMP_LEN
        : o.sl;
    player.sl +=
      ((player.sl || 0) == player.sl ? q - player.sl : q) * min(1, dt * (player.air ? 4 : 14)) || 0;
  }
  if (cut && tryLeap()) return;
  if (cut || inMouth(player.i, 3)) mouthWalls();
  else playerWalls();
  if (!cut) playerRamps();
  if (player.drift && abs(player.slip) > 0.12) {
    player.pts += abs(player.slip) * sp * dt * 5;
    cleanNitro(abs(player.slip) * 36 * dt);
  } else if (player.pts > 0 && !player.drift) bankDrift(false);
}
export function bankDrift(lost) {
  if (player.pts > 60) {
    if (lost) popup('Drift perdido');
    else {
      game.driftTotal += player.pts;
      game.score += player.pts;
      popup('Drift +' + Math.round(player.pts));
    }
  }
  player.pts = 0;
  player.drift = false;
}
