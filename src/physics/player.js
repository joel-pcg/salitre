import { game } from '../core/game.js';
import {
  PI,
  abs,
  atan2,
  calm,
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
  cutAt,
  cutIndex,
  cutLift,
  cutPath,
  cutTilt,
  flowDepth,
  KICK,
  inMouth,
  kickerAt,
  kickers,
  mudDepth,
  projectCut,
  roadFrame,
  shortcut,
  stepCutAir,
  surface,
} from '../world/shortcut.js';
import { puff } from '../fx/particles.js';
import { RAMP_HEIGHT, RAMP_LEN, stepHeight } from '../world/ramps.js';
import { bentFloor, settle } from './stance.js';
import { land, startShot, wreck } from './wrecks.js';
import { isWet, player } from '../game/state.js';
import { thump } from '../audio/audio.js';
import { bigMessage, popup } from '../game/session.js';
import { smokeColor } from '../game/ambience.js';
import { cleanNitro, onTakedown } from '../ai/rivals.js';
import { WALL, flyThrough, mouthWalls, playerKickers, playerRamps, playerWalls } from './collisions.js';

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
/* ---------- Rampas: del canal a la autopista ---------- */
/*
 * El salto se calcula al despegar. La velocidad manda en la altura y en lo lejos; el volante, en el aire, elige
 * el carril. Se sube flotando y se cae rápido: por eso la gravedad de bajada es mayor que la de subida.
 */
const G_UP = 12.5,
  G_DOWN = 21,
  LEAP_SPEED = 30, // por debajo, la rampa no alcanza
  LANES = [-6.6, -2.3, 2.3, 6.6];
