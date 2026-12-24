import * as THREE from 'three';
import { game } from '../core/game.js';
import { PI, color3, cos, floor, sin, vec3 } from '../core/util.js';
import { AMBIENCES } from '../config/data.js';
import { cam, gl, hemi, scene, sea, seaUniforms, sky, skyUniforms, sun, sunDir } from '../render/renderer.js';
import { outputPass } from '../render/post.js';
import { atB, hash2, trackAt, trackLength, wrapS } from '../world/track.js';
import { wetnessUniform } from '../world/textures.js';
import { puddleUniform } from '../world/ground.js';
import { facadeMats, roomUniform, shopMat } from '../world/city.js';
import { leafUniforms } from '../world/vegetation.js';
import {
  birdUniforms,
  bulbMat,
  farUniforms,
  haloUniforms,
  lightConeMat,
  lightPoolMat,
  splash,
} from '../world/scenery.js';
import { nightUniform } from '../cars/model.js';
import { particlePoints, skidMesh } from '../fx/particles.js';
import { headlight, player, settings } from './state.js';
import { cull } from './loop.js';

export const smokeColor = [0.6, 0.58, 0.55],
  pmrem = new THREE.PMREMGenerator(gl);
let envTarget;
/* lluvia alrededor de la cámara */
export const rainUniforms = { t: { value: 0 }, c: { value: vec3(0, 0, 0) }, v: { value: vec3(0, 0, 0) } };
export const rain = (() => {
  const n = 2600,
    p = new Float32Array(n * 6),
    e = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const a = [Math.random(), Math.random(), Math.random()];
    p.set([...a, ...a], i * 6);
    e[i * 2 + 1] = 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('e', new THREE.BufferAttribute(e, 1));
  const o = new THREE.LineSegments(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: rainUniforms,
      vertexShader:
        'attribute float e;uniform float t;uniform vec3 c,v;varying float a;void main(){vec3 b=vec3(34.,20.,34.),q=position*b+vec3(t*2.,-t*(19.+position.x*6.),0.);q=mod(q-c,b)-b*.5+c;vec3 f=vec3(2.,-22.,0.)-v;q+=f*e*.022;a=.2*(1.-e*.7);gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);}',
      fragmentShader: 'varying float a;void main(){gl_FragColor=vec4(.8,.86,.9,a);}',
    }),
  );
  o.frustumCulled = false;
  o.visible = false;
  scene.add(o);
  return o;
})();
/* sondas: la pintura refleja la calle real donde está cada carro */
export const PROBES = 8,
  probes = Array(PROBES).fill(null);
let probeQueue = [],
  probeWait = 0;
const probeTarget = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType }),
  probeCamera = new THREE.CubeCamera(0.5, 1600, probeTarget);
export function probeStep() {
  if (!probeQueue.length || !game.highQuality || game.state == 'run' || (probeWait = (probeWait + 1) % 3))
    return;
  const i = probeQueue.shift(),
    o = trackAt(((i + 0.5) / PROBES) * trackLength, 0, atB);
  probeCamera.position.set(o.x, o.y + 1.6, o.z);
  const hid = [
    particlePoints,
    skidMesh,
    rain,
    ...(player.car ? [player.car.g] : []),
    ...game.agents.map((a) => a.car.g),
  ].map((x) => [x, x.visible]);
  hid.forEach((h) => (h[0].visible = false));
  sky.position.copy(probeCamera.position);
  sea.position.set(o.x, 0, o.z);
  const cu = cam.position.clone();
  cam.position.copy(probeCamera.position);
  cull();
  const au0 = gl.shadowMap.autoUpdate;
  gl.shadowMap.autoUpdate = false;
  probeCamera.update(gl, scene);
  const n = pmrem.fromCubemap(probeTarget.texture);
  if (probes[i]) probes[i].dispose();
  probes[i] = n;
  gl.shadowMap.autoUpdate = au0;
  cam.position.copy(cu);
  cull();
  sky.position.copy(cam.position);
  hid.forEach((h) => (h[0].visible = h[1]));
}
export const probeAt = (s) =>
  game.highQuality ? probes[floor((wrapS(s) / trackLength) * PROBES) % PROBES]?.texture || null : null;
