import { cos, max, min, sin } from '../core/util.js';
import { cutLift, kickerAt, projectCut, surface } from '../world/shortcut.js';

/* ---------- El carro apoyado en sus cuatro ruedas ---------- */
/*
 * En el canal el piso se dobla: talud, pared, rampas. Si el carro se apoya solo en su centro, el costado se
 * mete en el concreto. Aquí se mide el piso bajo cada rueda y bajo las puntas de los parachoques; de las
 * ruedas sale la inclinación, y la altura es la mínima con la que ninguna parte queda enterrada.
 */
const HALF_TRACK = 0.86,
  HALF_BODY = 0.95,
  BUMPER = 2.15,
  CLEARANCE = 0.16, // lo que el parachoques va por encima del piso
  spot = {};
/** Altura del concreto en un punto del mundo; `kick` es verdadero si el carro va sobre una rampa. */
function floorHeight(x, z, ci, kick) {
  projectCut(x, z, ci, spot, 6);
  const y = spot.y + cutLift(spot.ci, spot.d);
  if (!kick) return y;
  const k = kickerAt(x, z, 3);
  return k ? max(y, k.k.y + k.y) : y;
}
const at = [];
/**
 * Acomoda a `o` (jugador o rival) en `(x, z)` mirando a `h`. Guarda en él `sl` (pendiente hacia adelante),
 * `tilt` (pendiente hacia la derecha) y `facing` (hacia dónde miraba al medirlas), y devuelve la altura.
 */
export function settle(o, x, z, h, ci, kick, dt) {
  const fx = sin(h),
    fz = cos(h),
    axle = o.car.S.ax,
    point = (f, r) => floorHeight(x + fx * f - fz * r, z + fz * f + fx * r, ci, kick);
  at[0] = point(axle, -HALF_TRACK);
  at[1] = point(axle, HALF_TRACK);
  at[2] = point(-axle, -HALF_TRACK);
  at[3] = point(-axle, HALF_TRACK);
  const k = min(1, dt * 26),
    pitch = (at[0] + at[1] - at[2] - at[3]) / (4 * axle),
    roll = (at[1] + at[3] - at[0] - at[2]) / (4 * HALF_TRACK);
  /* la pendiente se suaviza en ejes del mundo: en los del carro, al girar de golpe quedaría vieja y lo
     levantaría de más */
  const was = o.facing ?? h,
    wx = sin(was),
    wz = cos(was),
    ox = (o.sl || 0) * wx - (o.tilt || 0) * wz,
    oz = (o.sl || 0) * wz + (o.tilt || 0) * wx,
    gx = ox + (pitch * fx - roll * fz - ox) * k,
    gz = oz + (pitch * fz + roll * fx - oz) * k;
  o.sl = gx * fx + gz * fz;
  o.tilt = gz * fx - gx * fz;
  o.facing = h;
  const needs = (y, f, r) => y - o.sl * f - o.tilt * r;
  let y = max(
    needs(at[0], axle, -HALF_TRACK),
    needs(at[1], axle, HALF_TRACK),
    needs(at[2], -axle, -HALF_TRACK),
    needs(at[3], -axle, HALF_TRACK),
  );
  for (const f of [-BUMPER, BUMPER])
    for (const r of [-HALF_BODY, HALF_BODY]) y = max(y, needs(point(f, r), f, r) - CLEARANCE);
  return y;
}
/** Solo el canal tiene piso doblado; en lo demás alcanza con el centro. */
export const bentFloor = surface == 'canal';
