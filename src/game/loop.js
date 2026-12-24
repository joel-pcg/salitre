import { game } from '../core/game.js';
import {
  $,
  PI,
  abs,
  calm,
  clamp,
  cos,
  exp,
  floor,
  hypot,
  lerp,
  max,
  min,
  randRange,
  rnd,
  sin,
} from '../core/util.js';
import { AMBIENCES } from '../config/data.js';
import { cam, hemi, sea, seaUniforms, sky, sun, sunDir } from '../render/renderer.js';
import { H, outputPass, size } from '../render/post.js';
import { atA, deltaS } from '../world/track.js';
import { flowDepth, roadAt, roadFrame, surface } from '../world/shortcut.js';
import { rainTimeUniform, terrainUniforms } from '../world/ground.js';
import { chunks } from '../world/instances.js';
import { windUniform } from '../world/vegetation.js';
import { haloUniforms, roofed, splash, splashUniforms } from '../world/scenery.js';
import { CAR_SHAPES, poseCar, spinWheels } from '../cars/model.js';
import { showLanding } from '../fx/landing.js';
import { particleMat, puff, skid, skidLast, stepParts } from '../fx/particles.js';
import { band, beep, glideTo, synth, thump } from '../audio/audio.js';
import { RAMP_HEIGHT, RAMP_LEN } from '../world/ramps.js';
import { cleanWrecks, shot, stepDebris, tmpR, updateTimeScale } from '../physics/wrecks.js';
import { flames, headlight, isWet, player, settings } from './state.js';
import { draw } from '../render/draw.js';
import { garageAngle, garageOpen } from './garage.js';
import { probeAt, probeStep, rain, rainUniforms, smokeColor } from './ambience.js';
import { bigMessage } from './session.js';
import { input } from './input.js';
import { intro } from './intro.js';
import { recordReplay, startReplay, stepReplay } from './replay.js';
import { agentHeading, collideAgents, collidePlayer } from '../physics/collisions.js';
import { stepProps, stepWorld } from '../physics/world.js';
import { inMud, mudColor, onDirt, stepPlayer, waterColor } from '../physics/player.js';
import { stepAgent } from '../physics/agents.js';
import { bentFloor, settle } from '../physics/stance.js';
import { rules } from './rules.js';
import { stepCutscene } from '../story/story.js';
import { botIdle, botSay } from '../ai/autopilot.js';
import { camera } from '../render/camera.js';
import { hud } from '../ui/hud.js';

/* ---------- Bucle ---------- */
export let gear = 1,
  rpm = 0;
const GEARS = [0, 15, 27, 39, 51, 63, 99];
function sound(dt) {
  const v = abs(player.vf);
  let g = 1;
  while (g < 6 && v > GEARS[g]) g++;
  if (g != gear && game.state == 'run' && g > gear) {
    thump(300, 0.12, 0.1);
    if (v > 24) {
      thump(2600, 0.14, 0.2);
      backfire = 0.13;
    }
  }
  gear = g;
  const r = clamp(0.28 + (0.72 * (v - GEARS[g - 1] * 0.72)) / (GEARS[g] - GEARS[g - 1] * 0.72), 0.2, 1);
  rpm += (r - rpm) * min(1, dt * 12);
  if (!synth) return;
  const on = game.state != 'menu' && game.state != 'cine' && !game.paused && game.state != 'end' ? 1 : 0,
    f = (38 + rpm * 118) * lerp(0.5, 1, game.timeScale);
  glideTo(synth.e[0].frequency, f);
  glideTo(synth.e[1].frequency, f * 0.5);
  glideTo(synth.e[2].frequency, f * 1.505);
  glideTo(synth.ef.frequency, 350 + rpm * 1500 + (player.boost ? 900 : 0));
  glideTo(synth.eg.gain, on * (0.07 + rpm * 0.07));
  glideTo(synth.sq.gain, on * (player.drift ? min(0.22, abs(player.slip) * 0.4) : 0));
  glideTo(
    synth.wi.gain,
    on * v * (v * 0.00005 + (onDirt() ? 0.0032 : 0)) + (rain.visible && !game.paused ? 0.09 : 0),
  );
  glideTo(synth.ni.gain, on * (player.boost ? 0.22 : 0));
  let c = 0;
  for (const a of game.agents) if (a.type == 'cop') c = max(c, 1 - abs(deltaS(a.s - player.s)) / 170);
  glideTo(synth.si.gain, on * c * 0.07);
  glideTo(synth.so.frequency, 760 + sin(game.time * 5) * 280);
  band();
}
export function step(dt) {
  game.time += dt;
  botIdle(dt);
  if (game.state == 'count') {
    const o = Math.ceil(game.countdown);
    game.countdown -= dt;
    const n = Math.ceil(game.countdown);
    if (n != o && n > 0 && n < 4) {
      $('msg').textContent = n;
      beep(440, 0.18);
    }
    if (game.countdown <= 0) {
      game.state = 'run';
      if (game.autopilot) botSay('ini');
      bigMessage('¡Dale!', 1);
      beep(880, 0.4);
    }
  }
  if (game.state == 'run' || game.state == 'end') {
    const I = game.state == 'run' ? input() : { s: 0, g: 0, b: player.vf > 2 ? 0.6 : 0, h: false, n: false };
    player.brk = I.b;
    player.thr = I.g;
    const n = 2;
    for (let i = 0; i < n; i++) stepPlayer(I, dt / n);
    if (game.state == 'run') rules(dt);
  }
  if (game.state == 'cine') stepCutscene(dt);
  else if (game.state != 'menu') {
    for (const a of game.agents) stepAgent(a, dt);
    if (game.state == 'run' || game.state == 'end') {
      for (const a of [...game.agents]) collidePlayer(a);
      collideAgents();
    }
    stepProps(dt);
    stepWorld(dt);
  }
  game.shake *= exp(-5 * dt);
}
/* relámpagos, gotas en el lente y aire caliente */
let bolt = 0,
  boltTimer = 6;
