import { game } from '../core/game.js';
import { abs, clamp, cos, lerp, max, min, randRange, rnd, sign, sin } from '../core/util.js';
import { ROAD_HALF } from '../config/data.js';
import { atA, cornerSpeed, deltaS, trackLength } from '../world/track.js';
import { roadAt, sameRoad } from '../world/shortcut.js';
import { puff } from '../fx/particles.js';
import { beep, thump } from '../audio/audio.js';
import { startShot, wreck } from '../physics/wrecks.js';
import { isWet, player, settings } from '../game/state.js';
import { bigMessage, popup } from '../game/session.js';
import { bankDrift, damagePlayer, sparkColor, sparks } from '../physics/player.js';
import { radioLine } from '../story/story.js';

/* ---------- Rivales con carácter ---------- */
/* ag: ganas de embestir; bl: cuánto cierra la puerta; ram: empuja por detrás; furia: cuánto se calienta si le pegas; nt: uso de nitro */
export const PERSONALITIES = {
  Chispa: {
    k: 'chispa',
    ag: 0.95,
    bl: 0.45,
    ram: 0.4,
    furia: 0.9,
    nt: 1.2,
    d: 'Se te tira encima a la primera',
    l: ['¡Quítate, que mancho!', '¿Eso fue a propósito? ¡Esto también!', '¡Muévete o te muevo!'],
    s: '¡Cómete ese muro!',
    w: '¡Nooo, mi carro!',
  },
  'Doña Tormenta': {
    k: 'tormenta',
    ag: 0.55,
    bl: 1,
    ram: 0.2,
    furia: 0.8,
    nt: 1,
    d: 'Te cierra la puerta y no perdona',
    l: [
      'Por aquí no pasas, mi amor.',
      'Yo cierro la puerta, tú pones la cara.',
      'Con permiso. Mentira, sin permiso.',
    ],
    s: 'Te lo advertí.',
    w: 'Eso me lo cobro.',
  },
  'El Compadre': {
    k: 'compadre',
    ag: 0.8,
    bl: 0.4,
    ram: 1,
    furia: 0.7,
    nt: 0.8,
    d: 'Pesa mucho y empuja por detrás',
    l: ['¡Compadre, písele o lo empujo!', '¡Ahí le va un cariñito!', 'Disculpe, no lo vi. Mentira.'],
    s: '¡Con todo el cariño!',
    w: '¡Ay, compadre!',
  },
  Yaguaza: {
    k: 'yaguaza',
    ag: 0.4,
    bl: 0.6,
    ram: 0.1,
    furia: 0.6,
    nt: 1.7,
    d: 'Guarda nitro y te vuela en la recta',
    l: ['Nos vemos en la meta.', 'Cuidado con el viento que dejo.'],
    s: 'Perdón, era tu carril.',
    w: '¡Se me cayó el ala!',
  },
  Tranquilo: {
    k: 'tranquilo',
    ag: 0.25,
    bl: 0.25,
    ram: 0.3,
    furia: 2.6,
    nt: 1,
    d: 'Tranquilo, hasta que lo tocan',
    l: ['Yo estaba tranquilo...', '¡YA. ME. CANSÉ!', 'Usted me buscó.'],
    s: '¡Se acabó la paciencia!',
    w: 'Qué falta de respeto.',
  },
};
export const stats = { at: 0, slam: 0, so: 0, rr: 0 };
game.trashTalkCooldown = 0;
game.immunity = 0;
game.takedowns = 0;
game.crashChain = 0;
const fierce = () =>
  game.mission ? [0.35, 0.5, 0.6, 0.95, 0.6, 1][game.missionIndex] : [0.4, 1, 1.65][settings.dif ?? 1];
