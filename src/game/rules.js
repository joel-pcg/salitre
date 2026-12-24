import { game } from '../core/game.js';
import { $, PI, abs, atan2, cos, floor, fmt, max, min, randRange, rnd, store } from '../core/util.js';
import { recordKey } from '../config/tracks.js';
import { scene } from '../render/renderer.js';
import { deltaS, trackLength, wrapS } from '../world/track.js';
import { cutName, roadFrame, sameRoad, shortcut, surface } from '../world/shortcut.js';
import { beep } from '../audio/audio.js';
import { shot } from '../physics/wrecks.js';
import { isWet, player, settings } from './state.js';
import { earnMoney, money } from './garage.js';
import { bigMessage, freeSpot, openMenu, popup, spawnAgent, startRace } from './session.js';
import { pause } from './input.js';
import { cleanNitro, stats } from '../ai/rivals.js';
import { afterReplay } from './replay.js';
import { bankDrift } from '../physics/player.js';
import { fails, missionEnd, missionRules, storyProgress } from '../story/story.js';
import { bot, botSay, setAutopilot } from '../ai/autopilot.js';

/* ---------- Reglas ---------- */
/* el atajo paga si lo cruzas sin tumbar troncos ni besar la pared */
const CUT_TEXT =
  surface == 'canal'
    ? { wet: '¡El canal viene crecido!', won: 'Domaste el canal +' }
    : { wet: '¡La Cañada! Hay lodo', won: 'Dominaste el lodo +' };
let cutProps = 0,
  wasCut = false;
