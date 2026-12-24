import * as THREE from 'three';
import { game } from '../core/game.js';
import {
  $,
  abs,
  calm,
  clamp,
  color3,
  cos,
  exp,
  floor,
  hypot,
  lerp,
  max,
  min,
  randRange,
  rnd,
  sign,
  sin,
  store,
  vec3,
} from '../core/util.js';
import { cam, scene } from '../render/renderer.js';
import { H, W } from '../render/post.js';
import { STEP, atA, deltaS, trackPoints, wrapIndex, wrapS } from '../world/track.js';
import { matrix4 } from '../world/geometry.js';
import { projectCut, roadAt, roadFrame } from '../world/shortcut.js';
import { puff } from '../fx/particles.js';
import { audioCtx, beep, synth, thump } from '../audio/audio.js';
import { player } from '../game/state.js';
import { smokeColor } from '../game/ambience.js';
import { bigMessage, popup } from '../game/session.js';
import { backIn, chargeNitro, onTakedown } from '../ai/rivals.js';
import { contact, corners, crunch } from './collisions.js';
import { floorAt, hitWorld, soundFalloff } from './world.js';
import { addDent, bankDrift, cleanPaint, damagePlayer, impact, sparkColor, sparks } from './player.js';
import { radioLine } from '../story/story.js';
import { camLook, camPos } from '../render/camera.js';
import { firstBlock, insideSomething, placeAhead, roomAt } from '../render/cameraGuard.js';

/* pedazos que saltan */
const DEBRIS = 70,
  debrisMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.4 }),
    DEBRIS,
  ),
  debris = [];
debrisMesh.frustumCulled = false;
debrisMesh.castShadow = true;
scene.add(debrisMesh);
for (let i = 0; i < DEBRIS; i++) {
  debris.push({
    l: 0,
    p: vec3(0, -99, 0),
    v: vec3(0, 0, 0),
    r: randRange(0, 6),
    w: randRange(-14, 14),
    s: vec3(1, 1, 1),
    y: 0,
  });
  debrisMesh.setColorAt(i, color3('#222'));
  debrisMesh.setMatrixAt(i, matrix4(0, -99, 0));
}
let debrisIndex = 0;
export function shards(p, vx, vy, vz, n, col, y) {
  for (let i = 0; i < n; i++) {
    const k = (debrisIndex = (debrisIndex + 1) % DEBRIS),
      e = debris[k];
    e.l = randRange(3, 5);
    e.p.copy(p);
    e.v.set(
      vx * randRange(0.4, 1.15) + randRange(-6, 6),
      vy + randRange(1, 8),
      vz * randRange(0.4, 1.15) + randRange(-6, 6),
    );
    e.s.set(randRange(0.06, 0.5), randRange(0.03, 0.09), randRange(0.06, 0.34));
    e.y = y;
    debrisMesh.setColorAt(k, color3(i % 3 == 0 ? col : i % 3 == 1 ? '#16191b' : '#b9c4c8'));
  }
  debrisMesh.instanceColor.needsUpdate = true;
}
const dM = new THREE.Matrix4(),
  dQ = new THREE.Quaternion(),
  dE = new THREE.Euler();
export function stepDebris(dt) {
  let any = false;
  for (let i = 0; i < DEBRIS; i++) {
    const e = debris[i];
    if (e.l <= 0) continue;
    any = true;
    e.l -= dt;
    e.v.y -= 14 * dt;
    e.p.addScaledVector(e.v, dt);
    if (e.p.y < e.y + 0.05 && e.v.y < 0) {
      e.p.y = e.y + 0.05;
      e.v.y *= -0.35;
      e.v.x *= 0.7;
      e.v.z *= 0.7;
      e.w *= 0.6;
    }
    e.r += e.w * dt;
    if (e.l <= 0) e.p.y = -99;
    dQ.setFromEuler(dE.set(e.r, e.r * 0.7, e.r * 1.3));
    debrisMesh.setMatrixAt(i, dM.compose(e.p, dQ, e.s));
  }
  if (any) debrisMesh.instanceMatrix.needsUpdate = true;
}
/* vuelco: cuerpo rígido con impactos en las esquinas de la carrocería */

export const tmpR = vec3(0, 0, 0),
  tmpV = vec3(0, 0, 0),
  tmpJ = vec3(0, 0, 0),
  tmpAxis = vec3(0, 0, 0),
  tmpQuat = new THREE.Quaternion();