function trashTalk(a, t, force) {
  const p = PERSONALITIES[a.name];
  if (!p || (!force && (game.trashTalkCooldown > 0 || game.subtitleTime > 0))) return;
  game.trashTalkCooldown = 6;
  radioLine(p.k, Array.isArray(t) ? t[(a.tl = ((a.tl ?? -1) + 1) % t.length)] : t);
}
/* un golpe suelto carga nitro según la fuerza; los seguidos no dan nada hasta que manejes limpio un rato. Sacar a alguien siempre paga completo */
const CLEAN_SECONDS = 5;
export function chargeNitro(p, label, full) {
  const chain = game.crashChain > 0;
  game.crashChain = CLEAN_SECONDS;
  if (chain && !full) {
    if (label) popup(label + ', sin nitro', 1.1);
    return;
  }
  const v = Math.round(p * (1 + 0.15 * (player.gear?.nit || 0)));
  player.nitro = min(100, player.nitro + v);
  popup((label ? label + ' ' : '') + '+' + v + '% nitro', 1.5);
  beep(380 + v * 9, 0.12, 0.12);
}
/* manejar bien también carga: rozar, derrapar e ir pegado detrás de otro */
export const cleanNitro = (v) => {
  player.nitro = min(100, player.nitro + v * (1 + 0.1 * (player.gear?.nit || 0)));
};
/* al atajo se tiran los bravos y los rápidos; en Salvajes, casi todos */
export const likesCut = (a) => {
  const p = PERSONALITIES[a.name] || PERSONALITIES.Tranquilo;
  /* con lodo lo piensan dos veces */
  return (
    rnd() <
    clamp((0.12 + 0.3 * p.ag + 0.12 * p.nt) * (0.35 + 0.65 * fierce()), 0.05, 0.75) * (isWet() ? 0.65 : 1)
  );
};
/* decide y mueve: devuelve el factor de velocidad */
export function rivalBrain(a, dt, i) {
  const p = PERSONALITIES[a.name] || PERSONALITIES.Tranquilo,
    F = fierce(),
    heat0 = p.ag + min(1, a.rage || 0) * p.furia,
    /* si van por caminos distintos, para él es como si no estuvieras cerca */
    apart = !sameRoad(a, player),
    gp = apart ? 999 : deltaS(player.s - a.s),
    dd = apart ? 99 : player.d - a.d;
  let m = 1;
  a.rage = max(0, (a.rage || 0) - dt * 0.03);
  a.ac = (a.ac ?? randRange(4, 8)) - dt;
  a.nit = min(100, (a.nit ?? 40) + dt * 5 * p.nt);
  a.boost = false;
  a.inv = max(0, (a.inv || 0) - dt);
  if (game.raceTime < 5 || player.air || a.air) return 1;
  if (a.at > 0 && !sameRoad(a, a.aim)) a.at = a.slam = 0;
  /* embestida: se abre un poquito, y se tira */
  if (a.at > 0) {
    a.at -= dt;
    const q = a.aim,
      qd = q === player ? player.d : q.d,
      g = q === player ? gp : deltaS(q.s - a.s);
    if (q === player) a.v += (player.vf + gp * 0.9 - a.v) * min(1, dt * (2 + 2 * F));
    if (a.at > 0.75) a.td = a.d - sign(qd - a.d) * 1.1;
    else {
      a.slam = 1;
      a.td = clamp(qd + sign(qd - a.d) * 1.2, -ROAD_HALF + 1.2, ROAD_HALF - 1.2);
    }
    m = 1 + clamp(g * 0.02, -0.1, 0.08);
    if (a.at <= 0 || abs(g) > 9) {
      a.at = 0;
      a.slam = 0;
      a.ac = randRange(3, 6) / max(0.3, F * heat0);
    }
    return m;
  }
  a.slam = 0;
  if (a.ac <= 0) {
    let q = null;
    if (
      abs(gp) < 5.5 &&
      abs(dd) < 6.4 &&
      abs(dd) > 1.6 &&
      game.immunity <= 0 &&
      rnd() < 0.4 + 0.6 * min(1, F * heat0)
    )
      q = player;
    else
      for (const b of game.agents)
        if (
          b !== a &&
          b.type == 'rival' &&
          !b.w &&
          !b.inv &&
          sameRoad(a, b) &&
          abs(deltaS(b.s - a.s)) < 4.5 &&
          abs(b.d - a.d) < 6 &&
          rnd() < 0.5 * p.ag * F
        ) {
          q = b;
          break;
        }
    if (q) {
      if (q === player) stats.at++;
      a.aim = q;
      a.at = 1.1;
      if (q === player) trashTalk(a, p.l);
    } else a.ac = 0.35;
  }
  /* cierra la puerta con retraso humano, sin zigzaguear en plena curva */
  if (gp < -4 && gp > -30 && player.vf > a.v - 3 && cornerSpeed[i] > 46 && F > 0.3) {
    a.bd = lerp(a.bd ?? a.d, player.d, min(1, dt * (1 + 2.2 * p.bl * F)));
    if (rnd() < 1) {
      a.td = clamp(lerp(a.td, a.bd, min(1, p.bl * F * 0.95 + (a.rage || 0) * 0.3)), -6.8, 6.8);
    }
    if (F > 1.2 && (a.rage || 0) > 0.5 && gp > -9 && abs(dd) < 1.5) m = 0.86;
  }
  /* empuja por detrás */
  if (gp > 3 && gp < 18 && abs(dd) < 2.2 && (p.ram * F > 0.3 || (a.rage || 0) > 0.6) && game.immunity <= 0)
    m = 1.1;
  /* nitro propio en recta */
  if (
    (a.nit > 30 && cornerSpeed[i] > 66 && (gp > 10 || a.prog > game.lapCount * trackLength - 700)) ||
    a.nb > 0
  ) {
    a.nb = a.nb > 0 ? a.nb - dt : 1.8;
    a.nit -= dt * 26;
    if (a.nit > 0) {
      m *= 1.1;
      a.boost = true;
    } else a.nb = 0;
  }
  return m;
}
/* un rival te da de lado */
export function gotSlammed(a, s, nx, nz, vt) {
  const p = PERSONALITIES[a.name],
    F = fierce(),
    g = 1 - 0.12 * (player.gear?.cha || 0),
    f = (stats.slam++, 3.2 + 2.4 * p.ram + 1.6 * (a.rage || 0)) * g * min(1.2, 0.7 + 0.4 * F);
  player.vx -= nx * s * f;
  player.vz -= nz * s * f;
  a.slam = 0;
  a.at = 0;
  a.ac = randRange(3.5, 7) / max(0.4, F);
  game.shake = max(game.shake, 0.7);
  thump(380, 0.8, 0.35);
  damagePlayer(0.05 * g);
  player.wr += clamp(deltaS(a.s - player.s), -1.6, 1.6) * s * 0.35 * g;
  sparks(player.x + nx * s, player.y, player.z + nz * s, 14);
  chargeNitro(6, 'Aguantaste');
  game.immunity = max(game.immunity, 1.6);
  if (
    vt > 36 &&
    player.d * -s > 4.6 &&
    rnd() < (0.3 + 0.25 * F * p.ag + 0.2 * (a.rage || 0)) * g * (game.autopilot ? 0.7 : 1)
  )
    spinout(a);
}
export function spinout(a) {
  if (player.so > 0 || player.air) return;
  stats.so++;
  player.so = 1.7;
  player.sod = abs(player.wr) > 0.3 ? sign(player.wr) : rnd() < 0.5 ? 1 : -1;
  player.wr = 0;
  player.yv = 0;
  game.immunity = 8;
  bankDrift(true);
  damagePlayer(0.12);
  thump(200, 1, 0.8);
  startShot('trompo');
  bigMessage('¡Te sacó ' + a.name + '!', 1.8);
  trashTalk(a, PERSONALITIES[a.name].s, true);
}
/* sacaste a un rival: vuela, pierde tiempo y vuelve con rabia */
export function onTakedown(a) {
  game.takedowns++;
  game.score += 600;
  chargeNitro(45, '¡Lo sacaste!', true);
  a.rage = min(1.4, (a.rage || 0) + 0.9);
  for (const b of game.agents) if (b !== a && b.type == 'rival') b.rage = min(1, (b.rage || 0) + 0.08);
  setTimeout(() => {
    if (game.state == 'run' && a.w) trashTalk(a, PERSONALITIES[a.name]?.w || '¡Ay!', game.subtitleTime <= 0);
  }, 1500);
}
export function backIn(a) {
  a.w = null;
  a.car.sh.visible = true;
  a.hy = a.vy = 0;
  a.air = false;
  a.yaw = 0;
  a.hit = 0;
  a.at = 0;
  a.slam = 0;
  a.vl = a.sp = a.ld = 0;
  a.inv = 2.5;
  a.v = 20;
  a.ac = randRange(2, 4);
  a.d = a.td = clamp(a.d, -5, 5);
  if (abs(deltaS(a.s - player.s)) < 7) a.d = a.td = player.d > 0 ? -5 : 5;
  a.car.paint.U.uDmg.value = 0.45;
}
/* choque entre rivales */
export function rivalHit(a, b, g, dd, dt) {
  if (!a.slam || a.aim !== b) return;
  stats.rr++;
  a.slam = 0;
  a.at = 0;
  a.ac = randRange(3, 6);
  b.d += sign(dd || 1) * 0.8;
  b.v *= 0.92;
  b.rage = min(1, (b.rage || 0) + 0.35);
  const p = b.car.g.position;
  for (let i = 0; i < 8; i++)
    puff(
      p.x,
      p.y + 0.5,
      p.z,
      randRange(-6, 6),
      randRange(1, 6),
      randRange(-6, 6),
      0.35,
      0.13,
      0,
      sparkColor,
      1,
      true,
    );
  if (abs(b.d) > 5.6 && rnd() < 0.4 * fierce()) {
    if (rnd() < 0.4 && b.v > 40) {
      const o = roadAt(b.cut, b.s, b.d, atA);
      wreck(b, sin(o.h) * b.v * 0.8, cos(o.h) * b.v * 0.8, 24, false);
      if (abs(deltaS(b.s - player.s)) < 160) popup(a.name + ' sacó a ' + b.name, 2);
    } else {
      b.hit = 1.5;
      b.sp = randRange(3, 6) * sign(dd || 1);
    }
  }
}
