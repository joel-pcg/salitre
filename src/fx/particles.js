import * as THREE from 'three';
import { hypot, max } from '../core/util.js';
import { scene } from '../render/renderer.js';

/* ---------- Partículas y marcas ---------- */
const PARTICLES = 420,
  particles = {
    p: new Float32Array(PARTICLES * 3),
    c: new Float32Array(PARTICLES * 4),
    s: new Float32Array(PARTICLES),
    v: [],
    l: new Float32Array(PARTICLES),
    m: new Float32Array(PARTICLES),
    g: new Float32Array(PARTICLES),
    add: new Float32Array(PARTICLES),
    k: 0,
    a0: new Float32Array(PARTICLES),
    heavy: new Uint8Array(PARTICLES),
  };
for (let i = 0; i < PARTICLES; i++) particles.v[i] = [0, 0, 0];
const pg = new THREE.BufferGeometry();
pg.setAttribute('position', new THREE.BufferAttribute(particles.p, 3));
pg.setAttribute('col', new THREE.BufferAttribute(particles.c, 4));
pg.setAttribute('sz', new THREE.BufferAttribute(particles.s, 1));
pg.setAttribute('ad', new THREE.BufferAttribute(particles.add, 1));
export const particleMat = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  uniforms: { h: { value: 800 } },
  vertexShader:
    'attribute vec4 col;attribute float sz,ad;varying vec4 c;varying float a;uniform float h;void main(){c=col;a=ad;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=min(sz*h/-p.z,h*.5);}',
  fragmentShader:
    'varying vec4 c;varying float a;void main(){float r=length(gl_PointCoord-.5)*2.;float k=smoothstep(1.,.1,r)*c.a;gl_FragColor=vec4(c.rgb*k,k*(1.-a));}',
});
export const particlePoints = new THREE.Points(pg, particleMat);
particlePoints.frustumCulled = false;
scene.add(particlePoints);
/* `add`: true brilla y cae (chispas); 'mud' cae sin brillar (lodo) */
export function puff(x, y, z, vx, vy, vz, life, sz, gr, c, a, add) {
  const i = (particles.k = (particles.k + 1) % PARTICLES);
  particles.p.set([x, y, z], i * 3);
  particles.v[i] = [vx, vy, vz];
  particles.l[i] = particles.m[i] = life;
  particles.s[i] = sz;
  particles.g[i] = gr;
  particles.c.set([c[0], c[1], c[2], a], i * 4);
  particles.a0[i] = a;
  particles.add[i] = add && add !== 'mud' ? 1 : 0;
  particles.heavy[i] = add ? 1 : 0;
}
export function stepParts(dt) {
  for (let i = 0; i < PARTICLES; i++) {
    if (particles.l[i] <= 0) continue;
    particles.l[i] -= dt;
    const v = particles.v[i];
    if (particles.heavy[i]) v[1] -= 14 * dt;
    for (let j = 0; j < 3; j++) particles.p[i * 3 + j] += v[j] * dt;
    particles.s[i] += particles.g[i] * dt;
    particles.c[i * 4 + 3] = particles.a0[i] * max(0, particles.l[i] / particles.m[i]);
  }
  for (const k of ['position', 'col', 'sz', 'ad']) pg.attributes[k].needsUpdate = true;
}
export const SKIDS = 700,
  skidPositions = new Float32Array(SKIDS * 18),
  skidGeometry = new THREE.BufferGeometry();
skidGeometry.setAttribute('position', new THREE.BufferAttribute(skidPositions, 3));
let skidIndex = 0;
export const skidLast = [null, null];
export const skidMesh = new THREE.Mesh(
  skidGeometry,
  new THREE.MeshBasicMaterial({
    color: '#0b0c0d',
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    side: 2,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  }),
);
skidMesh.frustumCulled = false;
scene.add(skidMesh);
export function skid(w, x, y, z, rx, rz) {
  const a = [x - rx * 0.13, y, z - rz * 0.13],
    b = [x + rx * 0.13, y, z + rz * 0.13],
    p = skidLast[w];
  if (p) {
    if (hypot(p[0][0] - a[0], p[0][2] - a[2]) < 0.5) return;
    skidPositions.set([...p[0], ...p[1], ...a, ...p[1], ...b, ...a], skidIndex * 18);
    skidIndex = (skidIndex + 1) % SKIDS;
    skidGeometry.attributes.position.needsUpdate = true;
  }
  skidLast[w] = [a, b];
}
