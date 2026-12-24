import { game } from '../core/game.js';
import { $, abs, atan2, clamp, floor, max, min, wrapA } from '../core/util.js';
import { STEP, atB, cornerSpeed, curvature, deltaS, tanX, tanZ, trackAt, wrapIndex } from '../world/track.js';
import { ramps } from '../world/ramps.js';
import { player } from '../game/state.js';
import { currentRank } from '../game/rules.js';
import { cutscene, nextLine, radioLine } from '../story/story.js';

/* ---------- Claude al volante: piloto automático que mira la vía y decide ---------- */
export const bot = {
  lane: 0,
  think: 0,
  stuck: 0,
  rev: 0,
  rs: 0,
  say: 6,
  n: 0,
  used: false,
  wait: 0,
  hold: 0,
};
const BOT_LINES = {
    ini: [
      'Bueno, a ver si aprendí algo de tanto chocar.',
      'Cinturón puesto. Voy yo.',
      'Tranquilo, que yo leí el manual. Yo escribí el manual.',
      'Si gano, el mérito es mío. Si pierdo, es del carro.',
      '¿El freno cuál era? Mentira. Creo.',
    ],
    muro: [
      'Ese muro no estaba ahí ayer.',
      'Eso fue a propósito. Para la cámara.',
      'No le digas a Mireya.',
      'El muro empezó.',
      'Pintura nueva, de gratis.',
      'Le di cariño al muro.',
    ],
    pas: [
      'Permiso, permiso.',
      'Con su permiso, vecino.',
      '¡Uy! Pasó cerquita.',
      'Ni lo toqué. Casi.',
      'Por el ladito cabe.',
      'Buenas tardes, señora.',
    ],
    pri: [
      'Primero. Que nadie respire.',
      'Vamos alante, no me hables ahora.',
      '¿Los de atrás vienen o los espero?',
      'Esto se ve bonito desde aquí.',
    ],
    rec: [
      'Recta larga. ¡Nitro!',
      'Agárrate, que voy a pisarlo.',
      '¡Azulito, azulito!',
      'Si algo se cae, lo recogemos después.',
      'Esto no es rápido. ESTO es rápido.',
      'Se me voló la gorra. No tengo gorra.',
      'Mira cómo se achica el malecón.',
    ],
    pol: [
      'Oficial, yo solo soy un modelo de lenguaje.',
      'Si me paran, tú manejabas.',
      'Los papeles están en la otra guantera.',
      'Nos siguen. ¿Serán fanáticos?',
      'Yo no veo ninguna luz azul.',
    ],
    tra: [
      'Dame un segundo, que voy de reversa.',
      'Me pegué. Ya salgo.',
      'Esto era parte del plan.',
      'Tres puntos y salgo, como en el examen.',
    ],
  },
  lastLine = {};
