import { game } from '../core/game.js';
import {
  abs,
  clamp,
  cos,
  hypot,
  lerp,
  max,
  min,
  randRange,
  rnd,
  sign,
  sin,
  vec3,
  wrapA,
} from '../core/util.js';
import { ROAD_HALF } from '../config/data.js';
import { deltaS, tanX, tanZ, trackAt, trackPoints, wrapS } from '../world/track.js';
import {
  KICK,
  cutEdge,
  cutIndex,
  cutPath,
  inMouth,
  kickerAt,
  projectCut,
  roadAt,
  roadFrame,
  sameRoad,
  shortcut,
  surface,
} from '../world/shortcut.js';
import { monotoneCurve } from '../cars/model.js';
import { puff } from '../fx/particles.js';
import { thump } from '../audio/audio.js';
import { cellKey, solidGrid } from '../world/solids.js';
import { RAMP_HEIGHT, RAMP_LEN, ramps } from '../world/ramps.js';
import { smash, tmpR, wreck } from './wrecks.js';
import { topple } from './world.js';
import { player } from '../game/state.js';
import { popup } from '../game/session.js';
import { chargeNitro, gotSlammed } from '../ai/rivals.js';
import { addDent, bankDrift, damagePlayer, sparkColor, sparks } from './player.js';
import { botSay } from '../ai/autopilot.js';

/* ---------- Choques: contorno real, girado con el carro ---------- */
/* cada carro usa un contorno de 8 puntos sacado de su propia carrocería; el volcado, la sombra de su caja 3D */
export const WALL = ROAD_HALF + 0.1,
  makeBody = () => ({
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    h: 0,
    w: 0,
    fx: 0,
    fz: 0,
    tx: 0,
    tz: 0,
    y0: 0,
    y1: 0,
    n: 0,
    X: new Float64Array(8),
    Z: new Float64Array(8),
    im: 1,
    iw: 0.5,
    o: null,
  }),
  bodyTmpA = makeBody(),
  bodyTmpB = makeBody(),
  atC = {};
