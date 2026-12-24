import * as THREE from 'three';
import { abs, clamp } from '../core/util.js';
import { game } from '../core/game.js';
import { AMBIENCES } from '../config/data.js';
import { gl, scene } from '../render/renderer.js';
import { deltaS, trackAt } from '../world/track.js';
import { cutAt } from '../world/shortcut.js';
import { player, settings } from '../game/state.js';

/* ---------- Sombra del carro que cae ---------- */
/*
 * Es la silueta de verdad del carro, vista desde arriba. En lo alto es grande y borrosa; al bajar se encoge, se
 * oscurece y se define, hasta juntarse con el carro. En el salto a la autopista está donde vas a caer, así que
 * también sirve para apuntar: se pone roja si ahí va a haber un carro.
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
    glow: { value: 0 },
    edge: { value: new THREE.Color(0.3, 0.36, 0.42) },
    tint: { value: new THREE.Color() },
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
      fragmentShader: `varying vec2 q;uniform sampler2D shape;uniform float soft,dark,glow;uniform vec3 edge,tint;
        void main(){
          float a=0.,w=0.;vec2 m=soft/vec2(${WIDE.toFixed(1)},${LONG.toFixed(1)});
          for(int i=0;i<28;i++){float f=float(i),r=sqrt((f+.5)/28.),t=f*2.39996;vec2 u=q+vec2(cos(t),sin(t))*r*m;
            float k=1.-.55*r;if(u.x>0.&&u.x<1.&&u.y>0.&&u.y<1.)a+=texture2D(shape,u).r*k;w+=k;}
          a/=w;
          float rim=4.*a*(1.-a)*glow,body=a*dark,al=body+rim*(1.-body);
          if(al<.004)discard;
          gl_FragColor=vec4((edge*rim+tint*body*(1.-rim))/max(al,.001),al);
        }`,
    }),
  );
shadow.visible = false;
shadow.renderOrder = 2;
scene.add(shadow);
const FREE = new THREE.Color(0, 0, 0),
  TAKEN = new THREE.Color(0.34, 0.01, 0.006),
  spot = {};
/** Dónde y cuándo se cae: `left` son los segundos que faltan. */
export function landingSpot(l) {
  const left = l.T - l.t;
  return { left, s: player.s + l.along * left, d: l.lane };
}
/** ¿Va a haber un carro ahí al momento de caer? */
export const landingTaken = ({ left, s, d }) =>
  game.agents.some((a) => !a.cut && !a.w && abs(deltaS(a.s + a.v * left - s)) < 6.5 && abs(a.d - d) < 2.5);
export function showLanding() {
  const l = player.leap,
    on = l || (player.air && player.hy > 0.2);
  const fresh = drawn !== player.car;
  shadow.visible = !!on || fresh;
  /* se prepara al estrenar el carro, invisible y bajo él: hacerlo al despegar trababa el primer salto */
  if (fresh) {
    snapshot(player.car);
    uniforms.dark.value = uniforms.glow.value = 0;
    shadow.position.copy(player.car.g.position);
  }
  if (!on) return;
  let o, far;
  if (l) {
    const p = landingSpot(l);
    o = trackAt(p.s, p.d, spot);
    far = clamp(p.left / 1.5, 0, 1);
    const taken = landingTaken(p);
    uniforms.tint.value.copy(taken ? TAKEN : FREE);
    /* de noche una sombra no se ve sola: un filo apenas más claro la separa del asfalto */
    uniforms.glow.value = AMBIENCES[settings.amb].star ? 0.07 : 0;
    /* se acomoda como viene el carro: el volante la gira un poco */
    shadow.rotation.set(-Math.atan(o.sl), o.h - l.steer * 0.12, 0, 'YXZ');
  } else {
    /* cualquier otro salto: la sombra va justo debajo */
    o = player.cut ? cutAt(player.s, player.d, spot) : trackAt(player.s, player.d, spot);
    far = clamp(player.hy / 6, 0, 1);
    uniforms.glow.value = 0;
    uniforms.tint.value.copy(FREE);
    shadow.rotation.set(-Math.atan(o.sl), player.h, 0, 'YXZ');
  }
  shadow.position.set(o.x, o.y + 0.05, o.z);
  shadow.scale.setScalar(1 + 0.35 * far);
  uniforms.soft.value = 0.1 + 0.85 * far;
  uniforms.dark.value = 0.94 - 0.36 * far;
}
