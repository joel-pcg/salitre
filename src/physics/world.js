import * as THREE from 'three';
import { game } from '../core/game.js';
import { PI, abs, clamp, cos, exp, hypot, max, min, randRange, sign, sin, vec3 } from '../core/util.js';
import { ROAD_HALF } from '../config/data.js';
import { TRACK_N, deltaS, ground, slopes, tanX, tanZ, trackPoints, wrapIndex } from '../world/track.js';
import { cutFloor, inMouth } from '../world/shortcut.js';
import { isUrban } from '../world/ground.js';
import { cellKey, moveCell, solidGrid } from '../world/solids.js';
import { tunnelEnd, tunnelStart } from '../world/scenery.js';
import { puff } from '../fx/particles.js';
import { thump } from '../audio/audio.js';
import { props } from '../world/ramps.js';
import { shards, tmpAxis, tmpJ, tmpR, tmpV } from './wrecks.js';
import { player } from '../game/state.js';
import { popup } from '../game/session.js';
import { stats } from '../ai/rivals.js';
import { agentBody, bodyTmpA, bodyTmpB, corners, playerBody, shapeOf } from './collisions.js';
import { addDent, sparkColor } from './player.js';

/* ---------- El mundo responde ---------- */
/* objetos que se mueven: conos, tanques, bancos, zafacones, faroles que se caen y carros parqueados que se corren */
export const movedProps = new Set(),
  moveMat = new THREE.Matrix4(),
  moveQuat = new THREE.Quaternion(),
  moveAxis = vec3(0, 0, 0),
  moveScale = vec3(1, 1, 1),
  movePos = vec3(0, 0, 0);
