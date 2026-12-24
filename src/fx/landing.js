import * as THREE from 'three';
import { abs, clamp, cos, sin } from '../core/util.js';
import { game } from '../core/game.js';
import { gl, scene } from '../render/renderer.js';
import { deltaS } from '../world/track.js';
import { cutFloor, kickerAt } from '../world/shortcut.js';
import { floorAt } from '../physics/world.js';
import { player } from '../game/state.js';

/* ---------- Sombra del carro que cae ---------- */
/*
 * Es la silueta de verdad del carro, vista desde arriba, y va siempre en el piso justo debajo de él. En lo alto
 * no se ve; al bajar va apareciendo, se encoge y se define, hasta juntarse con el carro donde cae.
 */
const WIDE = 5,
  LONG = 7.5, // metros que cubre la sombra, con espacio para el borde difuso
  mask = new THREE.WebGLRenderTarget(128, 192),
  topView = new THREE.OrthographicCamera(-WIDE / 2, WIDE / 2, LONG / 2, -LONG / 2, 0.1, 30),
  flat = new THREE.MeshBasicMaterial({ color: '#fff', side: 2 }),
  LAYER = 7;
topView.layers.set(LAYER);
let drawn = null;
/* le toma la foto al carro desde arriba, una sola vez por carro */
function snapshot(car) {
  if (drawn === car) return;
  drawn = car;
  const g = car.g,
    p = g.position.clone(),
    r = g.rotation.clone(),
    hide = [car.sh, car.beam].filter(Boolean),
    was = hide.map((m) => m.visible),
    { background, environment, fog } = scene,
    auto = gl.shadowMap.autoUpdate,
    target = gl.getRenderTarget(),
    color = gl.getClearColor(new THREE.Color()),
    alpha = gl.getClearAlpha();
  hide.forEach((m) => (m.visible = false));
  g.position.set(0, 0, 0);
  g.rotation.set(0, 0, 0);
  g.updateMatrixWorld(true);
  g.traverse((m) => m.layers.enable(LAYER));
  topView.position.set(0, 15, 0);
  topView.up.set(0, 0, 1);
  topView.lookAt(0, 0, 0);
  scene.overrideMaterial = flat;
  scene.background = scene.environment = scene.fog = null;
  gl.shadowMap.autoUpdate = false;
  gl.setRenderTarget(mask);
  gl.setClearColor(0x000000, 0);
  gl.clear();
  gl.render(scene, topView);
  gl.setRenderTarget(target);
  gl.setClearColor(color, alpha);
  gl.shadowMap.autoUpdate = auto;
  Object.assign(scene, { background, environment, fog, overrideMaterial: null });
  g.traverse((m) => m.layers.disable(LAYER));
  g.position.copy(p);
  g.rotation.copy(r);
  g.updateMatrixWorld(true);
  hide.forEach((m, i) => (m.visible = was[i]));
}
const uniforms = {
    shape: { value: mask.texture },
    soft: { value: 1 }, // metros de borde difuso
    dark: { value: 0.5 },
  },
  shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(WIDE, LONG).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      side: 2,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      /* la foto se tomó mirando hacia abajo, con la trompa arriba y la izquierda del carro a la izquierda */
      vertexShader: `varying vec2 q;void main(){q=vec2(.5-position.x/${WIDE.toFixed(1)},.5+position.z/${LONG.toFixed(1)});gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 q;uniform sampler2D shape;uniform float soft,dark;
        void main(){
          float a=0.,w=0.;vec2 m=soft/vec2(${WIDE.toFixed(1)},${LONG.toFixed(1)});
          for(int i=0;i<28;i++){float f=float(i),r=sqrt((f+.5)/28.),t=f*2.39996;vec2 u=q+vec2(cos(t),sin(t))*r*m;
            float k=1.-.55*r;if(u.x>0.&&u.x<1.&&u.y>0.&&u.y<1.)a+=texture2D(shape,u).r*k;w+=k;}
          a*=dark/w;
          if(a<.004)discard;
          gl_FragColor=vec4(0.,0.,0.,a);
        }`,
    }),
  );
shadow.visible = false;
shadow.renderOrder = 2;
scene.add(shadow);
/** Dónde y cuándo se cae: `left` son los segundos que faltan. */
export function landingSpot(l) {
  const left = l.T - l.t;
  return { left, s: player.s + l.along * left, d: l.lane };
}
/** ¿Va a haber un carro ahí al momento de caer? */
export const landingTaken = ({ left, s, d }) =>
  game.agents.some((a) => !a.cut && !a.w && abs(deltaS(a.s + a.v * left - s)) < 6.5 && abs(a.d - d) < 2.5);
/* lo que haya debajo del carro: una rampa, el canal, la vía o la tierra */
function floorUnder(x, z) {
  const k = kickerAt(x, z);
  if (k) return k.k.y + k.y;
  return (player.cut ? cutFloor(x, z) : null) ?? floorAt(player.i, player.cut ? 99 : player.d, x, z);
}
const HIDDEN = 9; // metros de altura a los que la sombra ya no se nota
/** Lo que se ve de la sombra ahora mismo: para las pruebas. */
export const shadowNow = () => ({
  x: shadow.position.x,
  z: shadow.position.z,
  y: shadow.position.y,
  dark: shadow.visible ? uniforms.dark.value : 0,
});
export function showLanding() {
  const on = player.leap || (player.air && player.hy > 0.2),
    fresh = drawn !== player.car;
  shadow.visible = !!on || fresh;
  /* se prepara al estrenar el carro, invisible y bajo él: hacerlo al despegar trababa el primer salto */
  if (fresh) {
    snapshot(player.car);
    uniforms.dark.value = 0;
    shadow.position.copy(player.car.g.position);
  }
  if (!on) return;
  const { x, z, h } = player,
    y = floorUnder(x, z),
    far = clamp((player.y - y) / HIDDEN, 0, 1);
  shadow.visible = far < 1;
  if (far == 1) return;
  const slope = (floorUnder(x + sin(h) * 2, z + cos(h) * 2) - floorUnder(x - sin(h) * 2, z - cos(h) * 2)) / 4;
  shadow.position.set(x, y + 0.05, z);
  shadow.rotation.set(-Math.atan(clamp(slope, -0.6, 0.6)), h, 0, 'YXZ');
  shadow.scale.setScalar(1 + 0.4 * far);
  uniforms.soft.value = 0.1 + 0.9 * far;
  uniforms.dark.value = 0.93 * (1 - far) ** 0.85;
}