function shortcutRules() {
  if (!!player.cut == wasCut) return;
  wasCut = !!player.cut;
  if (wasCut) {
    player.cutHit = false;
    cutProps = stats.pr || 0;
    popup(isWet() ? CUT_TEXT.wet : '¡' + cutName + '!', 1.6);
  } else if (!player.leap && player.s > (shortcut.s0 + shortcut.s1) / 2) {
    if (player.cutHit || (stats.pr || 0) > cutProps) return;
    /* en el lodo cuesta más, y paga más */
    const prize = isWet() ? 30 : 18;
    cleanNitro(prize);
    game.score += isWet() ? 500 : 250;
    popup((isWet() ? CUT_TEXT.won : 'Atajo limpio +') + prize + '% nitro', 1.8);
  }
}
export function rules(dt) {
  game.trashTalkCooldown -= dt;
  game.immunity -= dt;
  game.crashChain -= dt;
  game.raceTime += dt;
  game.lapTime += dt;
  player.draft = false;
  for (const a of game.agents) {
    const g = deltaS(a.s - player.s),
      dd = sameRoad(a, player) ? abs(a.d - player.d) : 99;
    if (a.type != 'cop' && a.v > 25 && g > 5 && g < 28 && dd < 1.6) player.draft = true;
    if (
      (a.type == 'car' || a.type == 'block') &&
      a.last > 0 &&
      g <= 0 &&
      g > -9 &&
      dd < 3.3 &&
      player.vf - a.v > 13 &&
      !(game.time - a.touched < 1)
    ) {
      cleanNitro(13);
      game.score += 80;
      popup('Rozando +80');
      botSay('pas', 0.3);
    }
    a.last = g;
    if (a.type == 'car' && (g < -130 || g > 900)) {
      a.s = wrapS(player.s + randRange(420, 820));
      a.d = a.td = [-6.6, -2.3, 2.3, 6.6][(rnd() * 4) | 0];
      a.v0 = a.v = randRange(17, 24);
      a.hit = 0;
      a.yaw = a.vl = a.sp = 0;
      a.last = 0;
      for (const b of game.agents) if (b !== a && abs(deltaS(b.s - a.s)) < 12) a.s = wrapS(a.s + 25);
    }
  }
  if (player.draft) cleanNitro(11 * dt);
  shortcutRules();
  if (game.mission) {
    missionRules(dt);
    if (game.state != 'run') return;
  }
  if (game.mode == 'follow') {
  } else if (game.mode != 'chase') {
    const n = floor(player.prog / trackLength);
    if (n > game.laps.length && player.prog > 0) {
      game.laps.push(game.lapTime);
      if (game.mode == 'time' && !game.mission) earnMoney(400);
      const b = store.get(recordKey('lap'), null);
      if (!game.mission && !bot.used && (b == null || game.lapTime < b)) {
        store.set(recordKey('lap'), game.lapTime);
        bestLap = game.lapTime;
        bigMessage('Vuelta récord ' + fmt(game.lapTime), 2.2);
      } else
        bigMessage(
          game.lapCount > 1 && game.mode == 'race' && n == game.lapCount - 1
            ? 'Última vuelta'
            : fmt(game.lapTime),
          2,
        );
      beep(880, 0.2);
      game.lapTime = 0;
      if ((game.mode == 'race' && n >= game.lapCount) || (game.mission && game.mode == 'time')) finish(true);
    }
    if (game.mode == 'race')
      for (const a of game.agents)
        if (a.type == 'rival' && !a.fin && a.prog >= game.lapCount * trackLength) a.fin = game.raceTime;
  } else {
    const h = min(5, 1 + floor(game.raceTime / 28));
    if (h > game.heat) {
      game.heat = h;
      bigMessage('Alerta ' + game.heat, 1.8);
    }
    game.score += dt * 10 * game.heat;
    let cops = 0,
      nr = false;
    for (const a of [...game.agents]) {
      if (a.type == 'cop') {
        cops++;
        const g = deltaS(player.s - a.s);
        if (abs(g) < 11 && sameRoad(a, player)) nr = true;
        if (g > 330 || g < -200) {
          a.s = freeSpot(player.s - 170, a.d, a);
          a.v = player.vf;
          a.hit = a.yaw = a.vl = a.sp = 0;
        }
      }
      if (a.type == 'block' && deltaS(a.s - player.s) < -60) {
        scene.remove(a.car.g);
        game.agents.splice(game.agents.indexOf(a), 1);
      }
    }
    if (cops < min(game.mission ? 3 : 5, game.heat + 1) && game.raceTime > game.nextCopAt) {
      const d = randRange(-5, 5);
      spawnAgent('cop', 'sedan', '#0f6f78', freeSpot(player.s - 160, d), d, player.vf);
    }
    game.nextRoadblock -= dt;
    if (game.nextRoadblock < 0 && game.heat > 1) {
      game.nextRoadblock = 24 - game.heat * 2;
      const gap = (rnd() * 3) | 0;
      let n = 0;
      for (let i = 0; i < 4; i++)
        if (i != gap && i != gap + 1)
          spawnAgent('block', 'sedan', '#0f6f78', player.s + 430, [-6.7, -2.25, 2.25, 6.7][i], 0, {
            L: 1.05,
            W: 2.25,
            yaw: PI / 2,
            cop: 1,
          });
      bigMessage('Bloqueo adelante', 1.6);
    }
    if (abs(player.prog - game.anchorProgress) > 20) {
      game.anchorProgress = player.prog;
      game.anchorTime = game.raceTime;
    }
    const pin =
      game.raceTime - game.anchorTime > 4 &&
      game.agents.some((a) => a.type == 'cop' && sameRoad(a, player) && abs(deltaS(a.s - player.s)) < 20);
    if (((nr && abs(player.vf) < 9) || pin) && !shot.k)
      game.busted += dt / (2.6 + (game.mission ? 0.7 + fails * 0.8 : 0));
    else game.busted = max(0, game.busted - dt * 0.5);
    if (game.busted >= 1) finish(false);
  }
  const f = roadFrame(player.cut, player.i, player.ci);
  if (player.vf > 8 && cos(player.h - atan2(f.tx, f.tz)) < -0.3) {
    player.offT += dt;
    if (player.offT > 1) bigMessage('Vas en contra', 0.4);
  } else player.offT = 0;
}
game.finalRank = null;
export const currentRank = () =>
  game.finalRank ??
  1 + game.agents.filter((a) => a.type == 'rival' && (a.fin || a.prog > player.prog)).length;
