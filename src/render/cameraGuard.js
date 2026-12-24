import { abs, cos, floor, hypot, max, min, sin } from '../core/util.js';
import { game } from '../core/game.js';
import {
  CUT_STEP,
  cutFloor,
  cutIndex,
  cutPath,
  kickerAt,
  roadAt,
  roadFrame,
  shortcut,
} from '../world/shortcut.js';
import { cellKey, solidGrid } from '../world/solids.js';
import { RAMP_HEIGHT, RAMP_LEN, props, ramps } from '../world/ramps.js';
import { player } from '../game/state.js';

/* ---------- La cámara no atraviesa nada ---------- */
/*
 * Las tomas de acción (choque, salto, trompo) se paran en medio de la vía, donde pasan carros.
 * Aquí se decide si un punto está libre y si desde ahí se ve lo que hay que ver.
 */
const BODY = 0.55, // espacio que la cámara necesita a su alrededor
  spot = {};

/** Un punto `f` metros adelante de `(s, d)` siguiendo la curva, `lat` metros al lado y `up` sobre el piso. */
export function placeAhead(o, f, lat, up, out) {
  let { s, cut } = o;
  if (cut) {
    const i = min(floor(cutIndex(s)), cutPath.n - 2);
    s += f * ((cutPath.s[i + 1] - cutPath.s[i]) / CUT_STEP);
    /* pasada la salida, la toma sigue sobre la vía */
    if (s > shortcut.s1 - 4) cut = false;
  } else s += f;
  const half = cut ? cutPath.half[Math.round(cutIndex(s))] : roadFrame(false, 0, 0).half,
    d = max(-half + 1, min(half - 1, lat));
  roadAt(cut, s, d, spot);
  out.set(spot.x, spot.y + up, spot.z);
  return out;
}
/* ¿el punto cae dentro de este carro, con `r` de margen? `gone` son los metros que habrá avanzado */
function inCar(car, x, y, z, r, reach, gone = 0) {
  const g = car.g.position,
    h = car.g.rotation.y,
    dx = x - g.x - sin(h) * gone,
    dz = z - g.z - cos(h) * gone;
  if (dx * dx + dz * dz > 90 || y > g.y + 1.75 + r || y < g.y - 0.6 - r) return false;
  const ahead = dx * sin(h) + dz * cos(h),
    side = dx * cos(h) - dz * sin(h);
  return abs(side) < 1.05 + r && ahead > -2.4 - r && ahead < 2.4 + r + reach;
}
/* un volcado gira en cualquier dirección: cuenta como una bola */
const inWreck = (w, x, y, z, r) => (x - w.p.x) ** 2 + (y - w.p.y) ** 2 + (z - w.p.z) ** 2 < (1.9 + r) ** 2;

/**
 * Lo que ocupa el punto, o `''` si está libre. `skip` son los protagonistas de la toma y `t`, cuántos
 * segundos adelante mirar: los carros siguen derecho a la velocidad que llevan.
 */
export function occupied(x, y, z, r, skip, t = 0) {
  for (const o of solidGrid.get(cellKey(x, z)) || []) {
    if (o.off || y < o.y0 - r || y > o.y1 + r) continue;
    const dx = x - o.x,
      dz = z - o.z;
    if (o.r != null) {
      if (dx * dx + dz * dz < (o.r + r) ** 2) return o.k;
    } else if (abs(dx * o.c - dz * o.s) < o.hw + r && abs(dx * o.s + dz * o.c) < o.hd + r) return o.k;
  }
  if (!skip.includes(player) && inCar(player.car, x, y, z, r, 0, player.vf * t)) return 'jugador';
  for (const a of game.agents) {
    if (skip.includes(a)) continue;
    if (a.w ? inWreck(a.w, x, y, z, r) : inCar(a.car, x, y, z, r, r > 0.3 ? min(7, a.v * 0.12) : 0, a.v * t))
      return 'carro';
  }
  for (const q of ramps) {
    const o = roadAt(false, q.s + RAMP_LEN / 2, q.d, spot),
      dx = x - o.x,
      dz = z - o.z;
    if (dx * dx + dz * dz > 80) continue;
    const along = dx * sin(o.h) + dz * cos(o.h) + RAMP_LEN / 2,
      side = dx * cos(o.h) - dz * sin(o.h);
    if (abs(side) < 2.4 + r && along > -r && along < RAMP_LEN + r)
      if (y < o.y + (max(0, min(along, RAMP_LEN)) / RAMP_LEN) * RAMP_HEIGHT + r) return 'rampa';
  }
  const kick = kickerAt(x, z, r);
  if (kick && y < kick.k.y + kick.y + r + 0.3) return 'rampa';
  for (const p of props) {
    const g = p.b ? p.b.p : p;
    if ((x - g.x) ** 2 + (z - g.z) ** 2 < (p.r + (p.len || 0) + r) ** 2 && y < g.y + p.h2 + r) return p.k;
  }
  return '';
}
/** Primer estorbo entre el carro y la cámara: a qué distancia del carro está, o `Infinity`. `i` es su punto de la vía. */
export function firstBlock(from, to, skip, cut, i) {
  const dx = to.x - from.x,
    dy = to.y - from.y,
    dz = to.z - from.z,
    l = hypot(dx, dy, dz);
  for (let m = 1.8; m < l; m += 0.45) {
    const k = m / l,
      x = from.x + dx * k,
      y = from.y + dy * k,
      z = from.z + dz * k;
    if (occupied(x, y, z, 0.18, skip)) return m;
    if (cut) {
      const f = cutFloor(x, z);
      if (f != null && y < f + 0.1) return m;
    } else {
      /* el muro de la orilla tapa las tomas bajitas */
      const q = roadFrame(false, i, 0),
        d = (x - q.x) * -q.tz + (z - q.z) * q.tx;
      if (abs(abs(d) - q.half - 0.3) < 0.45 && y < q.y + q.slope * ((x - q.x) * q.tx + (z - q.z) * q.tz) + 1)
        return m;
    }
  }
  return Infinity;
}
/** ¿Hay lugar para la cámara en ese punto, ahora o dentro de `t` segundos? */
export const roomAt = (p, t = 0) => !occupied(p.x, p.y, p.z, BODY, [], t);
/** ¿Está la cámara metida en algo ahora mismo? */
export const insideSomething = (p) => !!occupied(p.x, p.y, p.z, 0.35, []);