function storm(dt) {
  const a = AMBIENCES[settings.amb],
    o = outputPass.uniforms,
    play = game.state != 'menu' && game.state != 'cine';
  if (a.wet && !calm) {
    boltTimer -= dt;
    if (boltTimer < 0) {
      boltTimer = randRange(9, 21);
      bolt = 1;
      setTimeout(() => thump(130, play && !game.paused ? 0.8 : 0.25, 2.2), randRange(500, 2200));
    }
  }
  bolt *= exp(-6 * dt);
  const f = bolt * (0.6 + 0.4 * sin(game.time * 60));
  o.e.value = a.exp * (1 + f * 1.3);
  o.T2.value = game.time % 600;
  o.dr.value = a.wet && play && !calm && !shot.k ? 1 : 0;
  o.hz.value = settings.amb == 'dia' && play && !calm ? 0.0011 : 0;
  o.tm.value = (game.time * 3.1) % 1;
}
/* lo que rodea a la cámara, para la repetición */
export function followWorld(dt, p, fx, fz) {
  game.time += dt * 0.3;
  seaUniforms.t.value = terrainUniforms.t.value = windUniform.value = game.time;
  rainUniforms.t.value = game.time;
  rainUniforms.c.value.copy(cam.position);
  rainUniforms.v.value.set(0, 0, 0);
  sky.position.copy(cam.position);
  sea.position.set(cam.position.x, 0, cam.position.z);
  const q = (140 / 2048) * 8;
  sun.target.position.set(floor((p.x + fx * 10) / q) * q, p.y, floor((p.z + fz * 10) / q) * q);
  sun.position.copy(sun.target.position).addScaledVector(sunDir, 200);
  headlight.position.set(p.x + fx * 1.6, p.y + 1.1, p.z + fz * 1.6);
  headlight.target.position.set(p.x + fx * 30, p.y, p.z + fz * 30);
  particleMat.uniforms.h.value = (H * game.pixelRatio) / (2 * Math.tan((cam.fov * PI) / 360));
  storm(dt);
  outputPass.uniforms.hit.value *= exp(-4 * dt);
}
let backfire = 0,
  showroom = 0;