export let shot = { k: '', t: 0, T: 0, a: null, side: 1, cool: 0 };
game.timeScale = 1;
game.wreckCount = 0;
game.nextCopAt = 0;
game.lastTakedownAt = -99;
game.panicTime = 0;
game.panicCooldown = 0;
game.freeTime = 0;
game.anchorProgress = 0;
game.anchorTime = 0;
game.crashCamOn = store.get('camara', true);
game.over = false;
export function wreck(a, vx, vz, hit, mine) {
  if (a.w) return;
  const o = roadAt(a.cut, a.s, a.d, atA),
    tx = sin(o.h),
    tz = cos(o.h),
    rx = -tz,
    rz = tx,
    s = sign(a.d - player.d || 1),
    cop = a.type == 'cop' || a.type == 'block',
    side = a.type == 'block';
  a.t0 = a.type;
  if (a.type != 'rival') a.type = 'wreck';
  a.boost = false;
  a.slam = a.at = 0;
  a.hit = 0;
  const k = clamp((hit - 12) / 24, 0.4, 1.4);
  a.w = {
    i: o.i,
    ci: o.ci,
    t: 0,
    rest: 0,
    snd: 0,
    cop,
    p: vec3(o.x, o.y + (a.hy || 0) + 0.72, o.z),
    v: vec3(
      vx + rx * s * randRange(2, 5) * k,
      1.6 + (a.t0 == 'rival' || (mine && cop) ? 4.4 : 3) * k,
      vz + rz * s * randRange(2, 5) * k,
    ),
    q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, o.h + a.yaw, 0)),
    w: (() => {
      const m = side ? randRange(5, 6.5) : randRange(0.8, 2),
        n = side ? randRange(-1.5, 1.5) : s * randRange(4.2, 5.6),
        y = side ? randRange(-1, 1) : s * randRange(2.5, 4.5),
        j = 0.5 + 0.5 * k;
      return vec3((rx * m + tx * n) * j, y, (rz * m + tz * n) * j);
    })(),
  };
  a.car.sh.visible = false;
  a.car.paint.U.uDmg.value = 1;
  for (let i = 0; i < 26; i++)
    puff(
      a.w.p.x + randRange(-0.8, 0.8),
      a.w.p.y + randRange(-0.2, 0.6),
      a.w.p.z + randRange(-0.8, 0.8),
      vx * randRange(0.5, 1.1) + randRange(-5, 5),
      randRange(1, 7),
      vz * randRange(0.5, 1.1) + randRange(-5, 5),
      randRange(0.6, 1.3),
      randRange(0.03, 0.08),
      0,
      [0.9, 1.05, 1.1],
      0.9,
      true,
    );
  shards(a.w.p, vx, 2, vz, cop ? 22 : 15, '#' + a.car.paint.color.getHexString(), o.y);
  for (let i = 0; i < 22; i++)
    puff(
      a.w.p.x,
      a.w.p.y,
      a.w.p.z,
      vx * 0.7 + randRange(-8, 8),
      randRange(1, 9),
      vz * 0.7 + randRange(-8, 8),
      randRange(0.3, 0.8),
      0.14,
      0,
      sparkColor,
      1,
      true,
    );
  thump(180, 1, 0.9);
  thump(900, 0.5, 0.4);
  if (cop) {
    game.nextCopAt = game.raceTime + (game.mode == 'chase' ? 6.5 - game.heat * 0.5 : 14);
    game.busted = 0;
    if (mine) {
      game.wreckCount++;
      game.score += 1500 * game.heat;
      chargeNitro(40, '¡Volcada!', true);
      game.lastTakedownAt = game.time;
    }
  } else if (mine && a.t0 == 'car') {
    game.score += 150;
    chargeNitro(20, '¡Al aire!');
  }
}
const cutHere = {};
export function stepWreck(a, dt) {
  const w = a.w;
  w.t += dt;
  w.snd -= dt;
  w.v.y -= 12.6 * dt;
  w.p.addScaledVector(w.v, dt);
  const l = w.w.length();
  if (l > 1e-4)
    w.q.premultiply(tmpQuat.setFromAxisAngle(tmpAxis.copy(w.w).divideScalar(l), l * dt)).normalize();
  let b = 1e9,
    k = w.i;
  for (let j = -8; j <= 8; j++) {
    const i = wrapIndex(w.i + j),
      d = (trackPoints[i].x - w.p.x) ** 2 + (trackPoints[i].z - w.p.z) ** 2;
    if (d < b) {
      b = d;
      k = i;
    }
  }
  if (a.cut) {
    projectCut(w.p.x, w.p.z, w.ci, cutHere);
    w.ci = cutHere.ci;
    k = floor(cutHere.s / STEP);
  }
  w.i = k;
  const f0 = roadFrame(a.cut, k, w.ci),
    half = f0.half,
    nx = -f0.tz,
    nz = f0.tx,
    al = (w.p.x - f0.x) * f0.tx + (w.p.z - f0.z) * f0.tz,
    os = a.s;
  a.s = a.cut ? cutHere.s : wrapS(k * STEP + al);
  a.prog += deltaS(a.s - os);
  a.d = (w.p.x - f0.x) * nx + (w.p.z - f0.z) * nz;
  a.v = w.v.x * f0.tx + w.v.z * f0.tz;
  const ry = f0.y + f0.slope * al,
    out = abs(a.d) > half + 0.65;
  if (out) {
    if ((w.gn = (w.gn || 0) + 1) % 3 == 1 || w.gy == null) {
      w.gy = floorAt(k, a.d, w.p.x, w.p.z);
      w.gx = floorAt(k, a.d, w.p.x + 1, w.p.z) - w.gy;
      w.gz = floorAt(k, a.d, w.p.x, w.p.z + 1) - w.gy;
    }
  }
  const gy = out ? w.gy : ry;
  /* el muro lo devuelve a la vía si viene bajito; si viene alto, vuela por encima */
  if (!out && abs(a.d) > half - 2.7 && w.p.y < ry + 1.5) {
    const s = sign(a.d);
    let e = 0;
    for (const c of a.car.hc || (a.car.hc = corners(a.car))) {
      tmpR.copy(c).applyQuaternion(w.q);
      if (w.p.y + tmpR.y < ry + 1) e = max(e, (tmpR.x * nx + tmpR.z * nz) * s);
    }
    const pen = abs(a.d) + e - half,
      vn = (w.v.x * nx + w.v.z * nz) * s;
    if (pen > 0) {
      const k = min(pen, 0.25);
      w.p.x -= nx * s * k;
      w.p.z -= nz * s * k;
    }
    if (vn > 0 && pen > 0) {
      w.v.x -= nx * s * vn * 1.45;
      w.v.z -= nz * s * vn * 1.45;
      w.w.y += randRange(-2, 2);
      w.v.y += min(3, vn * 0.25);
      if (vn > 3)
        for (let i = 0; i < 8; i++)
          puff(
            w.p.x + nx * s,
            w.p.y,
            w.p.z + nz * s,
            w.v.x * 0.6 + randRange(-4, 4),
            randRange(1, 6),
            w.v.z * 0.6 + randRange(-4, 4),
            0.4,
            0.13,
            0,
            sparkColor,
            1,
            true,
          );
    }
  }
  hitWorld(a, w);
  let deep = 0,
    hitV = 0;
  for (const c of a.car.hc || (a.car.hc = corners(a.car))) {
    tmpR.copy(c).applyQuaternion(w.q);
    const y = w.p.y + tmpR.y - gy;
    if (y >= 0) continue;
    deep = max(deep, -y);
    tmpV.crossVectors(w.w, tmpR).add(w.v);
    if (tmpV.y >= 0) continue;
    if (-tmpV.y > 3.4 && w.t > 0.08)
      addDent(a.car, c.x, c.y + 0.62, c.z, clamp((-tmpV.y - 2) * 0.03, 0, 0.3));
    hitV = max(hitV, -tmpV.y);
    const I = 1.9,
      rn = tmpR.x * tmpR.x + tmpR.z * tmpR.z,
      jn = (-(1 + (tmpV.y < -2 ? 0.32 : 0)) * tmpV.y) / (1 + rn / I),
      vt = hypot(tmpV.x, tmpV.z),
      jt = vt > 1e-3 ? min((w.t < 1.3 ? 1.05 : 0.62) * jn, vt / (1 + tmpR.lengthSq() / I)) / vt : 0;
    tmpJ.set(-tmpV.x * jt, jn, -tmpV.z * jt);
    w.v.add(tmpJ);
    w.w.addScaledVector(tmpAxis.crossVectors(tmpR, tmpJ), 1 / I);
  }
  if (deep > 0) {
    if (out) {
      w.v.x -= clamp(w.gx, -1.2, 1.2) * 9 * dt;
      w.v.z -= clamp(w.gz, -1.2, 1.2) * 9 * dt;
    }
    w.p.y += deep * 0.6;
    const f = exp(-1.1 * dt);
    w.w.multiplyScalar(exp(-2.6 * dt));
    w.v.x *= f;
    w.v.z *= f;
    if (w.v.lengthSq() < 0.6 && w.w.lengthSq() < 0.5) w.rest += dt;
    if (hitV > 2.5 && w.snd <= 0) {
      w.snd = 0.14;
      thump(260, min(0.8, hitV * 0.1), 0.35);
      for (let i = 0; i < 7; i++)
        puff(
          w.p.x + randRange(-1, 1),
          gy + 0.15,
          w.p.z + randRange(-1, 1),
          w.v.x * 0.7 + randRange(-4, 4),
          randRange(1, 5),
          w.v.z * 0.7 + randRange(-4, 4),
          0.45,
          0.12,
          0,
          sparkColor,
          1,
          true,
        );
      if (hitV > 4) shards(w.p, w.v.x, 1, w.v.z, 4, '#' + a.car.paint.color.getHexString(), gy);
    }
  }
  /* si se va al mar, salpica y se hunde */
  if (w.p.y < 0.1) {
    if (!w.sea) {
      w.sea = 1;
      thump(300, 0.9 * soundFalloff(w.p.x, w.p.z), 0.8);
      for (let i = 0; i < 40; i++)
        puff(
          w.p.x + randRange(-1.5, 1.5),
          0.3,
          w.p.z + randRange(-1.5, 1.5),
          randRange(-4, 4),
          randRange(4, 12),
          randRange(-4, 4),
          randRange(0.8, 1.8),
          0.5,
          2.4,
          [0.85, 0.92, 0.94],
          0.6,
        );
      popup('¡Al agua!', 1.8);
    }
    const f = exp(-2.6 * dt);
    w.v.multiplyScalar(f);
    w.w.multiplyScalar(f);
    w.v.y = max(w.v.y, -1.6);
  }
  if (w.w.length() > 15) w.w.setLength(15);
  if (deep > 0 && hypot(w.v.x, w.v.z) > 7 && rnd() < 0.5)
    puff(
      w.p.x + randRange(-1, 1),
      gy + 0.2,
      w.p.z + randRange(-1, 1),
      w.v.x * 0.35 + randRange(-1, 1),
      randRange(0.5, 1.6),
      w.v.z * 0.35 + randRange(-1, 1),
      randRange(0.8, 1.4),
      0.9,
      3.2,
      smokeColor,
      0.26,
    );
  if (rnd() < 0.22)
    puff(
      w.p.x + randRange(-0.6, 0.6),
      w.p.y + 0.4,
      w.p.z + randRange(-0.6, 0.6),
      w.v.x * 0.3,
      randRange(1, 2.4),
      w.v.z * 0.3,
      randRange(1, 1.8),
      0.8,
      1.8,
      [0.16, 0.16, 0.17],
      0.3,
    );
}
export function cleanWrecks() {
  for (const a of [...game.agents]) {
    if (!a.w) continue;
    if (a.t0 == 'rival') {
      if (shot.a !== a && a.w.t > 3.6) backIn(a);
      continue;
    }
    const g = deltaS(a.s - player.s);
    if (shot.a !== a && (g < -90 || g > 500 || a.w.t > 16)) {
      a.w = null;
      a.car.sh.visible = true;
      cleanPaint(a.car);
      a.hy = a.vy = 0;
      a.air = false;
      if (a.t0 == 'car') {
        a.type = 'car';
        a.s = wrapS(player.s + randRange(480, 850));
        a.d = a.td = [-6.6, -2.3, 2.3, 6.6][(rnd() * 4) | 0];
        a.v0 = a.v = randRange(17, 24);
        a.yaw = a.vl = a.sp = 0;
        a.last = 0;
      } else {
        scene.remove(a.car.g);
        game.agents.splice(game.agents.indexOf(a), 1);
      }
    }
  }
}
/* al golpear: decide si hay vuelco y si merece cámara */
export function smash(a, A, B, rel, vt, lat) {
  const cop = a.type == 'cop' || a.type == 'block',
    car = a.type == 'car',
    riv = a.type == 'rival';
  if (
    (!cop && !car && !riv) ||
    (rel < (a.type == 'block' ? 20 : cop ? 21 : riv ? 19 : 29) * (1 - 0.05 * (player.gear?.cha || 0)) && !lat)
  )
    return false;
  const f = 0.62,
    x = lerp(B.vx, player.vx, f),
    z = lerp(B.vz, player.vz, f),
    off = clamp(((contact.z - B.z) * contact.nx - (contact.x - B.x) * contact.nz) * 1.6, -2, 2);
  crunch(A, B, max(rel, lat ? 26 : 0));
  wreck(a, x, z, rel + (player.boost ? 6 : 0), true);
  a.w.w.y += off * min(2, rel * 0.06);
  a.w.ig = true;
  player.wr += clamp(
    -((contact.z - A.z) * contact.nx - (contact.x - A.x) * contact.nz) * rel * 0.016,
    -0.9,
    0.9,
  );
  const sp = hypot(player.vx, player.vz),
    keep = max(vt * 0.6, vt - rel * 0.34);
  if (sp > 1) {
    player.vx *= keep / sp;
    player.vz *= keep / sp;
  }
  damagePlayer(0.2);
  game.shake = 1.2;
  bankDrift(false);
  if (cop || riv || shot.cool <= 0) startShot('hit', a);
  if (riv) onTakedown(a);
  bigMessage(
    riv
      ? '¡Sacaste a ' + a.name + '!'
      : cop
        ? game.wreckCount > 1
          ? '¡' + game.wreckCount + ' patrullas fuera!'
          : '¡Patrulla fuera!'
        : '¡Al aire!',
    1.6,
  );
  if (cop && game.subtitleTime <= 0 && shotN++ % 2 == 0)
    radioLine(
      ...[
        ['rosario', '¡Esa patrulla era nueva!'],
        ['pipo', 'Tranquilos, el oficial salió caminando y bien bravo.'],
        ['rosario', '¿Quién le dio licencia a ese?'],
        ['mireya', 'Eso no se arregla con masilla.'],
      ][(shotN >> 1) % 4],
    );
  return true;
}
let shotN = 0;
export function startShot(k, a) {
  if (!game.crashCamOn || calm || game.state != 'run' || shot.k == 'hit') return;
  shot = {
    k,
    t: 0,
    /* el salto a la autopista: un respiro en cámara lenta y de vuelta atrás del carro, para apuntar la caída */
    T: k == 'hit' ? 3.5 : player.leap ? 1.7 : 2.1,
    a,
    side: sign((k == 'hit' ? a.d - player.d : -player.d) || 1),
    cool: k == 'hit' ? 6 : 4,
    cut: true,
  };
  $('hud').classList.add('lento');
  if (synth) {
    const o = beep(160, 1.1, 0.5, audioCtx.currentTime, 'sine');
    o && o.frequency.exponentialRampToValueAtTime(38, audioCtx.currentTime + 1);
  }
}
export function endShot() {
  if (!shot.k) return;
  shot.k = '';
  shot.a = null;
  game.cameraReset = true;
  game.cullTick = -1;
  $('hud').classList.remove('lento');
}
/* reloj de la acción, en tiempo real */
export function updateTimeScale(dt) {
  shot.cool -= dt;
  game.panicCooldown -= dt;
  let t = 1;
  if (shot.k) {
    shot.t += dt;
    const e = shot.t;
    if (
      game.state != 'run' ||
      e > shot.T ||
      (shot.k == 'salto' && !player.air && e > 0.35) ||
      (shot.k == 'trompo' && player.so <= 0)
    )
      endShot();
    else
      t =
        shot.k == 'hit'
          ? e < 0.08
            ? 0.6
            : e < 0.75
              ? 0.11
              : e < 2.5
                ? 0.42
                : lerp(0.42, 0.95, (e - 2.5) / 1)
          : player.leap
            ? 0.42
            : 0.3;
  }
  if (!shot.k && game.state == 'run' && game.mode == 'chase' && !game.autopilot) {
    if (game.busted > 0.42 && game.panicCooldown <= 0) {
      game.panicTime = 1.9;
      game.panicCooldown = 11;
      bigMessage('¡Sal de ahí!', 1);
      beep(60, 0.5, 0.6, audioCtx?.currentTime, 'sine');
    }
    if (game.panicTime > 0) {
      game.panicTime -= dt;
      t = 0.45;
      if (game.busted < 0.1) game.panicTime = 0;
    }
  } else game.panicTime = 0;
  /* al pegar contra el piso el mundo se frena un instante: eso es lo que da peso */
  if (game.hitstop > 0) {
    game.hitstop -= dt;
    t = min(t, 0.12);
  }
  game.timeScale = t < game.timeScale ? t : min(t, game.timeScale + dt * 4);
  return game.timeScale;
}
/* ---------- Tomas de acción ---------- */
/* cada toma es [metros adelante, metros al lado, altura]. Van en orden de preferencia: se usa la primera que
   no esté metida en nada y desde donde se vea al protagonista. `lado` es 1 o -1 */