export function botSay(k, p = 1) {
  if (!game.autopilot || bot.say > 0 || game.subtitleTime > 0 || Math.random() > p) return;
  const l = BOT_LINES[k];
  let i;
  do i = (Math.random() * l.length) | 0;
  while (i == lastLine[k]);
  lastLine[k] = i;
  radioLine('claude', l[i]);
  bot.say = k == 'rec' ? 16 : 10;
}
export function setAutopilot(v) {
  game.autopilot = v;
  if (v) {
    bot.used = true;
    bot.rev = bot.stuck = 0;
    bot.say = 0;
  }
  $('botb').textContent = v ? 'Tomar el volante' : 'Que maneje Claude';
  $('bott').hidden = !v;
}
export function botDrive() {
  const dt = 0.0125,
    v = player.vf,
    I = { s: 0, g: 1, b: 0, h: false, n: false };
  bot.say -= dt;
  if (bot.rev > 0) {
    bot.rev -= dt;
    I.g = 0;
    I.b = 1;
    I.s = bot.rs;
    return I;
  }
  if (abs(v) < 3.5 && game.raceTime > 1.5) {
    bot.stuck += dt;
    if (bot.stuck > 0.7) {
      bot.stuck = 0;
      const e = wrapA(player.h - atan2(tanX[player.i], tanZ[player.i]));
      bot.rev = 1.4;
      bot.rs = clamp(-(abs(e) > 0.15 ? e * 3 : player.d * 0.4), -1, 1);
      botSay('tra');
    }
  } else bot.stuck = 0;
  /* elegir carril: costo por tráfico, por moverse y por alejarse de la línea de carrera */
  const k0 = curvature[wrapIndex(player.i + floor((14 + v * 0.7) / STEP))],
    line = clamp(-k0 * 170, -2.2, 2.2);
  let gapV = 99,
    gap = 999;
  if ((bot.think -= dt) <= 0) {
    bot.think = 0.08;
    let best = 1e9;
    for (let d = -7; d <= 7; d += 1.75) {
      let c = abs(d - line) * 0.5 + abs(d - player.d) * 0.3 + abs(d - bot.lane) * 0.45;
      for (const a of game.agents) {
        if (a === game.followTarget && game.mode == 'follow') continue;
        const g = deltaS(a.s - player.s),
          cl = v - a.v,
          w = a.W + 1.45;
        if (a.type == 'cop' && g < 3) continue;
        if (g > -5 && g < 18 + max(0, cl) * 2.6) {
          const o = abs(d - a.d);
          if (o < w) c += ((w - o) * 26) / (1 + max(0, g) / 28);
          const lo = min(d, player.d),
            hi = max(d, player.d);
          if (g < 9 && a.d > lo - 1 && a.d < hi + 1) c += 14;
        }
      }
      if (game.mode != 'follow' && v > 36)
        for (const q of ramps) {
          const g = deltaS(q.s - player.s);
          if (g > 0 && g < 120 && abs(d - q.d) < 1) c -= 3.2;
        }
      if (c < best) {
        best = c;
        bot.lane = d;
      }
    }
  }
  for (const a of game.agents) {
    const g = deltaS(a.s - player.s);
    if (g > 2 && g < gap && abs(a.d - player.d) < a.W + 1.05) {
      gap = g;
      gapV = a.v;
    }
  }
  bot.tl = clamp(bot.lane, (bot.tl ?? player.d) - dt * 9, (bot.tl ?? player.d) + dt * 9);
  const o = trackAt(player.s + 10 + max(8, v) * 0.55, bot.tl, atB),
    e = wrapA(atan2(o.x - player.x, o.z - player.z) - player.h);
  I.s = clamp(-e * 4, -1, 1);
  let t = cornerSpeed[player.i] * 0.98 * min(1, 0.45 + 0.55 * player.spec.grip);
  if (gap < 7 + max(0, v - gapV) * 1.05) t = min(t, gapV + 1);
  if (game.mode == 'follow' && game.followTarget) {
    const g = deltaS(game.followTarget.s - player.s);
    t = min(t, game.followTarget.v + (g - 82) * 0.35);
  }
  I.g = v < t ? 1 : 0;
  I.b = v > t + 2.5 ? min(1, (v - t) / 7) : 0;
  let str = 0;
  for (let j = 0; j < 40; j++) str = max(str, abs(curvature[wrapIndex(player.i + j)]));
  const go = game.mode != 'follow' && v > 22 && v < t - 3 && str < 0.0062 && gap > 45 && abs(I.s) < 0.35;
  const esc =
    game.mode == 'chase' &&
    v > 8 &&
    v < 48 &&
    game.agents.some((a) => a.type == 'cop' && abs(deltaS(a.s - player.s)) < 14);
  if (((go && (player.nitro > (game.mode == 'chase' ? 60 : 38) || bot.hold)) || esc) && player.nitro > 2) {
    I.n = true;
    if (!bot.hold) botSay('rec', 0.5);
    bot.hold = 1;
  } else bot.hold = 0;
  if (game.mode == 'race' && game.raceTime > 12 && currentRank() == 1) botSay('pri', 0.002);
  if (game.agents.some((a) => a.type == 'cop' && abs(deltaS(a.s - player.s)) < 14)) botSay('pol', 0.004);
  return I;
}
export function botIdle(dt) {
  if (!game.autopilot) {
    bot.wait = 0;
    return;
  }
  bot.wait += dt;
  if (game.state == 'cine' && cutscene) {
    const l = cutscene.lines[cutscene.i];
    if (cutscene.ch < l[1].length) bot.wait = 0;
    else if (bot.wait > 1.9) {
      bot.wait = 0;
      const c = $('ck').querySelector('.ch');
      c ? c.click() : nextLine();
    }
  } else if (game.state == 'end' && !$('panel').hidden) {
    if (bot.wait > 5) {
      bot.wait = 0;
      $('p1').click();
    }
  } else bot.wait = 0;
}