export function visuals(dt) {
  backfire -= dt;
  seaUniforms.t.value = terrainUniforms.t.value = windUniform.value = game.time;
  if ((game.cullTick = (game.cullTick + 1) % 8) == 0) cull();
  player.roll = lerp(
    player.roll,
    clamp(player.st * player.vf * 0.0011 + player.slip * -0.06, -0.09, 0.09),
    min(1, dt * 8),
  );
  const ta =
    player.brk && player.vf > 3 ? 0.03 : player.boost ? -0.03 : player.thr && player.vf < 40 ? -0.014 : 0;
  player.pitch = lerp(player.pitch, ta, min(1, dt * 6));
  poseCar(
    player.car,
    player.x,
    player.y + 0.01,
    player.z,
    player.h + (player.yv || 0),
    player.sl || 0,
    player.roll,
    player.pitch,
    player.tilt,
  );
  player.car.b.position.y = player.squash || 0;
  showLanding();
  spinWheels(
    player.car,
    player.vf,
    -player.st * 0.4 + (player.drift ? clamp(-player.slip, -0.5, 0.5) : 0),
    dt * game.timeScale,
  );
  player.car.brk(player.brk && game.state != 'menu' && game.state != 'cine');
  flames.forEach((f) => {
    f.visible = player.boost || (backfire > 0 && game.state == 'run');
    f.scale.set(1, 1, player.boost ? randRange(0.9, 1.7) : randRange(0.3, 0.7));
  });
  player.car.g.visible = !(game.cameraMode == 2 && !shot.k && game.state != 'menu' && game.state != 'cine');
  for (const a of game.agents) {
    if (a.w) {
      const w = a.w;
      a.car.g.quaternion.copy(w.q);
      tmpR.set(0, -0.62, 0).applyQuaternion(w.q);
      a.car.g.position.copy(w.p).add(tmpR);
      spinWheels(a.car, min(20, abs(a.v)), 0, dt * game.timeScale);
    } else {
      const o = roadAt(a.cut, a.s, a.d, atA),
        h = a.hy || 0;
      a.car.sh.visible = !a.air;
      if (bentFloor && a.cut && !a.air) {
        const yaw = o.h + agentHeading(a),
          y = settle(a, o.x, o.z, yaw, o.ci, false, dt * game.timeScale);
        poseCar(a.car, o.x, y + 0.01, o.z, yaw, a.sl, 0, 0, a.tilt);
      } else
        poseCar(
          a.car,
          o.x,
          o.y + 0.01 + h,
          o.z,
          o.h + agentHeading(a),
          o.sl +
            (a.air ? clamp((a.vy || 0) / max(a.v, 20), -0.16, 0.16) : h > 0 ? RAMP_HEIGHT / RAMP_LEN : 0),
          0,
          0,
        );
      spinWheels(a.car, a.v, 0, dt * game.timeScale);
    }
    if (a.fl)
      for (const f of a.fl) {
        f.visible = !!a.boost;
        f.scale.z = randRange(0.9, 1.6);
      }
    a.car.g.visible = abs(deltaS(a.s - player.s)) < 700;
    if (a.car.l || a.cop) {
      const f = floor(game.time * 7) % 2;
      (a.car.l || []).forEach((m, i) =>
        m.color.set(i ? '#2a6bff' : '#ff2a1c').multiplyScalar(f == i ? 7 : 0.25),
      );
    }
  }
  const fx = sin(player.h),
    fz = cos(player.h),
    zz = CAR_SHAPES[player.spec.shape].ax,
    sk =
      game.state != 'menu' &&
      game.state != 'cine' &&
      !game.paused &&
      !player.air &&
      (player.so > 0 ||
        (player.drift && abs(player.slip) > 0.1) ||
        (player.brk && player.vf > 28) ||
        player.scrape > 0 ||
        (inMud() && player.vf > 4));
  for (let w = 0; w < 2; w++) {
    const q = w ? 0.86 : -0.86,
      x = player.x - fx * zz - fz * q,
      z = player.z - fz * zz + fx * q;
    if (sk) {
      skid(w, x, player.y + 0.035, z, -fz, fx);
      if (!inMud() && (player.drift || player.so > 0 || rnd() < 0.3))
        puff(
          x,
          player.y + 0.25,
          z,
          player.vx * 0.25 + randRange(-1, 1),
          randRange(0.6, 1.6),
          player.vz * 0.25 + randRange(-1, 1),
          randRange(0.6, 1.1),
          0.9,
          3.4,
          smokeColor,
          0.3,
        );
    } else skidLast[w] = null;
  }
  /* agua del canal: dos alas a los lados de cada carro que la cruza */
  if (!game.paused && surface == 'canal' && isWet())
    for (const c of [player, ...game.agents]) {
      const v = c.vf ?? c.v;
      if (!c.cut || c.air || c.w || v < 9 || flowDepth(c.d) < 0.3 || abs(deltaS(c.s - player.s)) > 150)
        continue;
      const p = c.car.g.position,
        h = c.car.g.rotation.y;
      for (const w of [-1, 1])
        puff(
          p.x + cos(h) * w * 0.9,
          p.y + 0.15,
          p.z - sin(h) * w * 0.9,
          cos(h) * w * randRange(3, 7) + sin(h) * v * 0.45,
          randRange(1.5, 4.5),
          -sin(h) * w * randRange(3, 7) + cos(h) * v * 0.45,
          randRange(0.3, 0.55),
          0.16,
          1.1,
          waterColor,
          0.24,
          'mud',
        );
    }
  /* polvo de La Cañada: lo levanta cualquiera que vaya por la tierra */
  if (!game.paused && surface == 'tierra')
    for (const c of [player, ...game.agents]) {
      const v = c.vf ?? c.v;
      if (!c.cut || c.air || c.w || v < 7 || abs(deltaS(c.s - player.s)) > 150) continue;
      if (c !== player && rnd() < 0.5) continue;
      const p = c.car.g.position,
        h = c.car.g.rotation.y,
        w = randRange(-0.9, 0.9);
      if (isWet()) {
        /* mojada no levanta polvo: tira pegotes de lodo */
        const q = w < 0 ? -0.85 : 0.85;
        puff(
          p.x - sin(h) * 1.6 + cos(h) * q,
          p.y + 0.2,
          p.z - cos(h) * 1.6 - sin(h) * q,
          sin(h) * v * 0.35 + randRange(-1.6, 1.6),
          randRange(1.5, 4.8),
          cos(h) * v * 0.35 + randRange(-1.6, 1.6),
          randRange(0.4, 0.8),
          randRange(0.07, 0.2),
          0.15,
          mudColor,
          0.9,
          'mud',
        );
        continue;
      }
      puff(
        p.x - sin(h) * 2 + cos(h) * w,
        p.y + 0.25,
        p.z - cos(h) * 2 - sin(h) * w,
        sin(h) * v * 0.2 + randRange(-1.2, 1.2),
        randRange(0.7, 2.2),
        cos(h) * v * 0.2 + randRange(-1.2, 1.2),
        randRange(0.9, 1.7),
        0.7,
        4.2,
        [smokeColor[0] * 1.02, smokeColor[1] * 0.78, smokeColor[2] * 0.54],
        min(0.34, v * 0.008),
      );
    }
  if (onDirt() && !calm) game.shake = max(game.shake, min(0.22, abs(player.vf) * 0.0036));
  for (const a of game.agents)
    if (a.hit > 1 && rnd() < 0.4) {
      const p = a.car.g.position;
      puff(p.x, p.y + 0.5, p.z, randRange(-1, 1), 1.5, randRange(-1, 1), 1, 1, 3, smokeColor, 0.3);
    }
  stepParts(dt * game.timeScale);
  stepDebris(dt * game.timeScale);
  camera(dt);
  rainUniforms.t.value = game.time;
  rainUniforms.c.value.copy(cam.position);
  rainUniforms.v.value.set(player.vx, 0, player.vz);
  outputPass.uniforms.tm.value = (game.time * 3.1) % 1;
  outputPass.uniforms.hit.value *= exp(-4 * dt);
  {
    const e = probeAt(player.s);
    player.car.paint.envMap = player.car.gm.envMap = e;
    for (const a of game.agents) a.car.paint.envMap = a.car.gm.envMap = probeAt(a.s);
  }
  if (rain.visible)
    for (const c of [player, ...game.agents])
      if ((c.vf ?? c.v) > 18 && rnd() < 0.5 && (c === player || abs(deltaS(c.s - player.s)) < 70)) {
        const q = c.car.g.position,
          h = c.car.g.rotation.y,
          w = rnd() < 0.5 ? -0.8 : 0.8;
        puff(
          q.x - sin(h) * 2 + cos(h) * w,
          q.y + 0.3,
          q.z - cos(h) * 2 - sin(h) * w,
          sin(h) * (c.vf ?? c.v) * 0.45,
          randRange(0.8, 2),
          cos(h) * (c.vf ?? c.v) * 0.45,
          0.45,
          0.35,
          2.6,
          [0.55, 0.6, 0.63],
          0.06,
        );
      }
  sky.position.copy(cam.position);
  sea.position.set(cam.position.x, 0, cam.position.z);
  storm(dt);
  const cx = player.x + fx * 22,
    cz = player.z + fz * 22,
    q = 140 / 2048;
  sun.target.position.set(floor(cx / q / 8) * q * 8, player.y, floor(cz / q / 8) * q * 8);
  sun.position.copy(sun.target.position).addScaledVector(sunDir, 200);
  headlight.position.set(player.x + fx * 1.6, player.y + 1.1, player.z + fz * 1.6);
  headlight.target.position.set(
    player.x + fx * 30,
    player.y + (player.sl || 0) * 30 - 0.4,
    player.z + fz * 30,
  );
  {
    const A = AMBIENCES[settings.amb],
      on = game.state == 'menu' ? (A.star ? 1 : A.wet ? 0.55 : 0.12) : 0;
    showroom += (on - showroom) * (game.state == 'menu' ? 0.2 : 1);
    hemi.intensity = A.hi * (1 + showroom * 0.9);
    player.car.paint.envMapIntensity = 1.15 + showroom * 0.7;
    if (showroom > 0.05 && game.state == 'menu') {
      const q = player.h + (garageOpen ? garageAngle : 0.72) + 0.75;
      headlight.position.set(player.x + sin(q) * 5.2, player.y + 4.6, player.z + cos(q) * 5.2);
      headlight.target.position.set(player.x, player.y + 0.3, player.z);
      headlight.angle = 0.72;
      headlight.intensity = lerp(A.star ? 260 : A.lamp ? 70 : 0, 34, showroom);
    } else {
      headlight.angle = 0.5;
      headlight.intensity = A.star ? 260 : A.lamp ? 70 : 0;
    }
  }
  {
    player.car.beam.visible = !!AMBIENCES[settings.amb].lamp && game.cameraMode != 2;
    const rf = roofed(player.i) && game.state != 'menu';
    rain.visible = splash.visible = !!AMBIENCES[settings.amb].wet && !rf;
    if (rf) outputPass.uniforms.dr.value *= 0;
    rainTimeUniform.value = game.time % 900;
    splashUniforms.t.value = game.time % 900;
    splashUniforms.c.value.copy(cam.position);
    const f = roadFrame(player.cut, player.i, player.ci);
    splashUniforms.y.value = f.y + ((cam.position.x - f.x) * f.tx + (cam.position.z - f.z) * f.tz) * f.slope;
    splashUniforms.sl.value.set(f.slope * f.tx, 0, f.slope * f.tz);
    haloUniforms.px.value = (H * game.pixelRatio) / (2 * Math.tan((cam.fov * PI) / 360));
  }
  const sp = hypot(player.vx, player.vz),
    b = outputPass.uniforms.s;
  b.value = lerp(
    b.value,
    calm || game.state == 'menu' || shot.k
      ? 0.012 * (shot.k ? 1 : 0)
      : max(0, sp - 30) * 0.0016 + (player.boost ? 0.07 : 0),
    0.12,
  );
  outputPass.uniforms.n.value = lerp(outputPass.uniforms.n.value, player.boost ? 1 : 0, 0.1);
  particleMat.uniforms.h.value = (H * game.pixelRatio) / (2 * Math.tan((cam.fov * PI) / 360));
}
game.lastFrame = 0;
let frameAvg = 16;
let frameTimer = 0;
game.cullTick = -1;
let lodScale = 1;
export function cull() {
  for (const c of chunks)
    c.o.visible =
      hypot(c.x - cam.position.x, c.z - cam.position.z) < c.d * (c.grass ? 1 : lodScale) &&
      !(c.grass && lodScale < 1);
}
export function advance(dt) {
  const k = updateTimeScale(dt);
  if (game.state == 'replay') {
    stepReplay(dt);
    return;
  }
  if (game.state == 'intro') intro(dt);
  let n = Math.ceil((dt * k) / 0.0125);
  for (let i = 0; i < n; i++) step((dt * k) / n);
  cleanWrecks();
  visuals(dt);
  recordReplay();
  if (game.state == 'end' && game.pendingFinish) {
    game.endTime += dt;
    if (game.endTime > 1.2) {
      startReplay();
      return;
    }
  }
  if (game.state != 'menu' && game.state != 'cine') hud(dt);
}
export function frame(t) {
  requestAnimationFrame(frame);
  if (self.SALITRE.hold) return;
  const raw = t - game.lastFrame;
  game.lastFrame = t;
  const dt = clamp(raw / 1000, 0.001, 0.05);
  const still = game.paused || game.hold;
  if (!still) {
    advance(dt);
    probeStep();
  }
  sound(dt);
  if ((still && t % 500 < raw) || !still) draw();
  if (raw < 200) frameAvg += (raw - frameAvg) * 0.03;
  frameTimer += raw;
  if (frameTimer > 2500) {
    frameTimer = 0;
    if (frameAvg > 23) {
      if (game.highQuality && game.pixelRatio < 1.05) {
        game.highQuality = false;
      } else if (game.pixelRatio > 0.95) {
        game.pixelRatio = max(0.9, game.pixelRatio * 0.8);
        size();
      } else if (lodScale == 1) lodScale = 0.65;
      else if (game.pixelRatio > 0.7) {
        game.pixelRatio = 0.65;
        size();
      } else if (sun.castShadow) sun.castShadow = false;
    }
  }
}