const near = (t) => [
    [2.2 + t * 1.4, 5.4, 0.95],
    [2.2 + t * 1.4, -5.4, 0.95],
    [-3.4, 5.2, 1.5],
    [-3.4, -5.2, 1.5],
    [3.2, 3.6, 3],
    [3.2, -3.6, 3],
    [-6.5, 0, 3.4],
  ],
  far = (e) => [
    [lerp(15, 8.5, e), 3.2, 1.5],
    [lerp(15, 8.5, e), -3.2, 1.5],
    [lerp(9, 6.5, e), 3.6, 2.7],
    [lerp(9, 6.5, e), -3.6, 2.7],
    [lerp(-9, -7, e), 3, 2.6],
    [lerp(-9, -7, e), -3, 2.6],
    [-6.5, 0, 4],
  ],
  jump = (e) => [
    [lerp(9, 5.5, e), 4.2, 0.75],
    [lerp(9, 5.5, e), -4.2, 0.75],
    [lerp(11, 8, e), 2.4, 2.4],
    [lerp(11, 8, e), -2.4, 2.4],
    [lerp(-8, -6.5, e), 3, 1.9],
    [lerp(-8, -6.5, e), -3, 1.9],
    [-6.5, 0, 3.2],
  ];
const subject = vec3(0, 0, 0),
  ideal = vec3(0, 0, 0),
  tryPos = vec3(0, 0, 0);
