import { teach } from './phone.js';
import { game } from '../core/game.js';
import { $, cos, floor, lerp, min, sin } from '../core/util.js';
import { CARS } from '../config/data.js';
import { cam } from '../render/renderer.js';
import { H, W, outputPass } from '../render/post.js';
import { thump } from '../audio/audio.js';
import { player, settings } from './state.js';
import { garageData, money } from './garage.js';
import { bigMessage, popup } from './session.js';
import { PERSONALITIES } from '../ai/rivals.js';

/* ---------- Presentación de la parrilla ---------- */
game.introTime = 0;
game.introShot = -1;
export function intro(dt) {
  game.introTime += dt;
  const R0 = game.agents.filter((a) => a.type == 'rival'),
    n = min(3, R0.length),
    j = floor(game.introTime / 1.7);
  if (j > n || game.introTime > 1.7 * n + 1.6) {
    introEnd();
    return;
  }
  if (j != game.introShot) {
    game.introShot = j;
    game.cameraReset = true;
    const a = j < n ? R0[[0, 1, 4, 2, 3][(j + introOffset) % 5] % R0.length] : null;
    introAgent = a;
    bigMessage(a ? a.name : 'Tú', 1.65);
    popup(
      a
        ? PERSONALITIES[a.name]?.d || ''
        : CARS[settings.car].name + ' con ' + money(garageData.m) + ' en el bolsillo',
      1.6,
    );
    thump(240, 0.5, 0.3);
  }
}
let introAgent = null,
  introOffset = 0;
export function introEnd() {
  if (game.state != 'intro') return;
  game.state = 'count';
  game.countdown = 3.6;
  introOffset++;
  game.cameraReset = true;
  game.messageTime = game.popupTime = 0;
  $('hud').classList.remove('lento');
  $('msg').textContent = $('pop').textContent = '';
  teach();
}
export function camIntro() {
  const g = (introAgent ? introAgent.car : player.car).g,
    p = g.position,
    h = g.rotation.y,
    e = (game.introTime % 1.7) / 1.7,
    s = game.introShot % 2 ? 1 : -1,
    q = h + s * lerp(0.95, 0.45, e),
    r = lerp(5.6, 4.4, e);
  cam.clearViewOffset();
  cam.up.set(0, 1, 0);
  cam.fov = (game.introShot % 2 ? 34 : 40) * (W < H ? 1.5 : 1);
  cam.position.set(p.x + sin(q) * r, p.y + lerp(0.55, 0.95, e), p.z + cos(q) * r);
  cam.lookAt(p.x, p.y + 0.62, p.z);
  cam.updateProjectionMatrix();
  outputPass.uniforms.s.value = 0;
}
