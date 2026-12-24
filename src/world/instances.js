import * as THREE from 'three';
import { floor } from '../core/util.js';
import { scene } from '../render/renderer.js';
import { blocksCut } from './shortcut.js';

/* ---------- Instancias por sectores ---------- */
export const chunks = [];
export function instancedChunks(parts, list, maxD, sh, cell = 230) {
  const M = new Map();
  for (const e of list) {
    const p = e.m.elements;
    if (e.gone || (!e.onCut && blocksCut(p[12], p[14], 1))) continue;
    const k = floor(p[12] / cell) + '_' + floor(p[14] / cell);
    M.has(k) ? M.get(k).push(e) : M.set(k, [e]);
  }
  for (const l of M.values())
    for (const [g, mat] of parts) {
      const o = new THREE.InstancedMesh(g, mat, l.length);
      let x = 0,
        z = 0;
      l.forEach((e, i) => {
        o.setMatrixAt(i, e.m);
        (e.ref ??= []).push({ o, i });
        if (e.c && mat.tint) o.setColorAt(i, e.c);
        x += e.m.elements[12];
        z += e.m.elements[14];
      });
      o.castShadow = !!sh;
      o.receiveShadow = !mat.leaf;
      o.computeBoundingSphere();
      scene.add(o);
      chunks.push({ o, x: x / l.length, z: z / l.length, d: maxD + cell * 0.6, grass: mat.grass });
    }
}