export function setAmbience() {
  const a = AMBIENCES[settings.amb];
  sunDir.set(...a.sd).normalize();
  skyUniforms.cov.value = a.cov;
  game.godRays = a.ray;
  outputPass.uniforms.sat.value = a.sat;
  rain.visible = splash.visible = !!a.wet;
  skyUniforms.top.value.set(a.top);
  skyUniforms.mid.value.set(a.mid);
  skyUniforms.hor.value.set(a.hor);
  skyUniforms.sc.value.set(a.sun);
  skyUniforms.star.value = a.star;
  sun.color.set(a.sun);
  sun.intensity = a.si;
  hemi.color.set(a.hs);
  hemi.groundColor.set(a.hg);
  hemi.intensity = a.hi;
  scene.fog.color.set(a.fog);
  scene.fog.density = a.fd;
  seaUniforms.fc.value.set(a.fog);
  seaUniforms.fd.value = a.fd;
  seaUniforms.col.value.set(a.sea);
  seaUniforms.col2.value.set(a.se2);
  outputPass.uniforms.gn.value.set(...a.gn);
  outputPass.uniforms.sh.value.set(...a.sh);
  wetnessUniform.value = a.wet ? 1 : 0;
  leafUniforms.wet.value = a.wet ? 1 : 0;
  leafUniforms.sd.value.copy(sunDir);
  leafUniforms.sc.value.set(a.sun).multiplyScalar(a.wet ? 0.1 : a.si);
  haloUniforms.v.value = a.star ? 1 : a.lamp ? 0.75 : 0;
  lightConeMat.visible = !!a.lamp;
  birdUniforms.v.value = a.star || a.wet ? 0 : 1;
  farUniforms.k.value = a.star ? 0.2 : 1;
  facadeMats.forEach((m) => (m.emissiveIntensity = a.em * 0.8));
  shopMat.emissiveIntensity = a.lamp ? 1.3 : 0.3;
  nightUniform.value = a.lamp || 0;
  puddleUniform.value = a.wet ? 1.5 : a.star ? 0.8 : 0;
  roomUniform.value = a.star ? 0.004 : a.wet ? 0.05 : a.sd[1] > 0.5 ? 0.16 : 0.1;
  outputPass.uniforms.e.value = a.exp;
  smokeColor.splice(0, 3, ...(a.star ? [0.13, 0.14, 0.16] : a.wet ? [0.4, 0.42, 0.44] : [0.6, 0.58, 0.55]));
  lightPoolMat.opacity = a.star ? 0.16 : a.lamp ? 0.05 : 0;
  bulbMat.color.set('#ffd9a0').multiplyScalar(a.lamp ? 4 : 0.8);
  headlight.intensity = a.star ? 260 : a.lamp ? 70 : 0;
  const s = new THREE.Scene();
  s.add(sky);
  const gm = new THREE.MeshBasicMaterial({ color: color3(a.hg).multiplyScalar(a.star ? 0.12 : 0.3) }),
    gd = new THREE.Mesh(new THREE.CircleGeometry(3000, 32).rotateX(-PI / 2), gm);
  gd.position.y = -60;
  s.add(gd);
  const bm = new THREE.MeshBasicMaterial({ color: color3(a.mid).multiplyScalar(a.star ? 0.35 : 0.28) });
  for (let i = 0; i < 26; i++) {
    const q = (i / 26) * 2 * PI;
    if (cos(q) * sunDir.x + sin(q) * sunDir.z > 0.55) continue;
    const h = 90 + hash2(i, 3) * 230,
      b = new THREE.Mesh(new THREE.BoxGeometry(120, h, 120), bm);
    b.position.set(cos(q) * 900, h / 2 - 60, sin(q) * 900);
    s.add(b);
  }
  if (a.star)
    for (let i = 0; i < 10; i++) {
      const l = new THREE.Mesh(
        new THREE.BoxGeometry(60, 14, 14),
        new THREE.MeshBasicMaterial({ color: color3('#ffd09a').multiplyScalar(9) }),
      );
      l.position.set((i % 2 ? 1 : -1) * 170, 150, (i - 5) * 150);
      s.add(l);
    }
  sky.position.set(0, 0, 0);
  if (envTarget) envTarget.dispose();
  envTarget = pmrem.fromScene(s, 0, 1, 4000);
  scene.environment = envTarget.texture;
  scene.add(sky);
  const c0 = floor((wrapS(player.s) / trackLength) * PROBES);
  probes.forEach((p, i) => {
    if (p) p.dispose();
    probes[i] = null;
  });
  probeQueue = [...Array(PROBES).keys()].map((i) => (i + c0) % PROBES);
}
