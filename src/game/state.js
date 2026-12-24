import * as THREE from 'three';
import { game } from '../core/game.js';
import { PI, store } from '../core/util.js';
import { AMBIENCES, CARS } from '../config/data.js';
import { scene } from '../render/renderer.js';
import { matrix4 } from '../world/geometry.js';
import { flameMat } from '../cars/model.js';

/* ---------- Estado ---------- */
export let settings = store.get('sel', { car: 0, col: 0, mode: 'story', amb: 'tarde' });
game.state = 'menu';
game.paused = false;
game.time = 0;
game.raceTime = 0;
game.countdown = 0;
game.agents = [];
game.cameraMode = 0;
game.shake = 0;
game.messageTime = 0;
game.popupTime = 0;
game.mode = 'race';
game.lapTime = 0;
game.laps = [];
game.heat = 1;
game.busted = 0;
game.nextRoadblock = 0;
game.score = 0;
game.driftTotal = 0;
game.slow = 1;
game.menuView = 0;
game.autopilot = false;
settings.dif ??= 1;
if (!CARS[settings.car] || !AMBIENCES[settings.amb])
  settings = { car: 0, col: 0, mode: 'race', amb: 'tarde', dif: 1 };
/* con lluvia, la tierra del atajo se vuelve lodo */
export const isWet = () => !!AMBIENCES[settings.amb].wet;
export const player = {
  x: 0,
  z: 0,
  y: 0,
  h: 0,
  vx: 0,
  vz: 0,
  i: 0,
  s: 0,
  d: 0,
  prog: 0,
  st: 0,
  drift: false,
  slip: 0,
  nitro: 50,
  pts: 0,
  roll: 0,
  pitch: 0,
  vf: 0,
  boost: false,
  car: null,
  spec: CARS[0],
  hit: 0,
  offT: 0,
};
export const beamMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: 2,
    blending: THREE.AdditiveBlending,
    vertexShader:
      'varying float z;varying vec3 n,e;void main(){z=uv.y;vec4 p=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);e=normalize(-p.xyz);gl_Position=projectionMatrix*p;}',
    fragmentShader:
      'varying float z;varying vec3 n,e;void main(){float a=pow(clamp(z,0.,1.),2.2)*pow(abs(dot(n,e)),1.8);gl_FragColor=vec4(vec3(1.,.93,.78)*a*.11,1.);}',
  }),
  beamGeo = (() => {
    const L = [-0.58, 0.58].map((x) => ({
        g: new THREE.CylinderGeometry(0.1, 2.1, 15, 20, 1, true),
        m: matrix4(x, -0.3, 7.5, -PI / 2 + 0.0, 0, 0),
      })),
      P0 = [],
      N0 = [],
      U0 = [];
    for (const { g, m } of L) {
      const q = g.toNonIndexed().applyMatrix4(m);
      P0.push(...q.attributes.position.array);
      N0.push(...q.attributes.normal.array);
      U0.push(...q.attributes.uv.array);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P0, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(N0, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(U0, 2));
    return g;
  })();
export const flames = [0, 1].map(() => {
  const m = new THREE.Mesh(
    new THREE.ConeGeometry(0.12, 1, 10, 1, true).rotateX(-PI / 2).translate(0, 0, -0.5),
    flameMat,
  );
  m.visible = false;
  return m;
});
export const headlight = new THREE.SpotLight('#ffeccb', 0, 110, 0.5, 0.6, 1.1);
scene.add(headlight, headlight.target);