function setInstance(e, m) {
  for (const r of e.ref || []) {
    r.o.setMatrixAt(r.i, m);
    r.o.instanceMatrix.needsUpdate = true;
  }
}
function body(e, type) {
  if (e.b) return e.b;
  const p = vec3(0, 0, 0),
    q = new THREE.Quaternion(),
    s = vec3(1, 1, 1);
  e.m.decompose(p, q, s);
  const b = (e.b = {
    e,
    type,
    p,
    q,
    s,
    p0: p.clone(),
    q0: q.clone(),
    v: vec3(0, 0, 0),
    w: vec3(0, 0, 0),
    t: 0,
    ang: 0,
    av: 0,
    ax: vec3(1, 0, 0),
    rest: 0,
    on: false,
  });
  movedProps.add(b);
  return b;
}
export function resetWorld() {
  for (const b of movedProps) {
    setInstance(b.e, b.e.m);
    if (b.e.pool) {
      b.e.pool.o.setMatrixAt(b.e.pool.i, b.e.pool.m);
      b.e.pool.o.instanceMatrix.needsUpdate = true;
    }
    const c = b.e.col;
    if (c) {
      c.off = false;
      if (c.x0 != null) {
        c.x = c.x0;
        c.z = c.z0;
        c.a = c.a0;
        c.c = cos(c.a);
        c.s = sin(c.a);
        moveCell(c);
      }
    }
    if (b.e.prop) b.e.prop.b = null;
    b.e.b = null;
  }
  movedProps.clear();
}
/* altura del suelo dentro y fuera de la vía */
export function floorAt(k, d, x, z) {
  if (abs(d) > ROAD_HALF) {
    const y = cutFloor(x, z);
    if (y != null) return y;
  }
  const al = (x - trackPoints[k].x) * tanX[k] + (z - trackPoints[k].z) * tanZ[k],
    ry = trackPoints[k].y + slopes[k] * al,
    a = abs(d);
  if (a < ROAD_HALF + 0.75) return ry;
  if (isUrban(k) && a < ROAD_HALF + 8.2) return ry + 0.14;
  if (!isUrban(k) && a < ROAD_HALF + 8) return ry - 0.03 - (a - ROAD_HALF) * 0.09;
  return ground(x, z).y;
}
export const soundFalloff = (x, z) => clamp(1 - hypot(x - player.x, z - player.z) / 120, 0, 1);
function dust(x, y, z, n, c, v) {
  for (let i = 0; i < n; i++)
    puff(
      x + randRange(-0.5, 0.5),
      y + randRange(-0.3, 0.6),
      z + randRange(-0.5, 0.5),
      randRange(-v, v),
      randRange(0.4, v),
      randRange(-v, v),
      randRange(0.8, 1.6),
      0.6,
      3.2,
      c,
      0.34,
    );
}
/* tumba un poste en la dirección del golpe */
export function topple(o, nx, nz, v) {
  const e = o.e;
  if (!e || !e.ref || o.off) return;
  o.off = true;
  const b = body(e, 'cae');
  b.type = 'cae';
  b.on = true;
  b.ax.set(nz, 0, -nx).normalize();
  b.av = clamp(v * 0.13, 1.1, 4.5);
  if (e.pool) {
    e.pool.o.setMatrixAt(e.pool.i, moveMat.makeScale(0, 0, 0));
    e.pool.o.instanceMatrix.needsUpdate = true;
  }
  b.ang = 0.03;
  thump(300, 0.7 * soundFalloff(o.x, o.z), 0.5);
  thump(1800, 0.3 * soundFalloff(o.x, o.z), 0.3);
  for (let i = 0; i < 16; i++)
    puff(
      o.x,
      o.y0 + 1.3,
      o.z,
      nx * v * 0.3 + randRange(-5, 5),
      randRange(1, 7),
      nz * v * 0.3 + randRange(-5, 5),
      randRange(0.3, 0.7),
      0.13,
      0,
      sparkColor,
      1,
      true,
    );
}
/* lanza un objeto suelto */
function toss(e, vx, vy, vz) {
  const b = body(e, 'suelto');
  b.type = 'suelto';
  b.on = true;
  b.rest = 0;
  b.v.set(vx, vy, vz);
  const k = hypot(vx, vz);
  b.w.set(vz * 0.35 + randRange(-2, 2), randRange(-4, 4), -vx * 0.35 + randRange(-2, 2));
  if (e.col) e.col.off = true;
  b.h = e.h || 0.35;
  return b;
}
/* empuja un carro parqueado */
function shoveParked(o, jx, jz, qx, qz) {
  const b = body(o.e, 'corre');
  b.on = true;
  b.rest = 0;
  if (o.x0 == null) {
    o.x0 = o.x;
    o.z0 = o.z;
    o.a0 = o.a;
  }
  b.v.x += jx * 0.62;
  b.v.z += jz * 0.62;
  b.av = clamp((b.av || 0) + (qz * jx - qx * jz) * 0.22, -4, 4);
}
export function stepWorld(dt) {
  if (!movedProps.size) return;
  for (const b of movedProps) {
    if (!b.on) continue;
    const e = b.e;
    if (b.type == 'cae') {
      b.av += 7 * sin(b.ang + 0.04) * dt;
      b.ang += b.av * dt;
      const lim = PI / 2 - 0.03;
      if (b.ang > lim) {
        b.ang = lim;
        if (b.av > 0.8) {
          b.av *= -0.22;
          thump(200, 0.5 * soundFalloff(b.p0.x, b.p0.z), 0.4);
        } else {
          b.av = 0;
          b.on = false;
        }
      }
      moveQuat.setFromAxisAngle(b.ax, b.ang).multiply(b.q0);
      setInstance(e, moveMat.compose(b.p0, moveQuat, b.s));
      continue;
    }
    if (b.type == 'corre') {
      const c = e.col,
        sp = hypot(b.v.x, b.v.z),
        f = max(0, 1 - (9 * dt) / max(sp, 0.01));
      b.v.x *= f;
      b.v.z *= f;
      b.av *= exp(-3.5 * dt);
      let nx = c.x + b.v.x * dt,
        nz = c.z + b.v.z * dt;
      for (const o of solidGrid.get(cellKey(nx, nz)) || []) {
        if (o === c || o.off || o.r != null) continue;
        const dx = nx - o.x,
          dz = nz - o.z,
          lx = dx * o.c - dz * o.s,
          lz = dx * o.s + dz * o.c;
        if (abs(lx) < o.hw + 1.4 && abs(lz) < o.hd + 1.4) {
          nx = c.x;
          nz = c.z;
          b.v.multiplyScalar(-0.2);
          break;
        }
      }
      c.x = nx;
      c.z = nz;
      c.a += b.av * dt;
      c.c = cos(c.a);
      c.s = sin(c.a);
      b.ang += b.av * dt;
      movePos.set(c.x - c.x0 + b.p0.x, b.p0.y, c.z - c.z0 + b.p0.z);
      moveQuat.setFromAxisAngle(moveAxis.set(0, 1, 0), b.ang).multiply(b.q0);
      setInstance(e, moveMat.compose(movePos, moveQuat, b.s));
      if (sp < 0.15 && abs(b.av) < 0.05) {
        b.on = false;
        moveCell(c);
      }
      continue;
    }
    /* suelto: vuela, rebota y rueda */
    b.t += dt;
    b.v.y -= 13 * dt;
    b.p.addScaledVector(b.v, dt);
    const l = b.w.length();
    if (l > 1e-3)
      b.q.premultiply(moveQuat.setFromAxisAngle(moveAxis.copy(b.w).divideScalar(l), l * dt)).normalize();
    if (b.i == null) {
      let m = 1e12;
      for (let i = 0; i < TRACK_N; i += 5) {
        const d = (trackPoints[i].x - b.p.x) ** 2 + (trackPoints[i].z - b.p.z) ** 2;
        if (d < m) {
          m = d;
          b.i = i;
        }
      }
    }
    {
      let m = 1e12,
        k = b.i;
      for (let j = -5; j <= 5; j++) {
        const i = wrapIndex(b.i + j),
          d = (trackPoints[i].x - b.p.x) ** 2 + (trackPoints[i].z - b.p.z) ** 2;
        if (d < m) {
          m = d;
          k = i;
        }
      }
      b.i = k;
    }
    const k = b.i,
      nx = -tanZ[k],
      nz = tanX[k],
      d = (b.p.x - trackPoints[k].x) * nx + (b.p.z - trackPoints[k].z) * nz,
      gy =
        b.gy && abs(b.p.x - b.gx) + abs(b.p.z - b.gz) < 0.7
          ? b.gy
          : ((b.gx = b.p.x), (b.gz = b.p.z), (b.gy = floorAt(k, d, b.p.x, b.p.z))),
      h = b.h;
    /* el muro los devuelve si vienen bajitos */
    if (abs(abs(d) - ROAD_HALF - 0.2) < 0.45 && b.p.y < gy + 0.85 && !(d < 0 && inMouth(k))) {
      const s = sign(d),
        vn = (b.v.x * nx + b.v.z * nz) * s,
        ins = abs(d) < ROAD_HALF + 0.2;
      if (ins ? vn > 0 : vn < 0) {
        b.v.x -= nx * s * vn * 1.4;
        b.v.z -= nz * s * vn * 1.4;
      }
    }
    if (b.p.y < gy + h) {
      b.p.y = gy + h;
      if (b.v.y < 0) {
        if (b.v.y < -3) thump(500, min(0.35, -b.v.y * 0.04) * soundFalloff(b.p.x, b.p.z), 0.15);
        b.v.y *= -0.36;
        if (b.v.y < 0.7) b.v.y = 0;
      }
      const f = exp(-2.4 * dt);
      b.v.x *= f;
      b.v.z *= f;
      b.w.multiplyScalar(exp(-2.6 * dt));
    }
    movePos.copy(b.p);
    movePos.y -= 0;
    setInstance(e, moveMat.compose(movePos.sub(moveAxis.set(0, h, 0).applyQuaternion(b.q)), b.q, b.s));
    if ((b.v.lengthSq() < 0.25 && b.p.y < gy + h + 0.03 && b.w.lengthSq() < 0.4) || b.t > 12) {
      if ((b.rest += dt) > 0.3) b.on = false;
    } else b.rest = 0;
  }
}
/* un carro volcado contra el mundo: caja 3D contra edificios, postes, túnel y carros parqueados */
const hitN = vec3(0, 0, 0),
  hitC = vec3(0, 0, 0),
  hitLocal = vec3(0, 0, 0),
  hitQuat = new THREE.Quaternion();
