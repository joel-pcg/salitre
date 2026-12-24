import { game } from '../core/game.js';
import {
  abs,
  atan2,
  calm,
  cos,
  exp,
  hypot,
  lerp,
  max,
  min,
  randRange,
  sin,
  vec3,
  wrapA,
} from '../core/util.js';
import { cam } from './renderer.js';
import { H, W, outputPass } from './post.js';
import { deltaS } from '../world/track.js';
import { sameRoad } from '../world/shortcut.js';
import { crashCamera, shot } from '../physics/wrecks.js';
import { player } from '../game/state.js';
import { garageAngle, garageOpen } from '../game/garage.js';
import { camIntro } from '../game/intro.js';
import { cutsceneCamera } from '../story/story.js';

/* ---------- Cámara ---------- */
game.cameraReset = true;
let cameraLift = 0,
  leapLift = 0;
let menuAngle = 0.72;
export const camPos = vec3(0, 0, 0),
  camLook = vec3(0, 0, 0);
let camHeading = 0,
  camFov = 62;
export function camera(dt) {
  if (game.state == 'cine') {
    cutsceneCamera();
    outputPass.uniforms.s.value = 0;
    return;
  }
  if (game.state == 'intro') {
    camIntro();
    return;
  }
  const mv = calm ? 0 : 1;
  if (game.state == 'menu') {
    outputPass.uniforms.s.value = 0;
    game.menuView += dt * 0.12 * mv;
    menuAngle = lerp(menuAngle, garageOpen ? garageAngle : 0.72, min(1, dt * 4));
    const a = player.h + menuAngle + sin(game.menuView) * (garageOpen ? 0.1 : 0.35),
      r = W < 700 ? 12.5 : garageOpen ? 5.8 : 6.6;
    cam.position.set(player.x + sin(a) * r, player.y + 1.55, player.z + cos(a) * r);
    cam.up.set(0, 1, 0);
    cam.fov = 48;
    cam.lookAt(player.x, player.y + 0.75, player.z);
    /* corre el carro hacia donde no está el panel; en un teléfono acostado el panel es más ancho */
    const side = H < 500 && W > H ? W * 0.31 : W > 700 ? min(210, W * 0.17) : 0;
    cam.setViewOffset(W, H, -side, side ? 0 : H * 0.2, W, H);
    return;
  }
  if (shot.k) {
    crashCamera(dt);
    return;
  }
  const sp = hypot(player.vx, player.vz),
    va = sp > 6 && player.vf > 0 ? atan2(player.vx, player.vz) : player.h,
    ta = player.h + wrapA(va - player.h) * 0.62;
  if (game.cameraReset) camHeading = ta;
  camHeading += wrapA(ta - camHeading) * (1 - exp(-7 * dt));
  let tf = 60 + sp * 0.265 + (player.boost ? 11 : 0);
  if (game.cameraReset) camFov = tf;
  camFov += (tf - camFov) * (1 - exp(-4 * dt));
  const fx = sin(camHeading),
    fz = cos(camHeading);
  if (game.cameraMode == 2) {
    const f = sin(player.h),
      g = cos(player.h);
    camPos.set(player.x + f * 0.55, player.y + 1.22, player.z + g * 0.55);
    camLook.set(player.x + f * 30, player.y + 1 + player.sl * 28, player.z + g * 30);
  } else {
    let near = 0;
    for (const a of game.agents) {
      const g = deltaS(a.s - player.s);
      if (g < -2.5 && g > -12 && abs(a.d - player.d) < 2.8 && sameRoad(a, player)) near = 1;
    }
    cameraLift += (near - cameraLift) * (1 - exp(-4 * dt));
    /* en pleno vuelo sube y mira más abajo, para que la sombra quepa en el cuadro al ir llegando */
    leapLift += ((player.leap ? 1 : 0) - leapLift) * (1 - exp(-(player.leap ? 5 : 9) * dt));
    const D = (game.cameraMode ? 7.6 : 5.7) + sp * 0.012 + cameraLift * 0.5 + leapLift * 1.6,
      h = (game.cameraMode ? 2.9 : 2.05) + cameraLift * 1.25 + leapLift * 1.9 + sp * 0.006,
      la = 9 - cameraLift * 5.6;
    camPos.set(player.x - fx * D, player.y + h - player.sl * D * 0.8, player.z - fz * D);
    camLook.set(
      player.x + fx * la,
      player.y +
        1.05 -
        cameraLift * 0.25 -
        leapLift * min(max(player.hy, 0), 7) * 0.42 +
        player.sl * la * 0.9,
      player.z + fz * la,
    );
  }
  /* la cámara también acusa el golpe */
  camPos.y += (player.squash || 0) * 2.4 * mv;
  const s = (game.shake * 0.35 + max(0, sp - 52) * 0.0011 + (player.boost ? 0.018 : 0)) * mv;
  cam.position.set(camPos.x + randRange(-s, s), camPos.y + randRange(-s, s), camPos.z + randRange(-s, s));
  cam.up.set(sin(player.st * 0.03 * mv) * -cos(camHeading), 1, sin(player.st * 0.03 * mv) * sin(camHeading));
  cam.fov = camFov;
  cam.lookAt(camLook);
  cam.updateProjectionMatrix();
  game.cameraReset = false;
}
