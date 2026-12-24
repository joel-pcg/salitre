import * as THREE from 'three';
import { color3, vec3 } from '../core/util.js';
import { scene } from '../render/renderer.js';

/* ---------- Geometría combinada ---------- */
export function merge(list) {
  const P = [],
    Nn = [],
    Co = [];
  for (let { g, m, c } of list) {
    g = g.clone();
    if (m) g.applyMatrix4(m);
    if (g.index) g = g.toNonIndexed();
    P.push(...g.attributes.position.array);
    Nn.push(...g.attributes.normal.array);
    const k = color3(c || '#fff');
    for (let i = 0; i < g.attributes.position.count; i++) Co.push(k.r, k.g, k.b);
  }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  o.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3));
  o.setAttribute('color', new THREE.Float32BufferAttribute(Co, 3));
  return o;
}
export const matrix4 = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
  new THREE.Matrix4().compose(
    vec3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    vec3(sx, sy, sz),
  );
export const box = (w, h, d, x, y, z, c, rx, ry, rz) => ({
  g: new THREE.BoxGeometry(w, h, d),
  m: matrix4(x, y, z, rx, ry, rz),
  c,
});
export const cyl = (r, r2, h, x, y, z, c, rx = 0, rz = 0, n = 10) => ({
  g: new THREE.CylinderGeometry(r, r2, h, n),
  m: matrix4(x, y, z, rx, 0, rz),
  c,
});
export const instanced = (g, mat, ms, sh) => {
  const o = new THREE.InstancedMesh(g, mat, ms.length);
  ms.forEach((m, i) => o.setMatrixAt(i, m));
  o.castShadow = !!sh;
  o.frustumCulled = false;
  scene.add(o);
  return o;
};
export const vertexColorMat = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.85,
  side: 2,
});