export function hitWorld(a, w) {
  a.car.hc ||= corners(a.car);
  const l = solidGrid.get(cellKey(w.p.x, w.p.z));
  const q = shapeOf(a.car);
  if (l)
    for (const o of l) {
      if (o.off || w.p.y - 1.6 > o.y1 || w.p.y + 1.6 < o.y0) continue;
      let pen = 0;
      if (o.r != null) {
        const y = clamp(w.p.y, o.y0, o.y1);
        if ((o.x - w.p.x) ** 2 + (o.z - w.p.z) ** 2 > 9 + o.r) continue;
        hitLocal.set(o.x - w.p.x, y - w.p.y, o.z - w.p.z).applyQuaternion(hitQuat.copy(w.q).invert());
        const hx = q.W * 0.95 + o.r,
          hz = ((q.f - q.r) / 2) * 0.95 + o.r;
        if (abs(hitLocal.x) > hx || abs(hitLocal.z) > hz || abs(hitLocal.y) > 0.85) continue;
        const px = hx - abs(hitLocal.x),
          pz = hz - abs(hitLocal.z);
        hitN.set(px < pz ? sign(hitLocal.x) : 0, 0, px < pz ? 0 : sign(hitLocal.z)).applyQuaternion(w.q);
        hitN.y = 0;
        if (hitN.lengthSq() < 0.05) hitN.set(o.x - w.p.x, 0, o.z - w.p.z);
        hitN.normalize();
        pen = min(px, pz);
        hitC.copy(hitLocal).applyQuaternion(w.q);
      } else {
        for (const c of a.car.hc) {
          tmpR.copy(c).applyQuaternion(w.q);
          const y = w.p.y + tmpR.y;
          if (y < o.y0 || y > o.y1) continue;
          const dx = w.p.x + tmpR.x - o.x,
            dz = w.p.z + tmpR.z - o.z,
            lx = dx * o.c - dz * o.s,
            lz = dx * o.s + dz * o.c,
            px = o.hw - abs(lx),
            pz = o.hd - abs(lz);
          if (px <= 0 || pz <= 0) continue;
          const m = min(px, pz);
          if (m <= pen || m > 3) continue;
          pen = m;
          const sx = px < pz ? -sign(lx) : 0,
            sz = px < pz ? 0 : -sign(lz);
          hitN.set(sx * o.c + sz * o.s, 0, -sx * o.s + sz * o.c);
          hitC.copy(tmpR);
        }
        /* y las esquinas del edificio contra la caja del carro */
        if (!pen)
          for (let i = 0; i < 4; i++) {
            const ex = (i & 1 ? 1 : -1) * o.hw,
              ez = (i & 2 ? 1 : -1) * o.hd,
              gx = o.x + ex * o.c + ez * o.s,
              gz = o.z - ex * o.s + ez * o.c;
            if ((gx - w.p.x) ** 2 + (gz - w.p.z) ** 2 > 8) continue;
            hitLocal
              .set(gx - w.p.x, clamp(0, o.y0 - w.p.y, o.y1 - w.p.y), gz - w.p.z)
              .applyQuaternion(hitQuat.copy(w.q).invert());
            const hx = q.W * 0.95,
              hz = ((q.f - q.r) / 2) * 0.95;
            if (abs(hitLocal.x) > hx || abs(hitLocal.z) > hz || abs(hitLocal.y) > 0.8) continue;
            const px = hx - abs(hitLocal.x),
              pz = hz - abs(hitLocal.z);
            hitN.set(px < pz ? sign(hitLocal.x) : 0, 0, px < pz ? 0 : sign(hitLocal.z)).applyQuaternion(w.q);
            hitN.y = 0;
            if (hitN.lengthSq() < 0.05) continue;
            hitN.normalize();
            pen = min(px, pz);
            hitC.copy(hitLocal).applyQuaternion(w.q);
            break;
          }
      }
      if (pen > 0) hitSolid(a, w, o, pen);
    }
  /* túnel: pared del cerro y techo */
  const i = w.i;
  if (i >= tunnelStart && i <= tunnelEnd) {
    const nx = -tanZ[i],
      nz = tanX[i],
      ry = trackPoints[i].y;
    let e = 0,
      t = -9;
    for (const c of a.car.hc) {
      tmpR.copy(c).applyQuaternion(w.q);
      const k = tmpR.x * nx + tmpR.z * nz;
      if (k > e) {
        e = k;
        hitC.copy(tmpR);
      }
      t = max(t, tmpR.y);
    }
    if (a.d + e > 10.35) {
      hitN.set(nx, 0, nz);
      hitSolid(a, w, TUNNEL_WALL, a.d + e - 10.35);
    }
    if (w.p.y + t > ry + 7.6 && w.p.y < ry + 9) {
      w.p.y = ry + 7.6 - t;
      if (w.v.y > 0) {
        if (w.v.y > 3) dust(w.p.x, ry + 7.4, w.p.z, 8, [0.5, 0.47, 0.42], 2);
        w.v.y *= -0.3;
      }
    }
  }
}
const TUNNEL_WALL = { k: 'tunel', y0: -99, y1: 999, x: 0, z: 0 };
function hitSolid(a, w, o, pen) {
  w.p.addScaledVector(hitN, -min(pen, 0.5));
  tmpV.crossVectors(w.w, hitC).add(w.v);
  const vn = tmpV.dot(hitN);
  if (vn <= 0) return;
  const I = 1.9,
    rn = tmpAxis.crossVectors(hitC, hitN).lengthSq(),
    soft =
      o.k == 'farol' || o.k == 'senal' || o.k == 'letrero' || o.k == 'mueble'
        ? 0.22
        : o.k == 'carro'
          ? 0.55
          : 1,
    e = vn > 3 ? 0.24 : 0,
    jn = (((1 + e) * vn) / (1 + rn / I)) * soft;
  tmpV.addScaledVector(hitN, -vn);
  const vt = tmpV.length(),
    jt = vt > 1e-3 ? min(0.45 * jn, vt / (1 + hitC.lengthSq() / I)) / vt : 0;
  tmpJ.copy(hitN).multiplyScalar(-jn).addScaledVector(tmpV, -jt);
  w.v.add(tmpJ);
  w.w.addScaledVector(tmpAxis.crossVectors(hitC, tmpJ), 1 / I);
  w.rest = 0;
  const x = w.p.x + hitC.x,
    y = w.p.y + hitC.y,
    z = w.p.z + hitC.z;
  if (vn > (o.k == 'mueble' ? 1.5 : 4.5) && soft == 0.22) {
    if (o.k == 'mueble')
      toss(o.e, hitN.x * vn * 0.9 + w.v.x * 0.3, 2 + vn * 0.18, hitN.z * vn * 0.9 + w.v.z * 0.3);
    else topple(o, hitN.x, hitN.z, vn);
  }
  if (o.k == 'carro') shoveParked(o, (hitN.x * jn) / 0.62, (hitN.z * jn) / 0.62, x - o.x, z - o.z);
  if (vn > 2.5 && (w.hs || 0) <= w.t - 0.1) {
    w.hs = w.t;
    stats.mu = (stats.mu || 0) + 1;
    const g = soundFalloff(x, z);
    thump(o.k == 'carro' ? 420 : 220, min(1, vn * 0.07) * g, 0.5);
    if (vn > 5) thump(1500, min(0.5, vn * 0.03) * g, 0.3);
    game.shake = max(game.shake, min(0.8, vn * 0.03) * g);
    hitLocal.copy(hitC).applyQuaternion(hitQuat.copy(w.q).invert());
    addDent(a.car, hitLocal.x, hitLocal.y + 0.72, hitLocal.z, clamp(vn * 0.022, 0, 0.3));
    for (let i = 0; i < min(16, vn); i++)
      puff(
        x,
        y,
        z,
        tmpV.x * 0.4 + randRange(-5, 5),
        randRange(1, 6),
        tmpV.z * 0.4 + randRange(-5, 5),
        0.4,
        0.13,
        0,
        sparkColor,
        1,
        true,
      );
    if (o.k == 'edif' || o.k == 'tunel' || o.k == 'pilar') {
      dust(x, y, z, min(16, (4 + vn) | 0), [0.62, 0.57, 0.5], min(4, 1 + vn * 0.15));
      w.v.addScaledVector(hitN, 0);
      if (vn > 7) {
        movePos.set(x, y, z);
        shards(movePos, -hitN.x * vn * 0.3, 2, -hitN.z * vn * 0.3, 7, '#b9ab97', floorAt(w.i, a.d, x, z));
      }
      if (vn > 9 && o.k == 'edif' && !w.ed) {
        w.ed = 1;
        if (g > 0.15) popup('¡Contra el edificio!', 1.6);
      }
    }
    if (o.k == 'palma' || o.k == 'arbol')
      for (let i = 0; i < min(18, vn * 1.5); i++)
        puff(
          o.x + randRange(-2, 2),
          min(o.y1, o.y0 + 8) - randRange(0, 2),
          o.z + randRange(-2, 2),
          randRange(-1.5, 1.5),
          randRange(-1, 1),
          randRange(-1.5, 1.5),
          randRange(1.5, 2.6),
          0.22,
          0,
          [0.2, 0.34, 0.12],
          0.95,
        );
  }
}
/* conos y tanques en la vía: cualquier carro los saca volando */

