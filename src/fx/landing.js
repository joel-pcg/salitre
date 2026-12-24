import * as THREE from 'three';
import { abs, max, sin } from '../core/util.js';
import { game } from '../core/game.js';
import { scene } from '../render/renderer.js';
import { deltaS, trackAt } from '../world/track.js';
import { player } from '../game/state.js';

/* ---------- Marca de caída ---------- */
/* durante el vuelo enseña en el piso dónde vas a caer; se pone roja si ahí va a haber un carro */
const FREE = new THREE.Color(0.25, 2.1, 1.8),
  TAKEN = new THREE.Color(3, 0.35, 0.2);
const mat = new THREE.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    side: 2,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  }),
  mark = new THREE.Group();
{
  const flat = (g) => new THREE.Mesh(g.rotateX(-Math.PI / 2), mat);
  mark.add(flat(new THREE.RingGeometry(1.75, 2.1, 40)));
  for (let i = 0; i < 4; i++) {
    const m = flat(new THREE.RingGeometry(2.35, 2.95, 8, 1, (i * Math.PI) / 2 - 0.22, 0.44));
    mark.add(m);
  }
  mark.visible = false;
  scene.add(mark);
}
const spot = {};
/** Dónde y cuándo se cae: `left` son los segundos que faltan. */
export function landingSpot(l) {
  const left = l.T - l.t;
  return { left, s: player.s + l.along * left, d: l.lane };
}
/** ¿Va a haber un carro ahí al momento de caer? */
export const landingTaken = ({ left, s, d }) =>
  game.agents.some((a) => !a.cut && !a.w && abs(deltaS(a.s + a.v * left - s)) < 6.5 && abs(a.d - d) < 2.5);
export function showLanding() {
  const l = player.leap;
  mark.visible = !!l;
  if (!l) return;
  const p = landingSpot(l),
    o = trackAt(p.s, p.d, spot);
  mark.position.set(o.x, o.y + 0.06, o.z);
  mark.rotation.y = o.h;
  mark.scale.setScalar(1 + 0.08 * sin(game.time * 14));
  mat.color.copy(landingTaken(p) ? TAKEN : FREE);
  mat.opacity = max(0.35, 1 - p.left * 0.3);
}
