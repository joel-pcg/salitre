import { cos, floor, hypot, sin } from '../core/util.js';
import { blocksCut, inFlight } from './shortcut.js';

/* ---------- Cuerpos sólidos del mundo ---------- */
/* todo lo que está fuera de la vía entra en una cuadrícula: cajas (edificios, muros, carros parqueados) y postes (palmas, árboles, faroles) */
export const solidGrid = new Map(),
  CELL_SIZE = 14,
  cellKey = (x, z) => (floor(x / CELL_SIZE) + 500) * 1000 + floor(z / CELL_SIZE) + 500;
function addCell(o) {
  const R = (o.r != null ? o.r : hypot(o.hw, o.hd)) + 3.2;
  o.cells = [];
  for (let i = floor((o.x - R) / CELL_SIZE); i <= floor((o.x + R) / CELL_SIZE); i++)
    for (let j = floor((o.z - R) / CELL_SIZE); j <= floor((o.z + R) / CELL_SIZE); j++) {
      const k = (i + 500) * 1000 + j + 500;
      solidGrid.has(k) ? solidGrid.get(k).push(o) : solidGrid.set(k, [o]);
      o.cells.push(k);
    }
}
export function moveCell(o) {
  for (const k of o.cells) {
    const l = solidGrid.get(k),
      i = l.indexOf(o);
    if (i >= 0) l.splice(i, 1);
  }
  addCell(o);
}
export const solidBox = (k, x, z, a, hw, hd, y0, y1, e) => {
  const o = { k, x, z, a, c: cos(a), s: sin(a), hw, hd, y0, y1, e };
  addCell(o);
  return o;
};
export const solidPost = (k, x, z, r, y0, y1, e) => {
  const o = { k, x, z, r, y0, y1, e };
  addCell(o);
  return o;
};
/* pone un poste en cada instancia; el objeto recuerda su instancia para poder tumbarlo */
export const solidPosts = (l, k, r, h) =>
  l.forEach((e) => {
    const p = e.m.elements,
      s = hypot(p[4], p[5], p[6]);
    /* lo que nacería en medio del atajo no se pone; se decide aquí para no mover el azar de la isla */
    if (blocksCut(p[12], p[14], 2.6) || inFlight(p[12], p[14])) {
      e.gone = true;
      return;
    }
    e.col = solidPost(k, p[12], p[14], r * s, p[13] - 1, p[13] + h * s, e);
  });
