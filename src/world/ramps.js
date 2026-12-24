import * as THREE from 'three';
import { PI, abs, hypot, max, min, randRange } from '../core/util.js';
import { scene } from '../render/renderer.js';
import { STEP, TRACK_N, atA, curvature, deltaS, trackAt, trackLength, wrapIndex, wrapS } from './track.js';
import { canvasTexture, speckle } from './textures.js';
import { box, cyl, matrix4, merge, vertexColorMat } from './geometry.js';
import { instancedChunks } from './instances.js';
import { shortcut } from './shortcut.js';
import { tunnelEnd, tunnelStart } from './scenery.js';

/* junto a un atajo no van rampas: taparían la entrada y frenarían solo a los que siguen por la vía */
const besideCut = (s) => s > shortcut.s0 - 110 && s < shortcut.s1 + 40;
/* ---------- Acción: vuelcos, rampas y cámara lenta ---------- */
/* rampas de obra en las rectas; el mismo cálculo sirve para el jugador y para el tráfico */
export const RAMP_LEN = 11,
  RAMP_HEIGHT = 1.45,
  ramps = [];
{
  let last = -9e9;
  for (let i = 0; i < TRACK_N && ramps.length < 6; i++) {
    const s = i * STEP;
    if (
      s < 230 ||
      s > trackLength - 330 ||
      s - last < 560 ||
      (i > tunnelStart - 45 && i < tunnelEnd + 8) ||
      besideCut(s)
    )
      continue;
    let ok = true;
    for (let j = -14; j < 48 && ok; j++) if (abs(curvature[wrapIndex(i + j)]) > 0.0052) ok = false;
    if (ok) {
      ramps.push({ s, d: ramps.length % 2 ? -4.5 : 4.5 });
      last = s;
    }
  }
  const tx = canvasTexture(256, 256, (g) => {
      g.fillStyle = '#8a6a45';
      g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 8; i++) {
        g.fillStyle = ['#93724c', '#7f6040', '#9b7b54'][i % 3];
        g.fillRect(0, i * 32, 256, 30);
        g.fillStyle = 'rgba(20,14,8,.7)';
        g.fillRect(0, i * 32 + 30, 256, 2);
        for (const x of [12, 240]) {
          g.beginPath();
          g.arc(x, i * 32 + 15, 3, 0, 7);
          g.fill();
        }
      }
      speckle(g, 256, 256, 3000, 30, 140, 0.18, 4);
      g.fillStyle = 'rgba(20,20,22,.4)';
      g.fillRect(52, 0, 26, 256);
      g.fillRect(178, 0, 26, 256);
      g.fillStyle = '#f3ead8';
      g.beginPath();
      g.moveTo(128, 40);
      g.lineTo(168, 96);
      g.lineTo(140, 96);
      g.lineTo(140, 200);
      g.lineTo(116, 200);
      g.lineTo(116, 96);
      g.lineTo(88, 96);
      g.fill();
    }),
    st = canvasTexture(256, 32, (g) => {
      g.fillStyle = '#f2b21c';
      g.fillRect(0, 0, 256, 32);
      g.fillStyle = '#17191b';
      for (let i = -1; i < 9; i++) {
        g.beginPath();
        g.moveTo(i * 32, 32);
        g.lineTo(i * 32 + 16, 32);
        g.lineTo(i * 32 + 32, 0);
        g.lineTo(i * 32 + 16, 0);
        g.fill();
      }
    });
  const top = new THREE.MeshStandardMaterial({ map: tx, roughness: 0.9, side: 2 }),
    side = new THREE.MeshStandardMaterial({ map: st, roughness: 0.6, side: 2 }),
    w = 2.3,
    an = Math.atan(RAMP_HEIGHT / RAMP_LEN),
    hyp = hypot(RAMP_LEN, RAMP_HEIGHT);
  for (const r of ramps) {
    const o = trackAt(r.s + RAMP_LEN / 2, r.d, atA),
      g = new THREE.Group(),
      a = new THREE.Mesh(new THREE.PlaneGeometry(w * 2, hyp).rotateX(-PI / 2).rotateY(PI), top);
    a.rotation.x = -an;
    a.position.y = RAMP_HEIGHT / 2 + 0.02;
    g.add(a);
    for (const s of [-1, 1]) {
      const q = new THREE.BufferGeometry();
      q.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(
          [s * w, 0, -RAMP_LEN / 2, s * w, 0, RAMP_LEN / 2, s * w, RAMP_HEIGHT, RAMP_LEN / 2],
          3,
        ),
      );
      q.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 2, 1], 2));
      q.computeVertexNormals();
      g.add(new THREE.Mesh(q, side));
    }
    const b = new THREE.Mesh(new THREE.PlaneGeometry(w * 2, RAMP_HEIGHT), side);
    b.position.set(0, RAMP_HEIGHT / 2, RAMP_LEN / 2);
    g.add(b);
    const legs = new THREE.Mesh(
      merge(
        [-1, 1]
          .map((s) => box(0.14, 1.25, 0.14, s * (w + 0.25), 0.6, -RAMP_LEN / 2 - 0.5, '#e9e2d4'))
          .concat(
            [-1, 1].map((s) => box(0.34, 0.34, 0.1, s * (w + 0.25), 1.35, -RAMP_LEN / 2 - 0.5, '#ff8a1f')),
          ),
      ),
      vertexColorMat,
    );
    g.add(legs);
    g.traverse((m) => {
      if (m.isMesh) m.castShadow = m.receiveShadow = true;
    });
    g.position.set(o.x, o.y + 0.02, o.z);
    g.rotation.set(-Math.atan(o.sl), o.h, 0, 'YXZ');
    scene.add(g);
  }
}
/* ---------- Conos y tanques en la vía ---------- */
export const props = [];
{
  const cone = merge([
      box(0.46, 0.05, 0.46, 0, 0.025, 0, '#22262a'),
      cyl(0.045, 0.19, 0.68, 0, 0.39, 0, '#ff6a1f', 0, 0, 18),
      cyl(0.105, 0.135, 0.13, 0, 0.42, 0, '#f8f4ea', 0, 0, 18),
      cyl(0.072, 0.09, 0.08, 0, 0.58, 0, '#f8f4ea', 0, 0, 18),
    ]),
    drum = merge([
      cyl(0.29, 0.31, 1, 0, 0.5, 0, '#ff6a1f', 0, 0, 22),
      cyl(0.302, 0.306, 0.15, 0, 0.62, 0, '#f8f4ea', 0, 0, 22),
      cyl(0.308, 0.312, 0.15, 0, 0.3, 0, '#f8f4ea', 0, 0, 22),
      cyl(0.31, 0.31, 0.05, 0, 1.0, 0, '#1f2427', 0, 0, 22),
      box(0.12, 0.1, 0.05, 0, 1.08, 0, '#ffb02e'),
    ]),
    crate = merge([
      box(0.8, 0.62, 0.8, 0, 0.31, 0, '#a9814f'),
      ...[-0.41, 0.41].flatMap((x) => [
        box(0.03, 0.1, 0.84, x, 0.1, 0, '#7c5b35'),
        box(0.03, 0.1, 0.84, x, 0.52, 0, '#7c5b35'),
      ]),
      ...[-0.41, 0.41].flatMap((z) => [
        box(0.84, 0.1, 0.03, 0, 0.1, z, '#7c5b35'),
        box(0.84, 0.1, 0.03, 0, 0.52, z, '#7c5b35'),
      ]),
    ]);
  const K3 = {
      cono: [cone, 0.24, 0.72, 0.24, 0.004, 0.13],
      tanque: [drum, 0.32, 1.05, 0.5, 0.022, 0.09],
      caja: [crate, 0.52, 0.66, 0.33, 0.016, 0.12],
    },
    L = { cono: [], tanque: [], caja: [] };
  const put = (k, s, d) => {
    const o = trackAt(s, d, atA),
      e = { m: matrix4(o.x, o.y + 0.01, o.z, -Math.atan(o.sl) * 0, o.h + randRange(-0.2, 0.2)), h: K3[k][3] };
    L[k].push(e);
    const p = {
      k,
      e,
      s: wrapS(s),
      d,
      x: o.x,
      y: o.y,
      z: o.z,
      r: K3[k][1],
      h2: K3[k][2],
      m: K3[k][4],
      up: K3[k][5],
      b: null,
    };
    e.prop = p;
    props.push(p);
  };
  /* embudo antes de cada rampa, y obras en la orilla */
  for (const r of ramps) {
    const sd = r.d > 0 ? 1 : -1;
    for (let i = 0; i < 5; i++) put('cono', r.s - 6 - i * 6, r.d - sd * (3.1 + i * 0.12));
    for (const x of [-1, 1]) put('tanque', r.s - 1.6, r.d + x * 2.95);
  }
  for (let i = 0, s = 330; s < TRACK_N * STEP - 200; s += randRange(190, 330), i++) {
    if (ramps.some((r) => abs(deltaS(r.s - s)) < 70) || abs(curvature[wrapIndex((s / STEP) | 0)]) > 0.009)
      continue;
    const sd = i % 2 ? 1 : -1,
      t = i % 3;
    if (t == 0) for (let j = 0; j < 5; j++) put('cono', s + j * 4.5, sd * (8.1 - abs(j - 2) * -0.12));
    else if (t == 1) {
      put('tanque', s, sd * 8.1);
      put('tanque', s + 3.4, sd * 7.9);
      put('cono', s - 5, sd * 8.2);
      put('cono', s + 8, sd * 8.2);
    } else {
      put('caja', s, sd * 8.05);
      put('caja', s + 1.05, sd * 8.1);
      put('cono', s - 4, sd * 8);
    }
  }
  for (const k in L) instancedChunks([[K3[k][0], vertexColorMat]], L[k], 210, true);
  /* los que cayeron en un atajo no se dibujaron: tampoco se pueden chocar */
  for (let i = props.length - 1; i >= 0; i--) if (!props[i].e.ref) props.splice(i, 1);
}
const rampHeight = (s, d) => {
  for (const r of ramps) {
    const x = deltaS(s - r.s);
    if (x >= 0 && x <= RAMP_LEN && abs(d - r.d) < 2.5) return (x / RAMP_LEN) * RAMP_HEIGHT;
  }
  return 0;
};
/* altura de cualquier carro: sube la rampa, vuela y cae. Devuelve 1 al despegar y 2 al caer */
export function stepHeight(o, s, d, v, dt) {
  let h = rampHeight(s, d);
  if (!o.air && h - (o.hy || 0) > 0.45) h = 0;
  if (!o.air) {
    if (h > 0) {
      o.hy = h;
      o.vy = min(6.8, (max(0, v) * RAMP_HEIGHT) / RAMP_LEN);
    } else if (o.hy > 0.3) {
      o.air = true;
      return 1;
    } else o.hy = 0;
  } else {
    o.vy -= 12.5 * dt;
    o.hy += o.vy * dt;
    if (o.hy <= h) {
      o.hy = h;
      o.air = false;
      return 2;
    }
  }
  return 0;
}
