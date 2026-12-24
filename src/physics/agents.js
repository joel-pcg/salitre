import { game } from '../core/game.js';
import { abs, clamp, exp, floor, lerp, max, min, randRange, sin, wrapA } from '../core/util.js';
import {
  STEP,
  TRACK_N,
  cornerSpeed,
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
  CUT_STEP,
  cutAt,
  cutGates,
  cutIndex,
  cutPath,
  projectCut,
  sameRoad,
  shortcut,
  stepCutAir,
  surface,
} from '../world/shortcut.js';
import { stepHeight } from '../world/ramps.js';
import { stepWreck } from './wrecks.js';
import { isWet, player } from '../game/state.js';
import { likesCut, rivalBrain, rivalHit } from '../ai/rivals.js';
import { agentRamps, agentSolids, agentWalls } from './collisions.js';

/* en el lodo todos levantan el pie: fracción del ritmo en seco */
export const MUD_PACE = surface == 'canal' ? 0.94 : 0.88;
/* ---------- Rivales por el atajo ---------- */
/* lado libre según la próxima barrera de troncos */
export function cutLane(s) {
  const g = cutGates.find((q) => q.s > s - 5);
  return g ? g.lane : 0;
}
const SWITCH = -7.6, // tan a la izquierda, ya está en los dos caminos a la vez
  spot = {},
  onCut = {};
