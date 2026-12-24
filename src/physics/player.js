import { game } from '../core/game.js';
import {
  PI,
  abs,
  atan2,
  clamp,
  cos,
  exp,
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
  deltaS,
  slopes,
  tanX,
  tanZ,
  trackAt,
  trackPoints,
  wrapIndex,
  wrapS,
} from '../world/track.js';
import { puff } from '../fx/particles.js';
import { RAMP_HEIGHT, RAMP_LEN, stepHeight } from '../world/ramps.js';
import { land, startShot } from './wrecks.js';
import { player } from '../game/state.js';
import { popup } from '../game/session.js';
import { cleanNitro } from '../ai/rivals.js';
import { playerRamps, playerWalls } from './collisions.js';

/* ---------- Física del jugador ---------- */
export const sparkColor = [4, 1.7, 0.5];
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
export function cleanPaint(c) {
  c.paint.U.uDmg.value = 0;
  c.paint.U.uD.value.forEach((q) => q.set(0, 0, 0, 0));
}
export function damagePlayer(v) {
  const u = player.car.paint.U.uDmg;
  u.value = min(1, u.value + v);
  outputPass.uniforms.hit.value = 1;
}
export function stepPlayer(I, dt) {
  if (player.air) I = { s: 0, g: 0, b: 0, h: false, n: false };
  if (player.so > 0) {
    player.so = max(0, player.so - dt);
    const q = exp(-0.5 * dt);
    player.vx *= q;
    player.vz *= q;
    player.yv = player.so > 0 ? player.sod * 4 * PI * (1 - (player.so / 1.7) ** 1.7) : 0;
    player.h += wrapA(atan2(tanX[player.i], tanZ[player.i]) - player.h) * min(1, dt * 3);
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
  const vm = c.vmax * (player.boost ? 1.24 : 1) * (player.draft ? 1.05 : 1),
    ac = c.acc + (player.boost ? 17 : 0);
  if (I.g) vf += ac * I.g * (1 - (max(vf, 0) / vm) ** 2) * dt * (player.drift ? 0.85 : 1);
  else vf -= vf * 0.22 * dt;
  if (vf > vm) vf -= (vf - vm) * 0.9 * dt;
  if (I.b) {
    if (vf > 1) {
      vf -= 34 * I.b * dt;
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
  if (I.g || abs(vf) > 1.4) vf -= 9.8 * 0.5 * slopes[player.i] * dt;
  const gk = player.drift ? 1.75 : 9 * c.grip,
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
  player.h += player.wr * dt;
  player.x += player.vx * dt;
  player.z += player.vz * dt;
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
  player.i = k;
  let al = (player.x - trackPoints[k].x) * tanX[k] + (player.z - trackPoints[k].z) * tanZ[k];
  const ns = wrapS(k * STEP + al);
  player.prog += deltaS(ns - player.s);
  player.s = ns;
  const o = trackAt(ns, 0, atA),
    nx = -cos(o.h),
    nz = sin(o.h);
  player.d = (player.x - o.x) * nx + (player.z - o.z) * nz;
  {
    const e = stepHeight(player, ns, player.d, vf, dt);
    if (e == 1) {
      player.js = ns;
      if (vf > 27) startShot('salto');
    } else if (e == 2) land();
  }
  player.y = o.y + (player.hy || 0);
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
  playerWalls();
  playerRamps();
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