/* del centro al muro, según el camino en que va cada uno */
const halfWidth = (a) => (a.cut ? cutPath.half[Math.round(cutIndex(a.s))] : WALL);
export function shapeOf(c) {
  if (c.hb) return c.hb;
  const S = c.S,
    wd = monotoneCurve(S.w);
  let W = 0;
  for (let z = S.zr; z <= S.zf; z += 0.1) W = max(W, wd(z));
  W += 0.01;
  const F = wd(S.zf) * 0.72,
    B = wd(S.zr) * 0.84,
    f = S.zf + S.nose * 0.6,
    r = S.zr - 0.03;
  /* [x derecha, z adelante] en sentido fijo */
  return (c.hb = {
    W,
    f,
    r,
    H: S.g.yr,
    m: S.g.yr > 1.6 ? 1.5 : S.four ? 1.12 : 1,
    p: [
      [-F, f],
      [F, f],
      [W, f - 0.24 - S.bow * 0.8],
      [W, r + 0.3],
      [B, r],
      [-B, r],
      [-W, r + 0.3],
      [-W, f - 0.24 - S.bow * 0.8],
    ],
  });
}
function fillOutline(b, q) {
  for (let i = 0; i < 8; i++) {
    const [l, z] = q.p[i];
    b.X[i] = b.x + b.fx * z - b.fz * l;
    b.Z[i] = b.z + b.fz * z + b.fx * l;
  }
  b.n = 8;
}
export function playerBody(b) {
  const q = shapeOf(player.car);
  b.o = player;
  b.h = player.h + (player.yv || 0);
  b.fx = sin(b.h);
  b.fz = cos(b.h);
  b.x = player.x;
  b.z = player.z;
  b.vx = player.vx;
  b.vz = player.vz;
  b.w = player.wr;
  const f = roadFrame(player.cut, player.i, player.ci);
  b.tx = f.tx;
  b.tz = f.tz;
  b.y0 = player.hy || 0;
  b.y1 = b.y0 + q.H;
  b.im = 1 / (q.m * (1.08 + 0.06 * (player.gear?.cha || 0)));
  b.iw = b.im / 3.6;
  fillOutline(b, q);
  return b;
}
export const agentHeading = (a) => a.yaw - clamp((a.lr || 0) / max(a.v, 8), -0.35, 0.35);
export function agentBody(b, a) {
  b.o = a;
  if (a.w) {
    const w = a.w,
      k = w.i,
      q = a.car.hc || (a.car.hc = corners(a.car));
    const f = roadFrame(a.cut, k, w.ci);
    b.tx = f.tx;
    b.tz = f.tz;
    b.x = w.p.x;
    b.z = w.p.z;
    b.vx = w.v.x;
    b.vz = w.v.z;
    b.w = w.w.y;
    b.im = 1 / 0.62;
    b.iw = b.im / 2.4;
    const ry = f.y + f.slope * ((w.p.x - f.x) * b.tx + (w.p.z - f.z) * b.tz);
    let lo = 9,
      hi = -9;
    const H = [];
    for (const c of q) {
      tmpR.copy(c).applyQuaternion(w.q);
      const y = w.p.y + tmpR.y - ry;
      lo = min(lo, y);
      hi = max(hi, y);
      H.push([w.p.x + tmpR.x, w.p.z + tmpR.z]);
    }
    tmpR.set(0, 0, 1).applyQuaternion(w.q);
    {
      const l = hypot(tmpR.x, tmpR.z);
      if (l > 0.25) {
        b.fx = tmpR.x / l;
        b.fz = tmpR.z / l;
      } else {
        b.fx = b.tx;
        b.fz = b.tz;
      }
    }
    b.y0 = max(0, lo);
    b.y1 = hi;
    /* envolvente de las 8 esquinas vistas desde arriba */
    H.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    const cr = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]),
      U = [],
      D = [];
    for (const p of H) {
      while (D.length > 1 && cr(D.at(-2), D.at(-1), p) <= 1e-6) D.pop();
      D.push(p);
    }
    for (const p of H.reverse()) {
      while (U.length > 1 && cr(U.at(-2), U.at(-1), p) <= 1e-6) U.pop();
      U.push(p);
    }
    D.pop();
    U.pop();
    const h = D.concat(U);
    b.n = min(8, h.length);
    for (let i = 0; i < b.n; i++) {
      b.X[i] = h[i][0];
      b.Z[i] = h[i][1];
    }
    return b;
  }
  const q = shapeOf(a.car),
    o = roadAt(a.cut, a.s, a.d, atC);
  b.tx = sin(o.h);
  b.tz = cos(o.h);
  b.h = o.h + agentHeading(a);
  b.fx = sin(b.h);
  b.fz = cos(b.h);
  b.x = o.x;
  b.z = o.z;
  const l = (a.ld || 0) + (a.vl || 0);
  b.vx = b.tx * a.v - b.tz * l;
  b.vz = b.tz * a.v + b.tx * l;
  b.w = a.sp || 0;
  b.y0 = a.hy || 0;
  b.y1 = b.y0 + q.H;
  b.im = 1 / (q.m * (a.type == 'cop' ? 0.9 : a.type == 'block' ? 1.3 : a.name == 'El Compadre' ? 1.2 : 1));
  b.iw = b.im / 2.3;
  fillOutline(b, q);
  return b;
}
/* esquinas de la caja 3D del volcado, a la medida de cada modelo */
export function corners(c) {
  const q = shapeOf(c),
    S = c.S,
    g = S.g,
    o = [];
  for (const s of [-1, 1]) {
    o.push(
      vec3(s * q.W * 0.93, S.sill - 0.72, S.zf * 0.93),
      vec3(s * q.W * 0.93, S.sill - 0.72, S.zr * 0.95),
      vec3(s * g.wr * 1.04, g.yr - 0.72, g.rf),
      vec3(s * g.wr * 1.04, g.yb - 0.72, g.rr),
    );
    o.push(
      vec3(s * q.W * 0.86, S.deck.at(-1)[1] - 0.74, S.zf * 0.96),
      vec3(s * q.W * 0.86, S.deck[0][1] - 0.74, S.zr * 0.97),
    );
  }
  return o;
}
/* eje de menor penetración entre dos contornos convexos; deja normal (de A hacia B), hondura y punto de contacto */
export const contact = { nx: 0, nz: 0, dp: 0, x: 0, z: 0 };
export function findContact(A, B) {
  const dx = B.x - A.x,
    dz = B.z - A.z;
  if (dx * dx + dz * dz > 30 || A.y0 > B.y1 - 0.12 || B.y0 > A.y1 - 0.12) return false;
  let best = -1e9,
    bx = 0,
    bz = 0;
  for (let k = 0; k < 2; k++) {
    const E = k ? B : A,
      O = k ? A : B;
    for (let i = 0; i < E.n; i++) {
      const j = (i + 1) % E.n;
      let nx = E.Z[j] - E.Z[i],
        nz = E.X[i] - E.X[j];
      const l = hypot(nx, nz);
      if (l < 1e-4) continue;
      nx /= l;
      nz /= l;
      if ((E.X[i] - E.x) * nx + (E.Z[i] - E.z) * nz < 0) {
        nx = -nx;
        nz = -nz;
      }
      let s = 1e9;
      for (let v = 0; v < O.n; v++) s = min(s, (O.X[v] - E.X[i]) * nx + (O.Z[v] - E.Z[i]) * nz);
      if (s > 0) return false;
      if (s > best + (k ? 0.01 : 0)) {
        best = s;
        bx = k ? -nx : nx;
        bz = k ? -nz : nz;
      }
    }
  }
  /* centro de la zona que de verdad se toca */
  let ma = -1e9,
    mb = 1e9;
  for (let v = 0; v < A.n; v++) ma = max(ma, A.X[v] * bx + A.Z[v] * bz);
  for (let v = 0; v < B.n; v++) mb = min(mb, B.X[v] * bx + B.Z[v] * bz);
  let a0 = 1e9,
    a1 = -1e9,
    b0 = 1e9,
    b1 = -1e9;
  for (let v = 0; v < A.n; v++)
    if (A.X[v] * bx + A.Z[v] * bz > ma - 0.09) {
      const t = A.X[v] * -bz + A.Z[v] * bx;
      a0 = min(a0, t);
      a1 = max(a1, t);
    }
  for (let v = 0; v < B.n; v++)
    if (B.X[v] * bx + B.Z[v] * bz < mb + 0.09) {
      const t = B.X[v] * -bz + B.Z[v] * bx;
      b0 = min(b0, t);
      b1 = max(b1, t);
    }
  const lo = max(a0, b0),
    hi = min(a1, b1),
    t = (lo + hi) / 2,
    n = (ma + mb) / 2;
  contact.nx = bx;
  contact.nz = bz;
  contact.dp = -best;
  contact.x = bx * n - bz * t;
  contact.z = bz * n + bx * t;
  return true;
}
/* velocidad con que se cierran en el punto de contacto (positiva = se están metiendo uno en el otro) */
function closingSpeed(A, B) {
  const ax = contact.x - A.x,
    az = contact.z - A.z,
    cx = contact.x - B.x,
    cz = contact.z - B.z;
  return (A.vx + A.w * az - B.vx - B.w * cz) * contact.nx + (A.vz - A.w * ax - B.vz + B.w * cx) * contact.nz;
}
function applyImpulse(b, jx, jz, dx, dz) {
  const o = b.o,
    qx = contact.x - b.x,
    qz = contact.z - b.z,
    dw = (qz * jx - qx * jz) * b.iw,
    vx = jx * b.im,
    vz = jz * b.im;
  if (o === player) {
    player.x += dx;
    player.z += dz;
    player.vx += vx;
    player.vz += vz;
    player.wr = clamp(player.wr + dw, -3.2, 3.2);
    return;
  }
  const w = o.w;
  if (w) {
    w.p.x += dx;
    w.p.z += dz;
    w.v.x += vx;
    w.v.z += vz;
    w.w.y += dw * 0.8;
    w.w.x += jz * b.im * 0.35;
    w.w.z -= jx * b.im * 0.35;
    w.rest = 0;
    return;
  }
  const t = dx * b.tx + dz * b.tz;
  o.s = wrapS(o.s + t);
  o.prog += t;
  const half = halfWidth(o);
  o.d = clamp(o.d - dx * b.tz + dz * b.tx, -half, half);
  o.v += vx * b.tx + vz * b.tz;
  o.vl = (o.vl || 0) - vx * b.tz + vz * b.tx;
  o.sp = clamp((o.sp || 0) + dw, -7, 7);
  /* si el golpe es serio pierde el control un rato y se va derrapando */
  const k = hypot(vx, vz) + abs(dw) * 1.4,
    r = o.type == 'rival';
  if (k > (r ? 7 : 4.2)) o.hit = max(o.hit, min(r ? 1 : o.type == 'cop' ? 1.9 : 2.4, k * 0.13));
}
/* impulso con rebote y roce, más la separación de los dos cuerpos */
function resolveContact(A, B, e, mu) {
  const nx = contact.nx,
    nz = contact.nz,
    ax = contact.x - A.x,
    az = contact.z - A.z,
    cx = contact.x - B.x,
    cz = contact.z - B.z,
    vn = closingSpeed(A, B),
    s = A.im + B.im,
    dp = min(0.3, max(0, contact.dp - 0.015)) * 0.7,
    ja = (dp * A.im) / s,
    jb = (dp * B.im) / s;
  let jx = 0,
    jz = 0;
  if (vn > 0) {
    const ra = az * nx - ax * nz,
      rb = cz * nx - cx * nz,
      j = ((1 + (vn > 2 ? e : 0)) * vn) / (s + ra * ra * A.iw + rb * rb * B.iw),
      tx = -nz,
      tz = nx,
      vt = (A.vx + A.w * az - B.vx - B.w * cz) * tx + (A.vz - A.w * ax - B.vz + B.w * cx) * tz,
      qa = az * tx - ax * tz,
      qb = cz * tx - cx * tz,
      f = clamp(vt / (s + qa * qa * A.iw + qb * qb * B.iw), -mu * j, mu * j);
    jx = nx * j + tx * f;
    jz = nz * j + tz * f;
  }
  applyImpulse(A, -jx, -jz, -nx * ja, -nz * ja);
  applyImpulse(B, jx, jz, nx * jb, nz * jb);
  return vn;
}
/* abolla los dos justo en el punto de contacto */
export function crunch(A, B, rel) {
  const f = clamp((rel - 4) / 42, 0, 0.38);
  if (f <= 0) return;
  for (const [b, k] of [
    [A, 0.85],
    [B, 1.05],
  ]) {
    const o = b.o;
    if (o.w) continue;
    const S = o.car.S,
      dx = contact.x - b.x,
      dz = contact.z - b.z;
    addDent(
      o.car,
      clamp(-(dz * b.fx - dx * b.fz), -0.95, 0.95),
      0.52,
      clamp(dx * b.fx + dz * b.fz, S.zr, S.zf),
      f * k,
    );
  }
}
/* jugador contra cada carro */
export function collidePlayer(a) {
  const g = deltaS(a.s - player.s);
  if (abs(g) > 9) return g;
  if (a.inv > 0) {
    if (a.inv < 0.12 && abs(g) < 5.2 && abs(a.d - player.d) < 2.4) a.inv = 0.12;
    return g;
  }
  const A = playerBody(bodyTmpA),
    B = agentBody(bodyTmpB, a);
  if (!findContact(A, B)) {
    if (a.w) a.w.ig = false;
    return g;
  }
  /* el que acabas de volcar no te frena mientras sale volando */
  if (a.w && a.w.ig && a.w.t < 0.7) return g;
  const live = game.state == 'run',
    nx = -A.tz,
    nz = A.tx,
    along = contact.nx * A.tx + contact.nz * A.tz,
    long = abs(along) > 0.6,
    s = contact.nx * nx + contact.nz * nz > 0 ? 1 : -1,
    vt = player.vx * A.tx + player.vz * A.tz,
    rel = closingSpeed(A, B),
    cq = 1 - 0.05 * (player.gear?.cha || 0),
    fr = (contact.x - A.x) * A.fx + (contact.z - A.z) * A.fz > 0,
    cx = contact.x,
    cz = contact.z;
  a.touched = game.time;
  if (live && !a.w) {
    if (long && along > 0 && smash(a, A, B, rel, vt, false)) return g;
    if (
      !long &&
      (a.type == 'cop' || a.type == 'rival') &&
      vt > 22 &&
      (rel > 10 * cq || (rel > 6.2 * cq && abs(a.d) > halfWidth(a) - 3 && a.d * s > 0)) &&
      !a.slam &&
      smash(a, A, B, max(rel, 24), vt, true)
    )
      return g;
  }
  const cv = a.v,
    ck = !a.w && rel > 5;
  if (ck) crunch(A, B, rel);
  resolveContact(A, B, long ? 0.16 : 0.22, long ? 0.3 : 0.1);
  if (player.boost && long && !fr) player.wr *= 0.6;
  if (a.type == 'block' && rel > 1) {
    a.type = 'car';
    a.v0 = 0;
    a.hit = max(a.hit, 0.6);
  }
  if (rel > 0.8 && game.time - (a.lh ?? -9) > 0.12) {
    const q = min(1, rel * 0.045);
    sparks(cx, player.y, cz, rel > 8 ? 18 : rel > 3 ? 7 : 3);
    if (game.time - (a.ls ?? -9) > 0.3) {
      a.ls = game.time;
      thump(rel > 8 ? 420 : 700, max(0.18, q), rel > 8 ? 0.45 : 0.25);
      game.shake = max(game.shake, min(1.3, rel * 0.045));
    }
    a.lh = game.time;
  } else if (!long && abs(vt - cv) > 5 && rnd() < 0.25) sparks(cx, player.y, cz, 1);
  if (!live) return g;
  const fresh = game.time - (a.nc ?? -9) > 1.3;
  if (a.w) {
    if (rel > 5) {
      damagePlayer(rel * 0.004);
      if (rel > 13) bankDrift(true);
    }
    return g;
  }
  if (!long) {
    if (a.slam && a.aim === player) gotSlammed(a, s, nx, nz, vt);
    else if (rel > 2.4 && fresh) {
      a.nc = game.time;
      chargeNitro(clamp(rel * 1.7, 4, 12), 'Cerrón');
      a.rage = (a.rage || 0) + 0.3;
    }
    if (rel > 5) damagePlayer(rel * 0.004);
    return g;
  }
  if (along > 0) {
    if (rel > 3 && fresh) {
      a.nc = game.time;
      chargeNitro(rel > 8 ? clamp(4 + rel * 0.55, 6, 18) : 4, rel > 8 ? 'Choque' : 'Toque');
    }
    if (rel > 8) {
      damagePlayer(rel * 0.007);
      bankDrift(true);
      if (a.type == 'rival') a.rage = (a.rage || 0) + rel * 0.02;
    }
  } else if (rel > 4 && fresh) {
    a.nc = game.time;
    chargeNitro(6, 'Aguantaste');
    damagePlayer(rel * 0.003);
  }
  return g;
}
/* todos contra todos: tráfico, rivales, patrullas y volcados */
export function collideAgents() {
  const n = game.agents.length;
  for (let i = 0; i < n; i++) {
    const a = game.agents[i];
    if (!a || a.inv > 0 || abs(deltaS(a.s - player.s)) > 420) continue;
    for (let j = i + 1; j < n; j++) {
      const b = game.agents[j];
      if (
        !b ||
        b.inv > 0 ||
        (a.type == 'block' && b.type == 'block') ||
        abs(deltaS(b.s - a.s)) > 6.5 ||
        (sameRoad(a, b) && abs(b.d - a.d) > 6)
      )
        continue;
      const A = agentBody(bodyTmpA, a),
        B = agentBody(bodyTmpB, b);
      if (!findContact(A, B)) continue;
      const rel = closingSpeed(A, B),
        nr = abs(deltaS(a.s - player.s)) < 130,
        cx = contact.x,
        cz = contact.z;
      if (rel > 5) crunch(A, B, rel);
      /* una patrulla o un carro del tráfico que se estrella duro también vuela */
      if (game.state == 'run' && rel > 13 && !(a.w && b.w)) {
        const cop = (q) => !q.w && q.type == 'cop',
          r1 = a.w || b.w ? 13 : 25,
          q =
            cop(a) && rel > r1
              ? a
              : cop(b) && rel > r1
                ? b
                : rel > 30
                  ? a.type == 'car'
                    ? a
                    : b.type == 'car'
                      ? b
                      : null
                  : null;
        if (q && !q.w) {
          const o = q === a ? b : a,
            Q = q === a ? A : B,
            O = q === a ? B : A,
            k = q.type == 'cop' && q.v > o.v ? 0.7 : 0.45,
            vx = lerp(O.vx, Q.vx, k),
            vz = lerp(O.vz, Q.vz, k),
            wasCop = q.type == 'cop';
          wreck(q, vx, vz, rel, wasCop && game.time - game.lastTakedownAt < 9);
          if (!o.w) o.v *= 0.78;
          if (nr)
            popup(
              wasCop
                ? '¡La patrulla se estrelló sola!'
                : o.name
                  ? o.name + ' mandó uno al aire'
                  : '¡Choque en la vía!',
              2,
            );
          continue;
        }
      }
      resolveContact(A, B, 0.16, 0.22);
      if (a.type == 'block' && rel > 1) {
        a.type = 'car';
        a.v0 = 0;
      }
      if (b.type == 'block' && rel > 1) {
        b.type = 'car';
        b.v0 = 0;
      }
      if (nr && rel > 3.5 && game.time - (a.lh ?? -9) > 0.25) {
        a.lh = game.time;
        const y = trackPoints[player.i].y;
        for (let k = 0; k < min(12, rel); k++)
          puff(
            cx,
            a.car.g.position.y + 0.5,
            cz,
            A.vx * 0.5 + randRange(-5, 5),
            randRange(1, 5),
            A.vz * 0.5 + randRange(-5, 5),
            0.35,
            0.12,
            0,
            sparkColor,
            1,
            true,
          );
        thump(420, min(0.5, rel * 0.025) * clamp(1 - abs(deltaS(a.s - player.s)) / 110, 0, 1), 0.35);
      }
    }
  }
}
/* paredes: se choca con la esquina que llega primero, y ese golpe endereza el carro */
export function playerWalls() {
  const A = playerBody(bodyTmpA),
    nx = -A.tz,
    nz = A.tx,
    s = sign(player.d || 1);
  let e = -9,
    n = 0;
  contact.x = contact.z = 0;
  for (let i = 0; i < 8; i++) e = max(e, ((A.X[i] - player.x) * nx + (A.Z[i] - player.z) * nz) * s);
  const pen = abs(player.d) + e - WALL;
  if (pen <= 0) return;
  for (let i = 0; i < 8; i++)
    if (((A.X[i] - player.x) * nx + (A.Z[i] - player.z) * nz) * s > e - 0.07) {
      contact.x += A.X[i];
      contact.z += A.Z[i];
      n++;
    }
  contact.x /= n;
  contact.z /= n;
  player.d -= s * pen;
  bounce(A, nx, nz, s, pen);
}
/* saca el carro del muro y le devuelve el golpe en la esquina que tocó (`contact`) */
function bounce(A, nx, nz, s, pen) {
  player.x -= nx * s * pen;
  player.z -= nz * s * pen;
  const qx = contact.x - A.x,
    qz = contact.z - A.z,
    vn = ((A.vx + A.w * qz) * nx + (A.vz - A.w * qx) * nz) * s;
  if (vn <= 0) return;
  const fr = qx * A.fx + qz * A.fz,
    r = qz * nx - qx * nz,
    j = ((1 + (vn > 3 ? 0.18 : 0)) * vn) / (A.im + r * r * A.iw),
    jx = -nx * s * j,
    jz = -nz * s * j;
  player.vx += jx * A.im;
  player.vz += jz * A.im;
  player.wr = clamp(player.wr + (qz * jx - qx * jz) * A.iw * (fr < 0 ? 0.35 : 1), -2.6, 2.6);
  const vt = player.vx * A.tx + player.vz * A.tz,
    q = min(abs(vt), vn * 0.42 + 0.35 * 0.0125) * sign(vt);
  player.vx -= A.tx * q;
  player.vz -= A.tz * q;
  const x = contact.x,
    z = contact.z;
  if (vn > 0.8 || rnd() < 0.3) sparks(x, player.y, z, vn > 4 ? 9 : 1);
  if (vn > 4) {
    player.cutHit = true;
    game.shake = max(game.shake, min(1, vn * 0.05));
    damagePlayer(vn * 0.006);
    if (vn > 6)
      addDent(
        player.car,
        clamp(-(qz * A.fx - qx * A.fz), -0.95, 0.95),
        0.5,
        clamp(fr, player.car.S.zr, player.car.S.zf),
        clamp((vn - 5) / 70, 0, 0.3),
      );
    if (vn > 7) botSay('muro', 0.6);
    if (game.time - (player.lw ?? -9) > 0.15) {
      player.lw = game.time;
      thump(500, min(0.8, vn * 0.06));
    }
    bankDrift(true);
  }
}
/* rampas: por el frente se suben; por los lados y por detrás son una pared */
export function playerKickers(kick) {
  if (player.air) return;
  const k = kickerAt(player.x, player.z, 1);
  if (!k || k.y - kick < 0.55) return;
  const A = playerBody(bodyTmpA),
    side = KICK.half + 1 - abs(k.b),
    back = KICK.len + 1 - k.a,
    r = k.k,
    /* hacia adentro de la rampa */
    [nx, nz, pen] = back < side ? [-r.sin, -r.cos, back] : [r.cos * sign(k.b), -r.sin * sign(k.b), side];
  contact.x = player.x + nx;
  contact.z = player.z + nz;
  A.tx = -nz;
  A.tz = nx;
  bounce(A, nx, nz, 1, min(pen, 0.5));
}
/* borde del canal: no es un muro. Sin impulso para saltarlo, el carro se queda sin fuerza y vuelve a bajar */
function rollBack(nx, nz, s, pen) {
  player.x -= nx * s * pen;
  player.z -= nz * s * pen;
  player.d -= s * pen;
  const v = (player.vx * nx + player.vz * nz) * s;
  if (v <= 0) return;
  player.vx -= nx * s * v * 1.3;
  player.vz -= nz * s * v * 1.3;
  /* la trompa también apunta para abajo, o las gomas lo volverían a subir */
  player.h += wrapA(Math.atan2(player.vx, player.vz) - player.h) * 0.3;
  if (v > 3) sparks(player.x + nx * s, player.y, player.z + nz * s, 4);
}
/* bocas del atajo y camino de tierra: se puede estar en cualquiera de los dos caminos, así que
   cada esquina del carro se mide contra los dos y manda el que la tenga más adentro */
