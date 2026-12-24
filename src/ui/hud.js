import { game } from '../core/game.js';
import { $, abs, floor, fmt, max, min } from '../core/util.js';
import { track } from '../config/tracks.js';
import { TRACK_N, trackPoints, wrapIndex } from '../world/track.js';
import { cutPath } from '../world/shortcut.js';
import { player } from '../game/state.js';
import { lapN } from '../game/input.js';
import { gaps } from '../game/replay.js';
import { bestLap, currentRank } from '../game/rules.js';
import { followMsg } from '../story/story.js';
import { gear } from '../game/loop.js';

/* ---------- HUD ---------- */
const mapCtx = $('map').getContext('2d'),
  mapX = (x) => 150 + (x + track.map.x) * track.map.scale,
  mapZ = (z) => 120 + (z + track.map.z) * track.map.scale;
let hudTimer = 0;
export function hud(dt) {
  game.messageTime -= dt;
  game.popupTime -= dt;
  if (game.subtitleTime > 0 && (game.subtitleTime -= dt) <= 0) $('sub').hidden = true;
  if (game.messageTime < 0 && game.state != 'count') $('msg').textContent = '';
  if (player.pts > 60 && game.popupTime < 0.2) $('pop').textContent = 'Drift ' + Math.round(player.pts);
  else if (game.popupTime < 0) $('pop').textContent = '';
  if ((hudTimer -= dt) > 0) return;
  hudTimer = 0.05;
  const k = abs(player.vf) * 3.6;
  $('kmh').textContent = Math.round(k);
  $('arc').setAttribute('stroke-dasharray', min(1, k / 330) * 386 + ' 600');
  $('touch').style.setProperty('--n', player.nitro | 0);
  $('narc').setAttribute('stroke-dasharray', (player.nitro / 100) * 316 + ' 600');
  $('gear').textContent = player.vf < -0.5 ? 'R' : gear;
  $('pos').innerHTML =
    game.mode == 'race'
      ? currentRank() +
        'º<small> de ' +
        (1 + game.agents.filter((a) => a.type == 'rival').length) +
        '</small>'
      : game.mode == 'chase'
        ? String(Math.round(game.score))
        : game.mission
          ? fmt(max(0, game.mission.limit - game.raceTime))
          : fmt(game.lapTime);
  $('lap').textContent =
    game.mission && game.mission.limit && game.mode != 'chase'
      ? 'para completar'
      : game.mode == 'race'
        ? `Vuelta ${min(game.lapCount, lapN())} de ${game.lapCount}`
        : game.mode == 'chase'
          ? 'puntos'
          : 'Vuelta ' + lapN();
  $('time').textContent = fmt(game.raceTime);
  {
    const g = gaps();
    $('gaps').textContent = g.length == 2 ? g[0] + '\n' + g[1] : g[0] || '';
  }
  if (game.mode == 'follow') {
    $('heatt').textContent = followMsg;
    $('heatb').style.width = game.suspicion * 100 + '%';
  }
  $('best').textContent = game.mission
    ? game.mode == 'chase'
      ? game.raceTime >= game.mission.limit
        ? 'Suelta a la patrulla'
        : 'Faltan ' + fmt(max(0, game.mission.limit - game.raceTime))
      : game.mission.g
    : game.mode == 'chase'
      ? ''
      : bestLap
        ? 'Récord ' + fmt(bestLap)
        : '';
  if (game.mode == 'chase') {
    $('heatt').textContent = game.busted > 0.05 ? '¡Muévete, te están trancando!' : 'Alerta ' + game.heat;
    $('heatb').style.width = (game.busted > 0.05 ? game.busted : game.heat / 5) * 100 + '%';
  }
  mapCtx.clearRect(0, 0, 300, 240);
  mapCtx.beginPath();
  for (let i = 0; i < cutPath.n; i += 4) mapCtx.lineTo(mapX(cutPath.x[i]), mapZ(cutPath.z[i]));
  mapCtx.lineWidth = 9;
  mapCtx.strokeStyle = '#10282fcc';
  mapCtx.stroke();
  mapCtx.setLineDash([7, 5]);
  mapCtx.lineWidth = 4;
  mapCtx.strokeStyle = '#ffc247';
  mapCtx.stroke();
  mapCtx.setLineDash([]);
  mapCtx.beginPath();
  for (let i = 0; i <= TRACK_N; i += 10) {
    const p = trackPoints[wrapIndex(i)];
    mapCtx.lineTo(mapX(p.x), mapZ(p.z));
  }
  mapCtx.closePath();
  mapCtx.lineJoin = 'round';
  mapCtx.lineWidth = 13;
  mapCtx.strokeStyle = '#10282fcc';
  mapCtx.stroke();
  mapCtx.lineWidth = 6;
  mapCtx.strokeStyle = '#fff6ea';
  mapCtx.stroke();
  const dot = (x, z, r, c) => {
    mapCtx.beginPath();
    mapCtx.arc(mapX(x), mapZ(z), r, 0, 7);
    mapCtx.fillStyle = c;
    mapCtx.fill();
    mapCtx.lineWidth = 2;
    mapCtx.strokeStyle = '#10282f';
    mapCtx.stroke();
  };
  for (const a of game.agents)
    if (a.type != 'car' && !a.w) {
      const o = a.car.g.position;
      dot(
        o.x,
        o.z,
        7,
        a.type == 'rival' || a.type == 'npc' ? '#ffc247' : floor(game.time * 6) % 2 ? '#ff5b45' : '#4aa3ff',
      );
    }
  dot(player.x, player.z, 10, '#2fd6c3');
}
