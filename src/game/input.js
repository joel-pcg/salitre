import { game } from '../core/game.js';
import { $, abs, floor, fmt, max, min, store } from '../core/util.js';
import { trackLength } from '../world/track.js';
import { music } from '../audio/audio.js';
import { endShot, shot } from '../physics/wrecks.js';
import { player } from './state.js';
import { placeCar, popup } from './session.js';
import { showPanel } from './rules.js';
import { botDrive, setAutopilot } from '../ai/autopilot.js';
import { tilt } from './phone.js';

/* ---------- Entrada ---------- */
const keys = {},
  touch0 = {};
addEventListener('keydown', (e) => {
  const k = e.code;
  if (game.state != 'menu' && ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k))
    e.preventDefault();
  if (e.repeat) return;
  keys[k] = 1;
  if (game.state == 'menu' || game.state == 'cine' || (!$('panel').hidden && k != 'KeyP' && k != 'Escape'))
    return;
  if (k == 'KeyT') setAutopilot(!game.autopilot);
  if (k == 'KeyC') {
    if (shot.k) endShot();
    else game.cameraMode = (game.cameraMode + 1) % 3;
  }
  if (k == 'KeyV') {
    game.crashCamOn = !game.crashCamOn;
    store.set('camara', game.crashCamOn);
    if (!game.crashCamOn) endShot();
    popup(game.crashCamOn ? 'Cámara de choques encendida' : 'Cámara de choques apagada');
  }
  if (k == 'KeyR' && game.state == 'run') {
    placeCar(player, player.s, 0, player.cut);
    game.cameraReset = true;
  }
  if (k == 'KeyP' || k == 'Escape') pause();
  if (k == 'KeyM') {
    music.on = !music.on;
    store.set('music', music.on);
    popup(music.on ? 'Música encendida' : 'Música apagada');
  }
});
addEventListener('keyup', (e) => {
  keys[e.code] = 0;
  if (/^Meta|^Control|^Alt/.test(e.code)) for (const k in keys) keys[k] = 0;
});
addEventListener('blur', () => {
  for (const k in keys) keys[k] = 0;
  if (game.state == 'run' && !game.paused) pause();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && (game.state == 'run' || game.state == 'count') && !game.paused) pause();
});
document.querySelectorAll('#touch button').forEach((b) => {
  const k = b.dataset.k,
    f = (v) => (e) => {
      e.preventDefault();
      touch0[k] = v;
      b.classList.toggle('on', !!v);
    };
  b.onpointerdown = f(1);
  b.onpointerup = b.onpointercancel = b.onpointerleave = f(0);
});
const padRest = {};
let sliding = false;
export function input() {
  if (shot.k == 'hit') return botDrive();
  let s =
      (keys.KeyD || keys.ArrowRight || touch0.R ? 1 : 0) - (keys.KeyA || keys.ArrowLeft || touch0.L ? 1 : 0),
    g = keys.KeyW || keys.ArrowUp ? 1 : 0,
    b = keys.KeyS || keys.ArrowDown || touch0.B ? 1 : 0,
    h = !!keys.Space,
    n = !!(keys.ShiftLeft || keys.ShiftRight || touch0.N);
  if (!$('touch').hidden) {
    s ||= tilt() ?? 0;
    /* no hay botón de derrape: frenar doblando suelta la cola, y sigue así hasta soltar el freno */
    if (!touch0.B) sliding = false;
    else if (abs(s) > 0.4 && player.vf > 15) sliding = true;
    if (sliding) {
      h = true;
      b = 0.45; // el freno sigue frenando, sin clavarlo
    }
    if (!b || sliding) g = 1;
  }
  let gp = null;
  try {
    gp = [...(navigator.getGamepads?.() || [])].find((q) => q && q.mapping == 'standard');
  } catch {}
  if (gp) {
    const a = gp.axes[0] || 0;
    if (abs(a) > 0.16) s = a;
    const tr = (i) => {
      const v = gp.buttons[i]?.value || 0,
        z = (padRest[i] = min(padRest[i] ?? v, v));
      return v - z > 0.14 ? v : 0;
    };
    g = max(g, tr(7));
    b = max(b, tr(6));
    h = h || gp.buttons[0]?.pressed;
    n = n || gp.buttons[2]?.pressed || gp.buttons[5]?.pressed;
  }
  if (game.autopilot) return botDrive();
  return { s, g, b, h, n };
}
export function pause() {
  if (game.state != 'run' && game.state != 'count') return;
  game.paused = !game.paused;
  if (game.paused)
    showPanel(
      'Pausa',
      [
        ['Vuelta', game.mode == 'chase' ? '--' : lapN()],
        ['Tiempo', fmt(game.raceTime)],
        ['Puntos de drift', Math.round(game.driftTotal)],
      ],
      'Seguir',
    );
  else $('panel').hidden = true;
}
export const lapN = () => max(1, floor(player.prog / trackLength) + 1);