function startLeap(speed) {
  const sp = speed * 1.1, // la rampa empuja: bien tomada, sale más rápido de lo que entró
    i = player.i,
    q = trackPoints[i],
    d0 = (player.x - q.x) * -tanZ[i] + (player.z - q.z) * tanX[i],
    s0 = wrapS(i * STEP + (player.x - q.x) * tanX[i] + (player.z - q.z) * tanZ[i]),
    y0 = player.y,
    /* siempre pasa bien por encima de la vía, y más rápido es más alto */
    over = trackAt(s0 + sp * 1.2, LANES[1], atA).y,
    peak = over + 4.4 + 0.075 * sp,
    vy = Math.sqrt(2 * G_UP * max(2, peak - y0)),
    up = vy / G_UP;
  let T = 2;
  for (let n = 0; n < 3; n++) {
    const y1 = trackAt(s0 + sp * T, LANES[1], atA).y;
    T = up + Math.sqrt((2 * max(0.8, peak - y1)) / G_DOWN);
  }
  player.prog += deltaS(s0 - player.s);
  Object.assign(player, { s: s0, d: d0, cut: false, air: true, drift: false, js: s0, cutY: null, kick: 0 });
  player.leap = { t: 0, T, up, peak, y0, vy, d0, lane: LANES[1], along: sp, steer: 0, speed };
  startShot('salto');
  thump(120, 0.8, 0.6);
  sparks(player.x, player.y, player.z, 16);
}
function stepLeap(dt, I) {
  const l = player.leap;
  l.t = min(l.T, l.t + dt);
  l.steer += (I.s - l.steer) * min(1, dt * 7);
  l.lane = clamp(l.lane + l.steer * 9.5 * dt, -7, 6.9);
  const u = l.t / l.T,
    d = l.d0 + (l.lane - l.d0) * (1.25 * u - 0.25 * u * u),
    side = (d - player.d) / dt,
    ds = (l.along * dt) / max(0.6, 1 + d * curvature[player.i]),
    fall = l.t - l.up;
  player.s = wrapS(player.s + ds);
  player.prog += ds;
  player.d = d;
  const o = trackAt(player.s, d, atA),
    done = u >= 1,
    nx = -cos(o.h),
    nz = sin(o.h);
  player.i = o.i;
  player.x = o.x;
  player.z = o.z;
  player.y =
    fall < 0
      ? l.y0 + l.vy * l.t - (G_UP * l.t * l.t) / 2
      : l.y0 + (l.vy * l.up) / 2 - (G_DOWN * fall * fall) / 2;
  player.hy = player.y - o.y;
  player.vy = fall < 0 ? l.vy - G_UP * l.t : -G_DOWN * fall;
  player.vx = sin(o.h) * l.along + nx * side;
  player.vz = cos(o.h) * l.along + nz * side;
  player.vf = l.along;
  player.h = o.h - atan2(side, l.along) * (1 - 0.6 * u);
  player.slip = player.wr = 0;
  player.st = l.steer * 0.5;
  /* la trompa sube al despegar y cae primero */
  player.sl += (o.sl + clamp(player.vy / 42, -0.42, 0.34) - player.sl) * min(1, dt * 7);
  player.tilt = (player.tilt || 0) + (-l.steer * 0.22 - (player.tilt || 0)) * min(1, dt * 6);
  player.car.sh.visible = false;
  l.along *= 1 - flyThrough();
  if (done) touchDown(l, o, side);
}
/* La caída. Derecho y en el centro de un carril sale limpia; torcido, el carro queda suelto y pierde velocidad */
function touchDown(l, o, side) {
  const hit = abs(player.vy),
    crooked = abs(l.steer) > 0.35,
    centered = LANES.some((q) => abs(q - player.d) < 1.2),
    perfect = !crooked && centered && l.speed > 46,
    keep = perfect ? 0.985 : crooked ? 0.84 : 0.93,
    lat = side * (crooked ? 0.7 : 0.3);
  Object.assign(player, { leap: null, y: o.y, js: player.s, tilt: 0 });
  player.vx = (sin(o.h) * l.along - cos(o.h) * lat) * keep;
  player.vz = (cos(o.h) * l.along + sin(o.h) * lat) * keep;
  player.vf = l.along * keep;
  player.wr = crooked ? -sign(l.steer) * 1.7 : 0;
  player.loose = crooked ? 0.8 : 0.3;
  /* el que estaba abajo se lleva el carro encima */
  for (const a of [...game.agents]) {
    if (a.w || a.cut || abs(deltaS(a.s - player.s)) > 4.4 || abs(a.d - player.d) > 2) continue;
    wreck(a, player.vx * 0.8, player.vz * 0.8, 30, true);
    if (a.t0 == 'rival') onTakedown(a);
    bigMessage('¡Le caíste encima!', 1.6);
  }
  impact(hit / 19);
  /* rebota una vez */
  Object.assign(player, { air: true, hy: 0.02, vy: perfect ? 1.7 : 2.5 });
  const m = Math.round(l.along * l.T);
  game.score += m * 5;
  if (perfect) {
    cleanNitro(24);
    popup('¡Caída perfecta! ' + m + ' metros', 2.2);
  } else popup(crooked ? 'Caíste torcido: ' + m + ' metros' : 'Salto de ' + m + ' metros', 2.2);
}
/** Golpe contra el piso, de 0 a 1 o más: suspensión, cámara, un respingo del tiempo, chispas y polvo. */
export function impact(k) {
  k = min(1.25, k);
  player.squashV = -4.2 * k;
  if (k < 0.5) return;
  game.shake = max(game.shake, 0.5 + 1.1 * k);
  game.hitstop = calm ? 0 : 0.075 * k;
  player.scrape = 0.5 * k;
  thump(62, 1, 0.7);
  thump(190, 0.9 * k, 0.45);
  thump(2100, 0.35 * k, 0.22);
  sparks(player.x, player.y, player.z, 26);
  /* polvo que sale de debajo de cada goma, desparejo */
  const fx = sin(player.h),
    fz = cos(player.h);
  for (let i = 0; i < 30; i++) {
    const w = i % 2 ? 1 : -1,
      ax = i % 4 < 2 ? 1.3 : -1.3,
      out = randRange(1.5, 8) * k * w;
    puff(
      player.x + fx * ax - fz * w * 0.9 + randRange(-0.3, 0.3),
      player.y + 0.15,
      player.z + fz * ax + fx * w * 0.9 + randRange(-0.3, 0.3),
      player.vx * randRange(0.2, 0.6) - fz * out,
      randRange(0.3, 2),
      player.vz * randRange(0.2, 0.6) + fx * out,
      randRange(0.5, 1.3),
      randRange(0.4, 0.9),
      randRange(2, 4),
      smokeColor,
      randRange(0.12, 0.26),
    );
  }
}
/* la carrocería cuelga de resortes: un golpe la hunde y rebota hasta quedarse quieta */
function stepSprings(dt) {
  player.squash = player.squash || 0;
  player.squashV = ((player.squashV || 0) - player.squash * 260 * dt) * exp(-9 * dt);
  player.squash = clamp(player.squash + player.squashV * dt, -0.24, 0.16);
  player.loose = max(0, (player.loose || 0) - dt);
  if (player.scrape > 0) {
    player.scrape -= dt;
    sparks(player.x, player.y, player.z, 2);
  }
}
/* Rampa bajo las gomas. Devuelve verdadero si el carro acaba de despegar hacia la autopista */
function rideKicker(vf, dt) {
  const k = player.air ? null : kickerAt(player.x, player.z),
    was = player.kick || 0;
  if (k && k.y - was < 0.55) {
    player.kick = max(0.001, k.y);
    player.kickEnd = k.a > KICK.len - 2.2;
    /* la tabla encarrila: el que entra más o menos derecho sale apuntando a la vía */
    if (vf > 12) {
      player.h += wrapA(k.k.h - player.h) * min(1, dt * 10);
      const pull = clamp(-k.b * 3.2, -7, 7) * dt;
      player.x -= k.k.cos * pull;
      player.z += k.k.sin * pull;
    }
    return false;
  }
  player.kick = 0;
  if (was < 0.3) return false;
  const sp = hypot(player.vx, player.vz);
  if (player.kickEnd && vf > LEAP_SPEED) {
    startLeap(sp);
    return true;
  }
  /* sin velocidad: cae ahí mismo, dentro del canal */
  Object.assign(player, {
    air: true,
    hy: was,
    vy: player.kickEnd ? vf * 0.2 : 0,
    js: player.s,
    jx: player.x,
    jz: player.z,
  });
  return false;
}
export function stepPlayer(I, dt) {
  stepSprings(dt);
  if (player.leap) return stepLeap(dt, I);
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
    /* recién caído, las gomas todavía no muerden */
    gk = player.drift ? (mud || flow > 0.5 ? 1.3 : 1.75) : hold * c.grip * (player.loose > 0 ? 0.3 : 1),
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
  const bent = bentFloor && cut;
  if (!bent || player.air) {
    player.tilt = (player.tilt || 0) * exp(-10 * dt);
    player.facing = null;
  }
  /* `player.y` sigue donde se apoyó el carro en el paso anterior: de ahí arranca el vuelo */
  if (cut && kickers.length && rideKicker(vf, dt)) return;
  const kick = player.kick || 0;
  player.y = o.y + (player.hy || 0) + (cut && !player.air ? cutLift(player.ci, player.d) + kick : 0);
  player.car.sh.visible = !player.air;
  if (!bent || player.air) {
    const q = player.air
      ? o.sl + clamp(player.vy / max(vf, 20), -0.16, 0.16)
      : player.hy > 0
        ? o.sl + RAMP_HEIGHT / RAMP_LEN
        : o.sl;
    player.sl +=
      ((player.sl || 0) == player.sl ? q - player.sl : q) * min(1, dt * (player.air ? 4 : 14)) || 0;
  }
  if (cut) playerKickers(kick);
  if (cut || inMouth(player.i, 3)) mouthWalls();
  else playerWalls();
  if (!cut) playerRamps();
  /* al final, cuando ya nadie lo va a mover: así se apoya donde de verdad quedó */
  if (bent && player.cut && !player.air)
    player.y = settle(player, player.x, player.z, player.h, player.ci, kick > 0, dt);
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
