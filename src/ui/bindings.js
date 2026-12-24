import { game } from '../core/game.js';
import { $ } from '../core/util.js';
import { canvas } from '../render/renderer.js';
import { settings } from '../game/state.js';
import { applyBuild, renderGarage, toggleGarage } from '../game/garage.js';
import { startRace } from '../game/session.js';
import { introEnd } from '../game/intro.js';
import { endReplay } from '../game/replay.js';
import { setAutopilot } from '../ai/autopilot.js';
import { renderMenu } from './menu.js';

/* ---------- Botones ---------- */
for (const [id, d] of [
  ['prev', -1],
  ['next', 1],
])
  $(id).onclick = () => {
    settings.car = (settings.car + d + 3) % 3;
    applyBuild();
    renderMenu();
  };
$('go').onclick = () => {
  game.mission = null;
  setAutopilot(false);
  startRace();
};
$('gok').onclick = () => toggleGarage(false);
for (const b of $('gtabs').children)
  b.onclick = () => {
    game.garageTab = b.dataset.t;
    if (game.garageTry) {
      game.garageTry = null;
      applyBuild();
    }
    renderGarage();
  };
$('skip').onclick = () => game.state == 'replay' && endReplay();
const skipIt = (e) => {
  if (game.state == 'replay') {
    e.preventDefault();
    endReplay();
  } else if (game.state == 'intro') {
    e.preventDefault();
    introEnd();
  }
};
addEventListener('keydown', (e) => {
  if (!e.repeat && ['Enter', 'Space', 'Escape'].includes(e.code)) skipIt(e);
});
canvas.addEventListener('pointerdown', skipIt);