export let bestLap = store.get(recordKey('lap'), null);
export let earnings = 0;
/* la foto de llegada: posiciones y tiempos se fijan en el instante en que cruzas */
export function finish(ok) {
  bankDrift(false);
  game.state = 'end';
  if (game.mode == 'race') {
    const T0 = game.raceTime,
      b = currentRank();
    for (const a of game.agents)
      if (a.type == 'rival')
        a.est = a.fin || T0 + max(0.02, (game.lapCount * trackLength - a.prog) / max(a.v, 40));
    game.finalRank = b;
  }
  earnings = 0;
  {
    const dr = game.driftTotal * 0.15 + game.takedowns * 400;
    if (game.mission) {
      const w = game.mode == 'race' ? currentRank() <= game.mission.need : ok;
      earnings = earnMoney(
        (w ? (2000 + 800 * game.missionIndex) * (game.missionIndex >= storyProgress ? 1 : 0.35) : 300) + dr,
      );
    } else if (game.mode == 'race')
      earnings = earnMoney(
        [4000, 2600, 1800, 1200, 800, 500][currentRank() - 1] * [0.7, 1, 1.5][settings.dif ?? 1] + dr,
      );
    else if (game.mode == 'chase') earnings = earnMoney(min(8000, game.score * 0.3));
  }
  if (game.mission) {
    game.won = game.mode == 'race' ? currentRank() <= game.mission.need : ok;
    $('sub').hidden = true;
    bigMessage(game.won ? '¡Lo lograste!' : 'Fallaste', 2.2);
    afterReplay(() => {
      if (game.state == 'end' && game.mission) missionEnd();
    }, 2200);
    return;
  }
  const me = [
    ['Puntos de drift', Math.round(game.driftTotal)],
    ...(game.takedowns ? [['Rivales que sacaste', game.takedowns]] : []),
    ...(earnings ? [['Dinero ganado', '+' + money(earnings), 1]] : []),
  ];
  afterReplay(() => {
    if (game.state != 'end') return;
    if (game.mode == 'chase') {
      const b = max(store.get(recordKey('chase'), 0), Math.round(game.score));
      if (!bot.used) store.set(recordKey('chase'), b);
      showPanel(
        'Te trancaron',
        [
          ['Aguantaste', fmt(game.raceTime)],
          ['Patrullas volcadas', game.wreckCount],
          ['Puntos', Math.round(game.score)],
          ['Tu récord', b],
          ...me,
        ],
        'Otra vez',
      );
    } else {
      const list = [
          { n: 'Tú', t: game.raceTime, me: 1 },
          ...game.agents.filter((a) => a.type == 'rival').map((a) => ({ n: a.name, t: a.est })),
        ].sort((a, b) => a.t - b.t),
        p = list.findIndex((x) => x.me);
      showPanel(
        p == 0 ? '¡Ganaste!' : p < 3 ? 'Subiste al podio' : 'Llegaste ' + (p + 1) + 'º',
        [
          ...list.map((x, i) => [i + 1 + '. ' + x.n, fmt(x.t), x.me]),
          ['Mejor vuelta', fmt(min(...game.laps))],
          ...me,
        ],
        'Otra vez',
      );
    }
  }, 2200);
  bigMessage(game.mode == 'chase' ? 'Trancado' : currentRank() == 1 ? '¡Primero!' : 'Meta', 2.2);
}
export function showPanel(t, rows, btn) {
  $('pt').textContent = t;
  $('pb').replaceChildren(
    ...rows.map((r) => {
      const tr = document.createElement('tr');
      if (r[2]) tr.className = 'me';
      for (const x of r.slice(0, 2)) {
        const d = document.createElement('td');
        d.textContent = x;
        tr.append(d);
      }
      return tr;
    }),
  );
  $('p1').textContent = btn;
  $('panel').hidden = false;
  $('p1').focus({ preventScroll: true });
}
$('p1').onclick = () => {
  if (game.paused) return pause();
  if (game.afterPanel && game.mission) {
    const f = game.afterPanel;
    game.afterPanel = null;
    f();
  } else startRace();
};
$('p2').onclick = openMenu;
$('pb2').onclick = pause;
$('botb').onclick = () => {
  setAutopilot(!game.autopilot);
  $('botb').blur();
};
$('see').onclick = () => {
  game.mission = null;
  setAutopilot(true);
  startRace();
};