const cornerAt = {};
export function mouthWalls() {
  const joined = inMouth(player.i, 3),
    near = player.s > shortcut.s0 && player.s < shortcut.s1;
  if (!player.cut && !near) return playerWalls();
  const A = playerBody(bodyTmpA),
    road = trackPoints[player.i],
    rx = tanX[player.i],
    rz = tanZ[player.i];
  let worst = 0,
    side = 1,
    rim = false,
    tx = 0,
    tz = 0;
  for (let i = 0; i < 8; i++) {
    const x = A.X[i],
      z = A.Z[i],
      dm = (x - road.x) * -rz + (z - road.z) * rx,
      pm = joined ? abs(dm) - WALL : 99;
    projectCut(x, z, player.ci, cornerAt, 4);
    const pc = cornerAt.end ? 99 : abs(cornerAt.d) - cutEdge(cornerAt.ci),
      p = min(pm, pc);
    if (p <= worst) continue;
    worst = p;
    contact.x = x;
    contact.z = z;
    /* adentro del canal la pared es igual en todas partes: se sube y se baja, nunca choca */
    rim = pc <= pm && !joined && surface == 'canal';
    if (pm < pc) {
      side = sign(dm);
      tx = rx;
      tz = rz;
    } else {
      const f = roadFrame(true, 0, cornerAt.ci);
      side = sign(cornerAt.d);
      tx = f.tx;
      tz = f.tz;
    }
  }
  if (worst > 0 && worst < 90) {
    A.tx = tx;
    A.tz = tz;
    if (rim) rollBack(-tz, tx, side, worst);
    else bounce(A, -tz, tx, side, worst);
  }
  playerSolids(playerBody(bodyTmpA));
}
/* ---------- Objetos fijos de los atajos ---------- */
/* todo lo que está en la cuadrícula del mundo y al alcance del carro choca por su contorno: redondo para
   postes y piedras, rectangular para pilares. Los letreros ceden: se caen y te frenan */
