import * as THREE from 'three';
import { game } from '../core/game.js';
import { $, abs, min, randRange, store } from '../core/util.js';
import { AMBIENCES, RIVALS } from '../config/data.js';
import { switchTrack, track } from '../config/tracks.js';
import { cam, scene } from '../render/renderer.js';
import { atA, deltaS, wrapS } from '../world/track.js';
import { roadAt } from '../world/shortcut.js';
import { CAR_SHAPES, flameMat, makeCar } from '../cars/model.js';
import { skidGeometry, skidPositions } from '../fx/particles.js';
import { initAudio } from '../audio/audio.js';
import { endShot } from '../physics/wrecks.js';
import { flames, headlight, player, settings } from './state.js';
import { applyBuild, closeGarage } from './garage.js';
import { canReplay } from './replay.js';
import { resetWorld } from '../physics/world.js';
import { fails, storyMenu } from '../story/story.js';
import { bot, setAutopilot } from '../ai/autopilot.js';
import { keepAwake, showControls, teach } from './phone.js';
import { renderMenu } from '../ui/menu.js';

export function placeCar(p, s, d, cut = false) {
  p.so = 0;
  p.wr = 0;
  p.yv = 0;
  p.hy = p.vy = 0;
  p.air = false;
  p.sl = p.tilt = 0;
  p.facing = null;
  const o = roadAt(cut, s, d, atA);
  p.cut = cut;
  p.leap = null;
  p.kick = p.squash = p.squashV = p.loose = p.scrape = 0;
  p.ci = o.ci;
  p.x = o.x;
  p.y = o.y;
  p.z = o.z;
  p.h = o.h;
  p.i = o.i;
  p.s = wrapS(s);
  p.d = d;
  p.vx = p.vz = p.vf = 0;
  p.slip = 0;
  p.drift = false;
}
export function freeSpot(s, d, me) {
  for (let k = 0; k < 12; k++) {
    if (!game.agents.some((b) => b !== me && abs(deltaS(b.s - s)) < 7 && abs(b.d - d) < 2.6)) break;
    s -= 9;
  }
  return wrapS(s);
}
export function clearAgents() {
  game.finalRank = null;
  endShot();
  game.agents.forEach((a) => scene.remove(a.car.g));
  game.agents = [];
}
export function spawnAgent(type, shape, color, s, d, v, x = {}) {
  const a = {
    type,
    car: makeCar(shape, color, type == 'cop'),
    s: wrapS(s),
    d,
    td: d,
    v,
    prog: 0,
    L: 2.25,
    W: 1,
    yaw: 0,
    hit: 0,
    last: 0,
    ...x,
  };
  game.agents.push(a);
  return a;
}
const TRAFFIC_COLORS = ['#e9e4d8', '#8fa3ad', '#2f5d73', '#b8433a', '#d9a441', '#53705a', '#33383c'];
function spawnTraffic(n) {
  for (let i = 0; i < n; i++)
    spawnAgent(
      'car',
      ['sedan', 'suv', 'sedan', 'van', 'suv'][i % 5],
      TRAFFIC_COLORS[i % 7],
      player.s + 140 + i * 85,
      [-6.6, -2.3, 2.3, 6.6][(i * 7) % 4],
      randRange(17, 24),
    );
}
export function startRace() {
  resetWorld();
  game.finalRank = null;
  endShot();
  game.wreckCount = 0;
  game.nextCopAt = 0;
  game.lastTakedownAt = -99;
  game.panicTime = game.panicCooldown = 0;
  game.over = false;
  game.freeTime = 0;
  game.anchorProgress = -9e9;
  game.anchorTime = 0;
  game.timeScale = 1;
  if (settings.mode == 'story' && !game.mission) {
    if (track.id != 'isla') {
      store.set('sel', settings);
      switchTrack('isla', 'historia');
      return;
    }
    $('menu').hidden = true;
    storyMenu();
    return;
  }
  game.mode = game.mission ? game.mission.type : settings.mode;
  bot.used = game.autopilot;
  bot.lane = player.d;
  bot.tl = null;
  bot.say = 3;
  game.lapCount = (game.mission && game.mission.laps) || 3;
  initAudio();
  game.radioIndex = 0;
  game.suspicion = 0;
  game.won = false;
  game.followTarget = null;
  game.subtitleTime = 0;
  $('sub').hidden = true;
  clearAgents();
  game.takedowns = 0;
  game.trashTalkCooldown = game.immunity = game.crashChain = 0;
  player.so = 0;
  player.yv = 0;
  game.replayFrames = [];
  game.pendingFinish = null;
  game.replay = null;
  store.set('sel', settings);
  closeGarage();
  applyBuild();
  if (game.mission)
    player.spec = {
      ...player.spec,
      vmax: player.spec.vmax * (1 + 0.008 * game.missionIndex),
      acc: player.spec.acc * (1 + 0.025 * game.missionIndex),
    };
  game.raceTime = game.lapTime = 0;
  game.laps = [];
  game.heat = 1;
  game.busted = 0;
  game.nextRoadblock = 12;
  game.score = game.driftTotal = 0;
  game.slow = 1;
  game.shake = 0;
  player.pts = 0;
  player.nitro = game.mode == 'chase' ? 80 : 45;
  if (game.mode == 'race') {
    const ez = 1 - min(0.12, fails * 0.04);
    (game.mission
      ? game.mission.riv.map(([j, k]) => [RIVALS[j][0], RIVALS[j][1], RIVALS[j][2], k * ez])
      : RIVALS
    ).forEach((r, i) => {
      const a = spawnAgent('rival', r[2], r[1], -(12 + i * 9), i % 2 ? -3.4 : 3.4, 0, {
        name: r[0],
        skill: r[3],
        acc: 17 - i * 0.5,
      });
      a.prog = -(12 + i * 9);
      a.fl = [-0.46, 0.46].map((x) => {
        const m = new THREE.Mesh(flames[0].geometry, flameMat);
        m.position.set(x, CAR_SHAPES[r[2]].sill + 0.12, CAR_SHAPES[r[2]].zr - 0.12);
        m.visible = false;
        a.car.b.add(m);
        return m;
      });
    });
    const b = -(12 + (game.mission ? game.mission.riv.length : 5) * 9);
    placeCar(player, b, -3.4);
    player.prog = b;
    spawnTraffic(game.mission ? 6 : 9);
  } else {
    placeCar(player, -14, 0);
    player.prog = -14;
    if (game.mission && game.mission.traffic) spawnTraffic(game.mission.traffic);
    if (game.mode == 'follow') {
      game.followTarget = spawnAgent('npc', 'van', '#e9e7e0', player.s + 75, -2.3, 0, { name: 'Guagua' });
    }
    if (game.mode == 'chase') {
      spawnTraffic(9);
      for (let i = 0; i < 2; i++) spawnAgent('cop', 'sedan', '#0f6f78', player.s - 45 - i * 12, i * 6 - 3, 0);
    }
  }
  if (game.mission) popup(game.mission.g, 6);
  game.state = 'count';
  game.countdown = 3.6;
  if (game.mode == 'race' && !game.mission && canReplay()) {
    game.state = 'intro';
    game.introTime = 0;
    game.introShot = -1;
  }
  game.paused = false;
  $('menu').hidden = true;
  $('panel').hidden = true;
  $('hud').hidden = false;
  $('heat').hidden = game.mode != 'chase' && game.mode != 'follow';
  showControls();
  keepAwake(true);
  if (game.state == 'count') teach();
  $('msg').textContent = '';
  $('pop').textContent = '';
  skidPositions.fill(0);
  skidGeometry.attributes.position.needsUpdate = true;
  cam.clearViewOffset();
  game.cameraReset = true;
  $('hud').classList.toggle('lento', game.state == 'intro');
  $('hud').classList.remove('rep');
  game.cullTick = -1;
  document.activeElement?.blur();
}
export function openMenu() {
  closeGarage();
  if (game.mission) {
    storyMenu();
    return;
  }
  setAutopilot(false);
  keepAwake(false);
  game.state = 'menu';
  $('story').hidden = $('cine').hidden = true;
  game.paused = false;
  clearAgents();
  placeCar(player, -22, 1.5);
  applyBuild();
  $('menu').hidden = false;
  $('hud').hidden = true;
  $('panel').hidden = true;
  player.car.brk(0);
  headlight.intensity = AMBIENCES[settings.amb].star ? 260 : 0;
  renderMenu();
}
export const bigMessage = (t, s = 1.4) => {
    $('msg').textContent = t;
    game.messageTime = s;
  },
  popup = (t, s = 1.3) => {
    $('pop').textContent = t;
    game.popupTime = s;
  };
