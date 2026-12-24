import { game } from '../core/game.js';
import { abs, hypot, max } from '../core/util.js';
import { CARS } from '../config/data.js';
import { track } from '../config/tracks.js';
import { shadowNow } from '../fx/landing.js';
import { cam, gl, scene } from '../render/renderer.js';
import { size } from '../render/post.js';
import { STEP, cornerSpeed, curvature, deltaS, trackAt, trackLength } from '../world/track.js';
import {
  cutFloor,
  cutPath,
  kickers,
  mudPools,
  onCutRoad,
  projectCut,
  roadAt,
  roadFrame,
  shortcut,
} from '../world/shortcut.js';
import { photos } from '../world/textures.js';
import { moveCell, solidBox, solidGrid } from '../world/solids.js';
import { chunks } from '../world/instances.js';
import { tunnelEnd, tunnelStart } from '../world/scenery.js';
import { carGeometry, carPaint } from '../cars/model.js';
import { props, ramps } from '../world/ramps.js';
import { shot, smash, startShot, wreck } from '../physics/wrecks.js';
import { player, settings } from '../game/state.js';
import { draw } from '../render/draw.js';
import { currentBuild, garageData, toggleGarage } from '../game/garage.js';
import { probeStep, probes, setAmbience } from '../game/ambience.js';
import { openMenu, placeCar, spawnAgent, startRace } from '../game/session.js';
import { chargeNitro, spinout, stats } from '../ai/rivals.js';
import { introEnd } from '../game/intro.js';
import { endReplay } from '../game/replay.js';
import {
  agentBody,
  bodyTmpA,
  bodyTmpB,
  contact,
  crunch,
  findContact,
  playerBody,
} from '../physics/collisions.js';
import { floorAt, movedProps, topple } from '../physics/world.js';
import { addDent, cleanPaint } from '../physics/player.js';
import { currentRank } from '../game/rules.js';
import { CHAPTERS, chapter, nextLine, playCutscene, skipCutscene, storyMenu } from '../story/story.js';
import { bot, setAutopilot } from '../ai/autopilot.js';
import { hud } from '../ui/hud.js';
import { advance, cull, step, visuals } from '../game/loop.js';

/* ---------- API de pruebas ---------- */
window.SALITRE = {
  hold: false,
  charge: chargeNitro,
  CG: solidGrid,
  MOV: movedProps,
  props,
  boxS: solidBox,
  floorAt,
  get G1() {
    return tunnelEnd;
  },
  K: curvature,
  PR: cornerSpeed,
  newAgent: spawnAgent,
  touch: findContact,
  bodyP: playerBody,
  bodyA: agentBody,
  BA: bodyTmpA,
  BB: bodyTmpB,
  CT: contact,
  GA: garageData,
  gcar: currentBuild,
  ST: stats,
  garage: toggleGarage,
  introEnd,
  repOut: endReplay,
  spinout,
  set mode(v) {
    settings.mode = v;
  },
  get rp() {
    return game.replay;
  },
  get rec() {
    return game.replayFrames;
  },
  get tk() {
    return game.takedowns;
  },
  wreck,
  tick: advance,
  ramps,
  at: trackAt,
  cut: shortcut,
  mudPools,
  cutFloor,
  kickers,
  get shadow() {
    return shadowNow();
  },
  get shake() {
    return game.shake;
  },
  track,
  nearCut: (x, z) => projectCut(x, z, 0, {}, cutPath.n),
  hitSolids: (o, v) => topple(o, 1, 0, v),
  moveSolid: moveCell,
  /** Piedras y postes que asoman en el atajo y no tienen cómo chocarse. Debe estar vacío. */
  ghosts() {
    const solid = new Set([...solidGrid.values()].flat()),
      out = [],
      touches = (x, z, r) => {
        for (const o of solid) if (hypot(o.x - x, o.z - z) < 0.2 && (o.r ?? o.hw) > r * 0.7) return true;
        return props.some((p) => hypot(p.x - x, p.z - z) < 0.2);
      };
    for (const { o } of chunks) {
      if (o.geometry.type != 'IcosahedronGeometry') continue;
      const a = o.instanceMatrix.array;
      for (let i = 0; i < o.count; i++) {
        const x = a[i * 16 + 12],
          z = a[i * 16 + 14],
          r = hypot(a[i * 16], a[i * 16 + 1], a[i * 16 + 2]);
        if (onCutRoad(x, z, r) && !touches(x, z, r)) out.push([x | 0, z | 0, r]);
      }
    }
    return out;
  },
  bot,
  placeOf: (a) => roadAt(a.cut, a.s, a.d, {}),
  putInCut: (s, d = 0) => placeCar(player, s, d, true),
  /** Cuántos metros se salió el centro del carro de todo camino; 0 si va por donde se puede. */
  outsideRoad: () =>
    player.leap ? 0 : max(0, abs(player.d) - roadFrame(player.cut, player.i, player.ci).edge),
  smash,
  crunch,
  dent: addDent,
  clean: cleanPaint,
  PH: photos,
  carMat: carPaint,
  geos: carGeometry,
  startShot,
  get shot() {
    return shot;
  },
  get TS() {
    return game.timeScale;
  },
  get wrecks() {
    return game.wreckCount;
  },
  set busted(v) {
    game.busted = v;
  },
  get busted() {
    return game.busted;
  },
  near: deltaS,
  P: player,
  L: trackLength,
  PR: cornerSpeed,
  step,
  visuals,
  draw,
  hud,
  start: startRace,
  menu: openMenu,
  sel: settings,
  setAmb: setAmbience,
  get state() {
    return game.state;
  },
  get agents() {
    return game.agents;
  },
  get laps() {
    return game.laps;
  },
  get raceT() {
    return game.raceTime;
  },
  set auto(v) {
    setAutopilot(v);
  },
  get auto() {
    return game.autopilot;
  },
  rank: currentRank,
  G0: tunnelStart,
  DS: STEP,
  size(q) {
    game.pixelRatio = q;
    size();
  },
  gl,
  cam,
  scene,
  chunks,
  cull,
  CARS,
  CH: CHAPTERS,
  chapter,
  nextLine,
  skipCine: skipCutscene,
  probeStep,
  scene3: playCutscene,
  storyMenu,
  setMis(i) {
    game.missionIndex = i;
    game.mission = i < 0 ? null : CHAPTERS[i];
  },
  get mis() {
    return game.mission;
  },
  get probes() {
    return probes;
  },
};
