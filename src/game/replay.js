import * as THREE from 'three';
import { game } from '../core/game.js';
import { $, PI, abs, calm, clamp, cos, lerp, max, min, randRange, sin, vec3 } from '../core/util.js';
import { ROAD_HALF } from '../config/data.js';
import { cam } from '../render/renderer.js';
import { H, W, outputPass } from '../render/post.js';
import { atA, atB, deltaS, trackAt, trackLength } from '../world/track.js';
import { spinWheels } from '../cars/model.js';
import { stepParts } from '../fx/particles.js';
import { beep, thump } from '../audio/audio.js';
import { flames, player } from './state.js';
import { currentRank } from './rules.js';
import { cull, followWorld } from './loop.js';

/* ---------- Repetición de la llegada ---------- */
game.replayFrames = [];
game.pendingFinish = null;
game.endTime = 0;
let finishTime = 0;
game.replay = null;
const replayQuat = new THREE.Quaternion(),
  replayVec = vec3(0, 0, 0);
export const canReplay = () => game.mode == 'race' && game.crashCamOn && !calm;
export function afterReplay(f, ms) {
  if (canReplay()) {
    game.pendingFinish = f;
    game.endTime = 0;
    finishTime = game.time;
  } else setTimeout(f, ms);
}
export function recordReplay() {
  if (
    game.mode != 'race' ||
    (game.state != 'run' && game.state != 'end') ||
    player.prog < game.lapCount * trackLength - 620
  )
    return;
  const l = game.replayFrames.at(-1);
  if (l && game.time - l.t < 0.012) return;
  const cs = [player.car, ...game.agents.filter((a) => abs(deltaS(a.s - player.s)) < 140).map((a) => a.car)];
  game.replayFrames.push({
    t: game.time,
    v: player.vf,
    b: player.boost,
    k: player.brk,
    st: player.st,
    q: cs.map((c) => {
      const p = c.g.position,
        r = c.g.quaternion;
      return [c, p.x, p.y, p.z, r.x, r.y, r.z, r.w];
    }),
  });
  while (game.replayFrames.length && game.time - game.replayFrames[0].t > 6) game.replayFrames.shift();
}
export function startReplay() {
  const a = game.replayFrames[0],
    z = game.replayFrames.at(-1);
  if (game.replayFrames.length < 30 || finishTime - a.t < 1.2) {
    endReplay();
    return;
  }
  game.state = 'replay';
  game.replay = {
    t: max(a.t, finishTime - 3.2),
    z: min(z.t, finishTime + 0.22),
    i: 0,
    fr: 0,
    hold: 0,
    cut: -1,
  };
  $('hud').classList.add('lento', 'rep');
  $('sub').hidden = true;
  $('msg').textContent = '';
  $('pop').textContent = 'Repetición';
  game.popupTime = 9;
}
export function endReplay() {
  game.replay = null;
  game.state = 'end';
  game.cameraReset = true;
  $('hud').classList.remove('lento', 'rep');
  $('pop').textContent = $('msg').textContent = '';
  const f = game.pendingFinish;
  game.pendingFinish = null;
  game.replayFrames = [];
  if (f) f();
}
export function stepReplay(dt) {
  const r = game.replay,
    u = r.t - finishTime;
  let k = u < -1.5 ? 1 : u < -0.3 ? lerp(1, 0.28, (u + 1.5) / 1.2) : u < 0.1 ? 0.11 : 0.3;
  if (!r.fr && u >= 0) {
    r.fr = 1;
    r.hold = 1.15;
    $('flash').style.transition = 'none';
    $('flash').style.opacity = 0.85;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        $('flash').style.transition = 'opacity .5s';
        $('flash').style.opacity = 0;
      }),
    );
    beep(1400, 0.05, 0.3);
    thump(3000, 0.4, 0.08);
    const T = [
        { n: '', t: game.raceTime },
        ...game.agents.filter((a) => a.type == 'rival').map((a) => ({ n: a.name, t: a.est })),
      ]
        .filter((x) => x.n)
        .sort((a, b) => abs(a.t - game.raceTime) - abs(b.t - game.raceTime))[0],
      d = T ? T.t - game.raceTime : 0;
    $('msg').textContent = currentRank() + 'º';
    $('pop').textContent = T
      ? abs(d) < 1
        ? abs(d).toFixed(2) + ' s ' + (d > 0 ? 'delante de ' : 'detrás de ') + T.n
        : 'Llegaste solo'
      : '';
    game.messageTime = game.popupTime = 9;
  }
  if (r.hold > 0) {
    r.hold -= dt;
    k = 0;
  }
  game.timeScale = k;
  r.t += dt * k;
  if (r.t >= r.z) {
    endReplay();
    return;
  }
  while (r.i < game.replayFrames.length - 2 && game.replayFrames[r.i + 1].t < r.t) r.i++;
  const A = game.replayFrames[r.i],
    B = game.replayFrames[r.i + 1],
    e = clamp((r.t - A.t) / max(1e-4, B.t - A.t), 0, 1),
    seen = new Set();
  for (const q of A.q) {
    const c = q[0],
      w = B.q.find((x) => x[0] === c) || q;
    seen.add(c);
    c.g.visible = true;
    c.g.position.set(lerp(q[1], w[1], e), lerp(q[2], w[2], e), lerp(q[3], w[3], e));
    c.g.quaternion.set(q[4], q[5], q[6], q[7]).slerp(replayQuat.set(w[4], w[5], w[6], w[7]), e);
    spinWheels(c, A.v, c === player.car ? -A.st * 0.4 : 0, dt * k);
  }
  for (const a of game.agents) if (!seen.has(a.car)) a.car.g.visible = false;
  flames.forEach((f) => {
    f.visible = A.b;
    f.scale.set(1, 1, randRange(0.9, 1.7));
  });
  player.car.brk(A.k);
  /* tres tomas: al lado, desde el muro y en la raya */
  const p = player.car.g.position,
    o = trackAt(0, 0, atA),
    lf = (o.x - p.x) * sin(o.h) + (o.z - p.z) * cos(o.h),
    cut = r.cut == 2 || lf < 7.5 ? 2 : lf < 62 ? 1 : 0;
  cam.clearViewOffset();
  cam.up.set(0, 1, 0);
  const tx = sin(o.h),
    tz = cos(o.h),
    nx = -tz,
    nz = tx;
  if (cut == 0) {
    const h = player.car.g.rotation.y,
      fx = sin(o.h),
      fz = cos(o.h),
      sd = player.d > 0 ? -1 : 1;
    cam.position.set(p.x + fx * 5.2 + nx * sd * 3.4, p.y + 0.7, p.z + fz * 5.2 + nz * sd * 3.4);
    cam.fov = 48;
    cam.lookAt(p.x, p.y + 0.6, p.z);
  } else if (cut == 1) {
    const q = trackAt(-16, (player.d > 0 ? -1 : 1) * (ROAD_HALF - 0.6), atB);
    cam.position.set(q.x, q.y + 0.75, q.z);
    cam.fov = clamp((2 * Math.atan(3.4 / max(4, cam.position.distanceTo(p))) * 180) / PI, 14, 62);
    cam.lookAt(p.x, p.y + 0.6, p.z);
  } else {
    const q = trackAt(3.2, (player.d > 0 ? -1 : 1) * (ROAD_HALF - 0.7), atB);
    cam.position.set(q.x, q.y + 1.05, q.z);
    cam.fov = 54;
    replayVec.set(o.x + nx * player.d * 0.6, o.y + 0.8, o.z + nz * player.d * 0.6);
    cam.lookAt(replayVec.x - tx * 1.2, replayVec.y, replayVec.z - tz * 1.2);
  }
  if (W < H) cam.fov = min(80, cam.fov * 1.35);
  cam.updateProjectionMatrix();
  if (cut != r.cut) {
    r.cut = cut;
    cull();
  }
  followWorld(dt, p, sin(o.h), cos(o.h), 0);
  stepParts(dt * k);
  outputPass.uniforms.s.value = 0;
  outputPass.uniforms.n.value = 0;
}
export function gaps() {
  if (game.mode != 'race' || game.state != 'run') return '';
  const R0 = game.agents.filter((a) => a.type == 'rival').map((a) => [a, a.prog - player.prog]),
    f = R0.filter((x) => x[1] > 0).sort((a, b) => a[1] - b[1])[0],
    b = R0.filter((x) => x[1] <= 0).sort((a, b) => b[1] - a[1])[0],
    s = (x) => (abs(x[1]) / max(25, player.vf)).toFixed(1) + ' s';
  return [f && '↑ ' + f[0].name + ' ' + s(f), b && '↓ ' + b[0].name + ' ' + s(b)].filter(Boolean);
}