const SOFT = { letrero: 5 };
function solidOutline(o) {
  if (o.body) return o.body;
  const b = (o.body = makeBody());
  b.x = o.x;
  b.z = o.z;
  b.im = b.iw = 0;
  if (o.r != null) {
    b.n = 8;
    for (let i = 0; i < 8; i++) {
      const t = (i / 8) * 2 * Math.PI;
      b.X[i] = o.x + cos(t) * o.r;
      b.Z[i] = o.z + sin(t) * o.r;
    }
  } else {
    b.n = 4;
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].forEach(([i, j], k) => {
      b.X[k] = o.x + i * o.hw * o.c + j * o.hd * o.s;
      b.Z[k] = o.z - i * o.hw * o.s + j * o.hd * o.c;
    });
  }
  return b;
}
const solidsNear = (x, z) => solidGrid.get(cellKey(x, z)) || [];
function playerSolids(A) {
  for (const o of solidsNear(player.x, player.z)) {
    if (o.off || o.y1 < player.y || o.y0 > player.y + 1.6) continue;
    const B = solidOutline(o);
    B.y0 = -1;
    B.y1 = 9;
    if (!findContact(A, B)) continue;
    const v = max(0, player.vx * contact.nx + player.vz * contact.nz);
    if (SOFT[o.k] && v > SOFT[o.k]) {
      topple(o, contact.nx, contact.nz, v);
      player.vx *= 0.82;
      player.vz *= 0.82;
      player.cutHit = true;
      damagePlayer(v * 0.004);
      continue;
    }
    A.tx = -contact.nz;
    A.tz = contact.nx;
    bounce(A, contact.nx, contact.nz, 1, min(contact.dp, 0.6));
  }
}
/** En pleno vuelo: lo que esté a esa altura se cae con el golpe. Devuelve cuánta velocidad cuesta. */
export function flyThrough() {
  const A = playerBody(bodyTmpA);
  let lost = 0;
  for (const o of solidsNear(player.x, player.z)) {
    if (o.off || !o.e || o.y1 < player.y || o.y0 > player.y + 1.4) continue;
    const B = solidOutline(o);
    B.y0 = -99;
    B.y1 = 99;
    if (!findContact(A, B)) continue;
    topple(o, contact.nx, contact.nz, player.vf * 0.5);
    game.shake = max(game.shake, 0.6);
    damagePlayer(0.05);
    lost += 0.06;
  }
  return lost;
}
/* los rivales tampoco atraviesan nada: se abren y pierden velocidad */
export function agentSolids(a) {
  if (!a.cut) return;
  const A = agentBody(bodyTmpB, a);
  const k = a.air ? null : kickerAt(A.x, A.z, 1.1);
  if (k && k.y > 0.4) {
    a.d -= 0.3;
    a.v *= 0.995;
  }
  const y = a.car.g.position.y;
  for (const o of solidsNear(A.x, A.z)) {
    if (o.off || o.y1 < y || o.y0 > y + 1.6) continue;
    const B = solidOutline(o);
    B.y0 = -1;
    B.y1 = 9;
    if (!findContact(A, B)) continue;
    const v = max(0, A.vx * contact.nx + A.vz * contact.nz);
    if (SOFT[o.k] && v > SOFT[o.k]) {
      topple(o, contact.nx, contact.nz, v);
      a.v *= 0.85;
      continue;
    }
    const side = contact.nx * -A.tz + contact.nz * A.tx,
      push = min(contact.dp, 0.4);
    a.d -= (sign(side) || 1) * push;
    a.v = max(0, a.v - v * 0.5);
  }
}
export function agentWalls(a) {
  const q = shapeOf(a.car),
    h = agentHeading(a),
    c = cos(h),
    n = abs(sin(h)),
    e = n < 0.02 ? q.W : max(q.W * c * sign(c) + max(q.f, -q.r) * n - 0.18 * n, q.W),
    lim = halfWidth(a) - e;
  if (abs(a.d) <= lim) return;
  const s = sign(a.d);
  a.d = s * lim;
  const vn = ((a.vl || 0) + (a.ld || 0)) * s;
  if ((a.vl || 0) * s > 0) {
    if (vn > 3) {
      a.v *= 1 - min(0.3, vn * 0.022);
      if (a.hit > 0) a.sp = clamp(a.sp - s * sign(sin(2 * h) || 1) * vn * 0.12, -6, 6);
      const p = a.car.g.position;
      if (abs(deltaS(a.s - player.s)) < 120)
        for (let i = 0; i < 8; i++)
          puff(
            p.x - tanZ[player.i] * s,
            p.y + 0.5,
            p.z + tanX[player.i] * s,
            randRange(-5, 5),
            randRange(1, 5),
            randRange(-5, 5),
            0.35,
            0.12,
            0,
            sparkColor,
            1,
            true,
          );
    }
    a.vl *= -0.25;
  }
}
/* rampas: por el frente se suben; por los lados y por detrás son una pared */
export function playerRamps() {
  if (player.air) return;
  const q = shapeOf(player.car);
  for (const r of ramps) {
    const x = deltaS(player.s - r.s);
    if (x < -3 || x > RAMP_LEN + 3) continue;
    const dd = player.d - r.d,
      hh = clamp(x / RAMP_LEN, 0, 1) * RAMP_HEIGHT - (player.hy || 0),
      px = 2.3 + q.W - abs(dd),
      pz = RAMP_LEN + q.f - x;
    if (hh < 0.4 || px <= 0 || pz <= 0) continue;
    const o = trackAt(player.s, 0, atC),
      tx = sin(o.h),
      tz = cos(o.h),
      nx = -tz,
      nz = tx;
    if (pz < px && x > RAMP_LEN - 1.5) {
      player.x += tx * min(pz, 0.4);
      player.z += tz * min(pz, 0.4);
      const v = -(player.vx * tx + player.vz * tz);
      if (v > 0) {
        player.vx += tx * v * 1.2;
        player.vz += tz * v * 1.2;
        if (v > 3) {
          thump(420, min(1, v * 0.05), 0.4);
          damagePlayer(v * 0.006);
          game.shake = max(game.shake, min(1, v * 0.05));
        }
      }
    } else {
      const s = sign(dd || 1),
        k = min(px, 0.35);
      player.x += nx * s * k;
      player.z += nz * s * k;
      player.d += s * k;
      const v = -(player.vx * nx + player.vz * nz) * s;
      if (v > 0) {
        player.vx += nx * s * v * 1.2;
        player.vz += nz * s * v * 1.2;
        sparks(player.x - nx * s, player.y, player.z - nz * s, v > 3 ? 8 : 2);
        if (v > 3) {
          thump(500, min(0.8, v * 0.06));
          damagePlayer(v * 0.005);
          game.shake = max(game.shake, v * 0.04);
        }
      }
    }
  }
}
export function agentRamps(a) {
  if (a.air) return;
  for (const r of ramps) {
    const x = deltaS(a.s - r.s);
    if (x < 1 || x > RAMP_LEN + 1) continue;
    const dd = a.d - r.d,
      hh = clamp(x / RAMP_LEN, 0, 1) * RAMP_HEIGHT - (a.hy || 0),
      px = 2.3 + shapeOf(a.car).W - abs(dd);
    if (hh < 0.4 || px <= 0) continue;
    const s = sign(dd || 1);
    a.d += s * min(px, 0.2);
    if ((a.vl || 0) * s < 0) a.vl *= -0.3;
  }
}