const OVER_CARS = 2.7; // altura a la que un carro pasa por debajo sin tocar la cámara
/*
 * Pone en `ideal` dónde va la cámara y dice si hay que cortar. Una toma dura todo lo que pueda: si viene un
 * carro, primero sube para que pase por debajo; si algo tapa la vista, aguanta un momento por si solo cruza;
 * y si no hay más remedio, corta a la toma que más rato vaya a estar libre.
 */
function frameShot(s, who, list, side, lift, skip, dt) {
  const at = (n, out, up = 0) => {
      const [f, lat, h] = list[n];
      placeAhead(who, f, who.d + side * lat, max(h + lift, up), out);
      return out;
    },
    sees = (p) => firstBlock(subject, p, skip, !!who.cut, who.i) == Infinity,
    /* cuánto aguanta libre: de 0 (ya está tapada) a 4 */
    score = (n) => {
      at(n, tryPos, s.high);
      if (!roomAt(tryPos) || !sees(tryPos)) return 0;
      return 1 + roomAt(tryPos, 0.3) + roomAt(tryPos, 0.7) + roomAt(tryPos, 1.1);
    };
  s.held = (s.held ?? 9) + dt;
  let pick = s.take;
  if (pick == null) s.high = 0;
  else {
    at(pick, ideal, s.high);
    let room = roomAt(ideal);
    if (!room && !s.high) {
      at(pick, ideal, OVER_CARS);
      if ((room = roomAt(ideal))) s.high = OVER_CARS;
      else at(pick, ideal);
    }
    s.hidden = sees(ideal) ? 0 : (s.hidden || 0) + dt;
    if (room && s.hidden < 0.3) return false;
    if (room && s.held < 0.6) return false;
  }
  let best = 0;
  for (let n = 0; n < list.length; n++) {
    const q = score(n);
    if (q > best) {
      best = q;
      pick = n;
    }
    if (q == 4) break;
  }
  if (best) {
    at(pick, ideal, s.high);
    s.take = pick;
    s.held = s.hidden = 0;
    return true;
  }
  /* todo tapado: se acerca al protagonista hasta quedar delante del estorbo */
  at(pick ?? 0, ideal);
  const m = firstBlock(subject, ideal, skip, !!who.cut, who.i);
  if (m < Infinity)
    ideal
      .sub(subject)
      .setLength(max(2.6, m - 0.7))
      .add(subject);
  return !roomAt(camPos);
}
export function crashCamera(dt) {
  const s = shot,
    hit = s.k == 'hit',
    car = player.car.g.position,
    /* el que salta del canal se filma desde la autopista, viéndolo venir */
    me = { s: player.s, d: player.leap ? -1 : player.d, cut: player.cut, i: player.i },
    w = hit ? s.a.w : null,
    its = hit && { s: s.a.s, d: s.a.d, cut: s.a.cut, i: w.i },
    skip = hit ? [player, s.a] : [player],
    shiver = (q) => randRange(-q, q);
  player.car.g.visible = true;
  if (hit && s.t < 0.75) {
    /* el golpe, de cerca: los dos carros en cuadro */
    subject.set((w.p.x + car.x) / 2, car.y + 0.65, (w.p.z + car.z) / 2);
    const mid = { ...me, s: player.s + deltaS(s.a.s - player.s) / 2, d: (s.a.d + player.d) / 2 };
    frameShot(s, mid, near(s.t), mid.d > 0 ? -1 : 1, 0, skip, dt);
    cam.position.set(ideal.x + shiver(0.03), ideal.y + shiver(0.03), ideal.z + shiver(0.03));
    cam.up.set(0, 1, 0);
    cam.fov = 46 * (W < H ? 1.35 : 1);
    cam.lookAt(subject);
    cam.updateProjectionMatrix();
    s.cut = true;
    s.far = false;
    return;
  }
  if (hit && !s.far) {
    s.far = true;
    s.take = null;
  }
  const p = hit ? w.p : car,
    who = hit ? its : me,
    f0 = roadFrame(who.cut, who.i, hit ? w.ci : player.ci),
    nx = -f0.tz,
    nz = f0.tx,
    fy = f0.y,
    e = hit ? (s.t - 0.75) / (s.T - 0.75) : s.t / s.T,
    rise = hit ? max(0, p.y - fy - 1) * 0.35 : 0;
  subject.set(p.x, p.y + (hit ? 0 : 0.7), p.z);
  const changed = frameShot(s, who, hit ? far(e) : jump(e), s.side, rise, skip, dt);
  /* se mueve suave dentro de una toma; entre tomas corta, para no cruzar por dentro de lo que estorbaba */
  if (s.cut || changed) camPos.copy(ideal);
  else {
    camPos.lerp(ideal, 1 - exp(-(hit ? 5 : 9) * dt));
    if (insideSomething(camPos)) camPos.copy(ideal);
  }
  s.cut = false;
  const m = hit ? 0.16 : 0;
  camLook.set(lerp(p.x, car.x, m), lerp(p.y, car.y + 0.6, m) + (hit ? 0 : 0.5), lerp(p.z, car.z, m));
  const q = game.shake * 0.12;
  cam.position.set(camPos.x + shiver(q), camPos.y + shiver(q), camPos.z + shiver(q));
  cam.up.set(nx * 0.05 * s.side, 1, nz * 0.05 * s.side);
  /* el que viene volando desde el canal está lejos: se acerca con el lente */
  const lens =
    player.leap && !hit ? clamp((50 * 11) / cam.position.distanceTo(p), 17, 50) : hit ? lerp(52, 40, e) : 50;
  cam.fov = lens * (W < H ? 1.35 : 1);
  cam.lookAt(camLook);
  cam.updateProjectionMatrix();
}
export function land() {
  /* en el atajo un metro de `s` no es un metro de camino: se mide el salto por el aire */
  const m = player.cut ? hypot(player.x - player.jx, player.z - player.jz) : deltaS(player.s - player.js),
    v = min(1, abs(player.vy) * 0.09);
  impact(abs(player.vy) / 19 + (player.cut ? 0.25 : 0));
  player.vy = 0;
  game.shake = max(game.shake, v);
  thump(240, v, 0.4);
  sparks(player.x, player.y, player.z, 16);
  for (let i = 0; i < 8; i++)
    puff(
      player.x + randRange(-1, 1),
      player.y + 0.2,
      player.z + randRange(-1, 1),
      player.vx * 0.2 + randRange(-3, 3),
      randRange(0.4, 1.2),
      player.vz * 0.2 + randRange(-3, 3),
      0.8,
      1,
      3,
      smokeColor,
      0.3,
    );
  if (m > 18) {
    game.score += m * 5;
    player.nitro = min(100, player.nitro + 22);
    popup('Salto de ' + Math.round(m) + ' metros', 2);
  }
}