export function stepProps(dt) {
  for (const p of props) {
    const g = deltaS(p.s - player.s);
    if (g < -60) {
      if (p.b && g < -240) {
        setInstance(p.e, p.e.m);
        movedProps.delete(p.b);
        p.e.b = p.b = null;
      }
      continue;
    }
    if (g > 260) continue;
    const b = p.b,
      x = b ? b.p.x : p.x,
      z = b ? b.p.z : p.z,
      y = b ? b.p.y - p.y : 0;
    if (y > 1.5) continue;
    const hit = (o, A) => {
      let dx = x - A.x,
        dz = z - A.z;
      if (p.len && !b) {
        /* objeto largo y acostado: cuenta el punto del tronco más cercano al carro */
        const ax = cos(p.a),
          az = -sin(p.a),
          t = clamp(-(dx * ax + dz * az), -p.len, p.len);
        dx += ax * t;
        dz += az * t;
      }
      if (dx * dx + dz * dz > 9 || A.y0 > y + p.h2 || A.y1 < y) return;
      const q = shapeOf(o.car),
        lz = dx * A.fx + dz * A.fz,
        lx = dz * A.fx - dx * A.fz,
        r = p.r;
      if (abs(lx) > q.W + r || lz > q.f + r || lz < q.r - r) return;
      const vx = A.vx,
        vz = A.vz,
        v = hypot(vx, vz);
      if (v < 1.2 && !b) return;
      const pf = q.f + r - lz,
        ps = q.W + r - abs(lx),
        ox = pf < ps ? A.fx : -A.fz * sign(lx),
        oz = pf < ps ? A.fz : A.fx * sign(lx),
        k = randRange(0.95, 1.25);
      if (b && b.on && b.v.x * vx + b.v.z * vz > v * v * 0.9) return;
      p.b = toss(
        p.e,
        vx * k * (pf < ps ? 1 : 0.6) + ox * v * 0.2 + randRange(-1, 1),
        min(7.5, 1.2 + v * p.up),
        vz * k * (pf < ps ? 1 : 0.6) + oz * v * 0.2 + randRange(-1, 1),
      );
      p.b.p.y = max(p.b.p.y, p.y + p.h2 / 2 + 0.05);
      p.b.i = null;
      if (o === player) {
        const m = p.m;
        player.vx *= 1 - m;
        player.vz *= 1 - m;
        thump(p.k == 'cono' ? 900 : 380, min(0.7, 0.15 + v * 0.012), 0.18);
        if (p.k != 'cono') game.shake = max(game.shake, 0.22);
        stats.pr = (stats.pr || 0) + 1;
        if (game.state == 'run') {
          game.score += 15;
        }
        if (p.k == 'tanque')
          for (let i = 0; i < 8; i++)
            puff(
              x,
              player.y + 0.5,
              z,
              vx * 0.5 + randRange(-4, 4),
              randRange(1, 4),
              vz * 0.5 + randRange(-4, 4),
              0.6,
              0.12,
              0,
              [0.75, 0.5, 0.2],
              0.9,
            );
      } else {
        o.v *= 1 - p.m;
        thump(700, 0.2 * soundFalloff(x, z), 0.15);
      }
    };
    if (abs(g) < 6) hit(player, playerBody(bodyTmpA));
    for (const a of game.agents)
      if (!(a.inv > 0) && abs(deltaS(p.s - a.s)) < 5 && abs((b ? p.d : p.d) - a.d) < 5)
        hit(a, agentBody(bodyTmpB, a));
  }
}