function followRoute(a) {
  const { s0, s1 } = shortcut;
  if (a.s < s0 - 260 || a.s > s1) {
    a.takesCut = undefined;
    a.cut = false;
    return;
  }
  if (a.s < s0) {
    a.takesCut ??= likesCut(a);
    if (a.takesCut && a.s > s0 - 130) a.td = -3.6;
    return;
  }
  if (!a.takesCut) return;
  const i = Math.round(cutIndex(a.s)),
    dm = cutPath.dm[i],
    leaving = i > cutPath.n / 2;
  if (!a.cut) {
    a.td = dm;
    if (leaving || dm > SWITCH) return;
    /* si no llegó a tiempo al borde, sigue por la vía */
    if (abs(a.d - dm) > 3.4) {
      a.takesCut = false;
      return;
    }
    const o = trackAt(a.s, a.d, spot);
    projectCut(o.x, o.z, i, onCut);
    a.cut = true;
    a.prog += onCut.s - a.s;
    a.s = onCut.s;
    a.d = onCut.d;
    a.yaw += wrapA(o.h - cutAt(a.s, a.d, onCut).h);
  } else if (leaving && dm > SWITCH) {
    const o = cutAt(a.s, a.d, spot),
      k = o.i,
      q = trackPoints[k],
      s = k * STEP + (o.x - q.x) * tanX[k] + (o.z - q.z) * tanZ[k];
    a.cut = a.takesCut = false;
    a.prog += s - a.s;
    a.s = s;
    a.d = (o.x - q.x) * -tanZ[k] + (o.z - q.z) * tanX[k];
    a.td = a.d;
    a.yaw += wrapA(o.h - trackAt(a.s, a.d, onCut).h);
  }
}
/* ---------- Otros carros ---------- */
export function stepAgent(a, dt) {
  if (a.w) {
    stepWreck(a, dt);
    return;
  }
  if (a.cut) stepCutAir(a, floor(cutIndex(a.s)), cutAt(a.s, 0, spot).y, a.v, dt);
  else {
    a.cutY = null;
    const e = stepHeight(a, a.s, a.d, a.v, dt);
    if (e == 2) game.shake = max(game.shake, abs(deltaS(a.s - player.s)) < 20 ? 0.2 : 0);
  }
  const i = floor(a.s / STEP) % TRACK_N,
    pv = player.vf;
  let tv = 0,
    ac = 14;
  if (a.type == 'rival') {
    const gap = a.prog - player.prog;
    tv = min(cornerSpeed[i] * 1.02, 71) * a.skill * clamp(1 - gap / 2600, 0.9, 1.09);
    ac = a.acc;
    if (game.state != 'run') tv = 0;
    else if (a.fin) tv = min(tv, 30);
    const k = curvature[wrapIndex(i + 12)];
    a.td = clamp(a.lane ?? (a.lane = randRange(-2, 2)), -6, 6) - clamp(k * 420, -4.5, 4.5);
    if (game.state == 'run' && !a.fin && a.hit <= 0) {
      tv *= rivalBrain(a, dt, i);
      if (a.boost) ac += 9;
    } else a.boost = false;
    followRoute(a);
    if (a.cut) {
      const j = min(cutPath.n - 1, floor(cutIndex(a.s)) + 4);
      if (game.state == 'run') tv = min(tv, cutPath.speed[j] * a.skill * (isWet() ? MUD_PACE : 1.02));
      /* y colean */
      if (isWet() && a.hit <= 0) a.sp = (a.sp || 0) + sin(game.time * 3.7 + a.skill * 90) * 3.2 * dt;
      if (!(a.at > 0)) a.td = cutLane(a.s);
      ac *= 0.85;
    }
  } else if (a.type == 'car') tv = min(a.v0 ?? (a.v0 = a.v), cornerSpeed[i] * 0.8);
  else if (a.type == 'cop') {
    const g = deltaS(player.s - a.s);
    tv = clamp(pv + clamp(g * 0.6, -10, 20), 0, min(71 + game.heat * 1.6, cornerSpeed[i] * 1.3));
    ac = 20;
    if (game.mode == 'race') {
      const at0 = sin(game.raceTime * 0.8 + a.L * 0 + game.agents.indexOf(a) * 3) > 0.25;
      if (!at0 && abs(g) < 30) tv = min(tv, pv - 7);
      a.off = at0 ? 0 : player.d > 0 ? -7 : 7;
      tv *= 0.97;
      if (pv < 16 && abs(g) < 40) tv = g > 0 ? 0 : 30;
    }
    a.td =
      abs(g) < 45 && !player.cut
        ? player.d + (abs(g) < 7 && game.mode != 'race' ? 0 : (a.off ?? (a.off = randRange(-2.5, 2.5))))
        : 0;
    if (game.state != 'run') tv = 0;
  } else if (a.type == 'block') tv = 0;
  else if (a.type == 'npc') {
    tv = game.state == 'run' ? min(cornerSpeed[i] * 0.7, 37 + 7 * sin(game.raceTime * 0.33)) : 0;
    ac = 9;
    a.td = -2.3;
  }
  a.sp = a.sp || 0;
  a.vl = a.vl || 0;
  if (a.hit > 0) {
    a.hit -= dt;
    a.yaw = wrapA(a.yaw + a.sp * dt);
    a.sp *= exp(-1.1 * dt);
    tv = 0;
    ac = 0;
    a.v *= exp(-(0.7 + 1.5 * abs(sin(a.yaw))) * dt);
    a.vl *= exp(-1.6 * dt);
  } else if (a.type != 'block') {
    a.yaw = wrapA(a.yaw + a.sp * dt) * exp(-3.2 * min(1, a.v / 9) * dt);
    a.sp *= exp(-6 * dt);
    a.vl *= exp(-5 * dt);
  }
  if (a.type != 'block' && a.hit <= 0)
    for (const b of game.agents) {
      if (b === a || (b.w && a.type == 'cop') || !sameRoad(a, b)) continue;
      const g = deltaS(b.s - a.s),
        dd = b.d - a.d;
      if (a.type == 'rival' && b.type == 'rival' && !b.w && abs(g) < 4.6 && abs(dd) < 2.2)
        rivalHit(a, b, g, dd, dt);
      if (g > 0 && g < 9 + max(0, a.v - b.v) * 1.5 && abs(dd) < 2.5 && !(a.at > 0 && b === a.aim)) {
        a.td = clamp(b.d + (dd > 0 ? -3.4 : 3.4), -7.4, 7.4);
        if (abs(a.td - a.d) < 0.4 && g < 9) tv = min(tv, b.v);
      }
      if (g > 0 && g < 6 && abs(dd) < 1.7 && !a.slam) tv = min(tv, b.v);
    }
  a.v += clamp(tv - a.v, -30 * dt, ac * max(0.12, 1 - (a.v / 78) ** 2) * dt);
  a.v = max(a.hit > 0 ? -9 : 0, a.v);
  const od = a.d;
  a.d +=
    clamp(a.td - a.d, -1, 1) *
    (a.slam ? 9.5 : a.at > 0 ? 3 : min(5.5, a.v * 0.17)) *
    dt *
    (a.hit > 0 || a.type == 'block' ? 0 : 1);
  a.ld = (a.d - od) / dt;
  a.lr = lerp(a.lr || 0, a.ld, 0.08);
  a.d += a.vl * dt;
  agentWalls(a);
  agentSolids(a);
  if (a.type != 'npc' && !a.cut) agentRamps(a);
  let ds = a.v * dt;
  if (a.cut) {
    /* por la tierra cada metro corrido vale más metros de vía */
    const k = min(cutPath.n - 2, floor(cutIndex(a.s)));
    ds *= (cutPath.s[k + 1] - cutPath.s[k]) / CUT_STEP;
  }
  a.s = wrapS(a.s + ds);
  a.prog += ds;
}
