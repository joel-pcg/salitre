import * as THREE from 'three';
import { PI, abs, cos, floor, max, sin } from '../core/util.js';
import { ROAD_HALF } from '../config/data.js';
import { track } from '../config/tracks.js';
import { scene } from '../render/renderer.js';
import { ground, trackAt } from './track.js';
import { canvasTexture } from './textures.js';
import { box, cyl, matrix4, merge, vertexColorMat } from './geometry.js';
import { solidPosts } from './solids.js';
import { instancedChunks } from './instances.js';
import { haloUniforms } from './scenery.js';
import { windUniform } from './vegetation.js';
import { makeRand } from './shortcutKit.js';
import {
  cityBatches,
  glowMat,
  nightLit,
  paintedMat,
  paneMat,
  place,
  putAd,
  putBlock,
  putBox,
  rgb,
  tallPalm,
  write,
} from './cityKit.js';

/* ---------- La costa: playa ancha, casetas de salvavidas y el muelle con su rueda ---------- */
const FROM = 3960,
  TO = 4700; // metros de la vía que dan a la playa
function buildCoast() {
  const R = makeRand(31415),
    { pier, huts } = track.zones,
    CANDY = ['#e4553f', '#f2b705', '#12a596', '#f6efe2', '#e58fb0', '#3f86c4'];
  const add = (geo, mat, x = 0, y = 0, z = 0, a = 0, shadow = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.y = a;
    m.castShadow = shadow;
    m.receiveShadow = true;
    scene.add(m);
    return m;
  };
  const board = (w, h, draw) => {
    const t = canvasTexture(w, h, draw, false);
    return nightLit(
      new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: '#fff', roughness: 0.6, side: 2 }),
    );
  };

  /* ---------- El muelle ---------- */
  {
    const { z, from, to, name } = pier,
      W = 15, // medio ancho
      Y = 6.4,
      len = from - to,
      P = [],
      G = [],
      V = [],
      mid = (from + to) / 2;
    P.push(box(len, 0.7, W * 2, mid, Y - 0.35, z, '#a88762'));
    for (let x = from - 2; x > to; x -= 3.2) P.push(box(0.12, 0.04, W * 2, x, Y + 0.01, z, '#7d6244'));
    for (let x = from - 8; x > to; x -= 11)
      for (const d of [-W + 1.5, 0, W - 1.5])
        P.push(cyl(0.42, 0.5, 18, x, Y - 9.4, z + d, '#6a533c', 0, 0, 8));
    for (const s of [-1, 1]) {
      for (let x = from; x >= to; x -= 4) P.push(box(0.16, 1.2, 0.16, x, Y + 0.6, z + s * W, '#f1ebdf'));
      for (const y of [0.55, 1.2]) P.push(box(len, 0.1, 0.12, mid, Y + y, z + s * W, '#f1ebdf'));
      /* guirnalda de bombillos de poste a poste */
      for (let x = from - 6; x > to + 18; x -= 18) {
        P.push(cyl(0.09, 0.12, 6, x, Y + 3, z + s * (W - 0.4), '#3c5a62', 0, 0, 8));
        for (let i = 0; i < 9; i++)
          G.push(
            box(
              0.3,
              0.3,
              0.3,
              x - i * 2,
              Y + 5.9 - sin((i / 9) * PI) * 1.3,
              z + s * (W - 0.4),
              i % 2 ? '#ffd9a0' : CANDY[i % 6],
            ),
          );
      }
    }
    /* pabellones de colores con techo a rayas */
    for (const [x, w, d, h, c, k] of [
      [from - 34, 18, 13, 6, '#f2d6b0', '#e4553f'],
      [from - 62, 15, 12, 7.5, '#bfe0d8', '#12a596'],
      [from - 88, 13, 12, 5.5, '#f0c3c9', '#7d2bd0'],
      [to + 24, 24, 16, 7, '#f6efe2', '#1d4f8f'],
    ]) {
      P.push(box(w, h, d, x, Y + h / 2, z + 5, c), box(w + 1.2, 0.5, d + 1.2, x, Y + h, z + 5, '#fff6ea'));
      const n = Math.round(w / 1.6);
      for (let i = 0; i < n; i++)
        P.push(
          box(
            w / n,
            0.16,
            3,
            x - w / 2 + ((i + 0.5) * w) / n,
            Y + 3.3,
            z + 5 - d / 2 - 1.3,
            i % 2 ? '#fff6ea' : k,
            -0.32,
          ),
        );
      V.push(box(w * 0.86, 2.3, 0.1, x, Y + 1.7, z + 5 - d / 2 - 0.05, '#fff'));
      for (const y of [h + 0.3, 3.75])
        G.push(box(w + 1, 0.2, 0.2, x, Y + y, z + 5 - d / 2 - 0.65, y > 4 ? '#ffd9a0' : k));
    }
    /* carrusel con techo de cono */
    {
      const x = from - 112,
        g = new THREE.ConeGeometry(8, 4.4, 1, 1, true, 0, PI / 8);
      P.push(
        cyl(7.4, 7.4, 0.5, x, Y + 0.4, z, '#e6cfa6', 0, 0, 24),
        cyl(1.4, 1.4, 5, x, Y + 2.9, z, '#f6efe2', 0, 0, 12),
      );
      for (let i = 0; i < 16; i++) {
        const a = (i * PI) / 8;
        P.push({ g, m: matrix4(x, Y + 7.3, z, 0, a), c: i % 2 ? '#fff6ea' : '#e4553f' });
        P.push(cyl(0.07, 0.07, 4.6, x + cos(a) * 6.2, Y + 2.8, z + sin(a) * 6.2, '#f2b705', 0, 0, 6));
        G.push(
          box(0.35, 0.35, 0.35, x + cos(a) * 7.8, Y + 5.1, z + sin(a) * 7.8, i % 2 ? '#ffd9a0' : '#ff5b8a'),
        );
      }
    }
    /* torre de caída, con franjas encendidas */
    {
      const x = to + 52;
      P.push(box(1.8, 36, 1.8, x, Y + 18, z - 5, '#f6efe2'), box(4.4, 1.6, 4.4, x, Y + 24, z - 5, '#7d2bd0'));
      for (let i = 0; i < 12; i++)
        G.push(box(2, 0.5, 2, x, Y + 3 + i * 2.9, z - 5, i % 2 ? '#8a5bff' : '#35e0d0'));
    }
    add(merge(P), vertexColorMat);
    add(merge(V), paneMat());
    add(merge(G), glowMat(), 0, 0, 0, 0, false);
    /* el nombre, en grande sobre el primer pabellón y en el arco de entrada */
    const title = board(1024, 256, (g, w, h) => {
      g.fillStyle = '#14303a';
      g.beginPath();
      g.roundRect(0, 0, w, h, 60);
      g.fill();
      g.strokeStyle = '#ff5b45';
      g.lineWidth = 14;
      g.beginPath();
      g.roundRect(16, 16, w - 32, h - 32, 46);
      g.stroke();
      write(g, name, w / 2, 190, 190, '#ffe08a', w - 120, 'italic 900', 'center');
    });
    add(new THREE.PlaneGeometry(22, 5.5), title, from - 46, Y + 11, z - 2.6, PI);
    add(new THREE.PlaneGeometry(17, 4.2), title, from - 9, Y + 9.2, z - 1, PI / 2 + 0.75);
    add(
      merge([-1, 1].map((s) => cyl(0.35, 0.45, 9.6, s * 7.4, -4.4, -0.3, '#e4553f', 0, 0, 12))),
      vertexColorMat,
      from - 9,
      Y + 9.2,
      z - 1,
      PI / 2 + 0.75,
    );

    /* ---------- La rueda de la fortuna ---------- */
    {
      const r = 30,
        n = 18,
        hub = [to + 98, Y + r + 4.5, z + 1],
        F = [],
        L = { p: [], u: [] },
        lamp = (x, y, w, h, a, z) => {
          const c = cos(a),
            s = sin(a);
          for (const [i, j] of [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, -1],
            [1, 1],
            [-1, 1],
          ]) {
            const X = (i * w) / 2,
              Yy = (j * h) / 2,
              px = x + X * c - Yy * s,
              py = y + X * s + Yy * c;
            L.p.push(px, py, z);
            L.u.push(Math.hypot(px, py) / r, Math.atan2(py, px) / (2 * PI));
          }
        };
      for (const q of [-1.7, 1.7]) {
        for (let i = 0; i < n * 2; i++) {
          const a = (i / (n * 2)) * 2 * PI,
            seg = (2 * PI * r) / (n * 2) + 0.1;
          F.push(
            box(seg, 0.34, 0.3, cos(a) * r, sin(a) * r, q, '#eef0ec', 0, 0, a + PI / 2),
            box(seg * 0.66, 0.24, 0.24, cos(a) * r * 0.66, sin(a) * r * 0.66, q, '#eef0ec', 0, 0, a + PI / 2),
          );
          for (const s of [-1, 1]) lamp(cos(a) * r, sin(a) * r, seg, 0.5, a + PI / 2, q + s * 0.2);
          for (const s of [-1, 1])
            lamp(cos(a) * r * 0.66, sin(a) * r * 0.66, seg * 0.66, 0.3, a + PI / 2, q + s * 0.2);
        }
        for (let i = 0; i < n; i++) {
          const a = (i / n) * 2 * PI;
          F.push(box(r, 0.2, 0.2, (cos(a) * r) / 2, (sin(a) * r) / 2, q, '#dfe3df', 0, 0, a));
          for (const s of [-1, 1])
            for (let j = 1; j < 14; j++)
              lamp((cos(a) * r * j) / 14, (sin(a) * r * j) / 14, 1.05, 0.34, a, q + s * 0.2);
        }
      }
      F.push(cyl(1.6, 1.6, 4.6, 0, 0, 0, '#e4553f', PI / 2, 0, 20));
      const lights = new THREE.MeshBasicMaterial({ side: 2 });
      /* olas de color que salen del eje hacia afuera */
      lights.onBeforeCompile = (h) => {
        h.uniforms.gV = haloUniforms.v;
        h.uniforms.wT = windUniform;
        h.vertexShader = h.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec2 vL;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvL=uv;');
        h.fragmentShader = h.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec2 vL;uniform float gV,wT;')
          .replace(
            '#include <color_fragment>',
            `float w0=floor(vL.x*14.)/14.*1.1-wT*.32+floor(vL.y*18.+.5)/18.*2.;vec3 hue=.5+.5*cos(6.283*(w0+vec3(0.,.33,.67)));
diffuseColor.rgb=mix(vec3(.85),(hue*hue*2.6+.12)*(.55+.45*sin(wT*2.2-vL.x*9.)),smoothstep(0.,.5,gV));`,
          );
      };
      const lg = new THREE.BufferGeometry();
      lg.setAttribute('position', new THREE.Float32BufferAttribute(L.p, 3));
      lg.setAttribute('uv', new THREE.Float32BufferAttribute(L.u, 2));
      const wheel = new THREE.Group(),
        rim = new THREE.Mesh(merge(F), vertexColorMat),
        bulbs = new THREE.Mesh(lg, lights),
        cabins = new THREE.InstancedMesh(
          merge([
            cyl(1.3, 1.05, 1.5, 0, -2.3, 0, '#ffffff', 0, 0, 12),
            cyl(0.25, 1.6, 0.8, 0, -0.35, 0, '#ffffff', 0, 0, 12),
            cyl(0.07, 0.07, 2, 0, -1, 0, '#cfd3cf', 0, 0, 6),
          ]),
          paintedMat(),
          n,
        );
      wheel.add(rim, bulbs, cabins);
      wheel.position.set(...hub);
      scene.add(wheel);
      cabins.frustumCulled = false;
      for (let i = 0; i < n; i++) cabins.setColorAt(i, rgb(CANDY[i % 6]));
      const m = new THREE.Matrix4(),
        turn = () => {
          const a0 = windUniform.value * 0.11;
          rim.rotation.z = bulbs.rotation.z = a0;
          /* las cabinas dan la vuelta sin voltearse */
          for (let i = 0; i < n; i++) {
            const a = a0 + (i / n) * 2 * PI;
            cabins.setMatrixAt(i, m.makeTranslation(cos(a) * r, sin(a) * r, 0));
          }
          cabins.instanceMatrix.needsUpdate = true;
        };
      turn();
      rim.onBeforeRender = turn;
      rim.castShadow = true;
      /* patas en A */
      const A = [];
      for (const q of [-3.4, 3.4])
        for (const s of [-1, 1])
          A.push(box(0.8, r + 6.5, 0.7, s * 5.6, -(r + 4.5) / 2, q, '#f6efe2', 0, 0, s * 0.385));
      A.push(cyl(0.6, 0.6, 7.4, 0, 0, 0, '#c9ced0', PI / 2, 0, 12));
      add(merge(A), vertexColorMat, ...hub);
    }
  }

  /* ---------- Casetas de salvavidas ---------- */
  {
    const body = merge([
        box(4.4, 2.7, 3.8, 0, 3.8, 0, '#ffffff'),
        box(5.6, 0.25, 5, 0, 5.3, 0, '#fff6ea', 0.09),
        box(6, 0.2, 5.4, 0, 2.4, 0, '#e9e0d0'),
        ...[-2.6, 2.6].flatMap((x) =>
          [-2.2, 2.2].map((z) => cyl(0.14, 0.16, 4.4, x, 0.2, z, '#d8cdb8', 0, 0, 8)),
        ),
        box(5.6, 0.1, 0.1, 0, 3.4, 2.6, '#fff6ea'),
        ...[-2.9, 2.9].map((x) => box(0.1, 0.1, 5, x, 3.4, 0, '#fff6ea')),
        box(1.4, 0.14, 6.6, 1.6, 1.2, -5.4, '#e9e0d0', -0.36),
        cyl(0.05, 0.05, 3, -2.4, 6.6, 0, '#e9e0d0', 0, 0, 6),
        box(1.3, 0.8, 0.05, -1.7, 7.6, 0, '#e4553f'),
        box(0.7, 2.6, 0.16, 2.35, 4, -1, '#f2b705', 0, PI / 2),
      ]),
      glass = merge([
        box(3.4, 1.1, 0.1, 0, 4.2, 1.92, '#fff'),
        box(3.2, 1, 0.1, 0, 4.2, -1.92, '#fff'),
        box(0.1, 1.1, 2.6, -2.22, 4.2, 0, '#fff'),
      ]);
    instancedChunks(
      [
        [body, paintedMat()],
        [glass, paneMat()],
      ],
      huts.map((z, i) => ({
        m: matrix4(-908 - (i % 2) * 7, ground(-908, z).y, z, 0, -PI / 2 + R(-0.2, 0.2), 0, 1.3, 1.3, 1.3),
        c: rgb(['#6fc7c0', '#f08f6c', '#f3cf5e', '#e58fb0', '#7fb2dd'][i % 5]),
      })),
      800,
      true,
    );
  }

  /* ---------- Gente de playa: sombrillas, toallas y mallas de voleibol ---------- */
  {
    const slices = [];
    for (let i = 0; i < 8; i++)
      slices.push({
        g: new THREE.ConeGeometry(1.7, 0.7, 1, 1, true, (i / 8) * 2 * PI, PI / 4),
        m: matrix4(0, 2.4, 0),
        c: i % 2 ? '#fff6ea' : '#ffffff',
      });
    const shade = merge([
        ...slices.filter((_, i) => i % 2 == 0),
        cyl(0.04, 0.04, 2.6, 0, 1.2, 0, '#e9e0d0', 0, 0, 6),
      ]),
      stripes = merge(slices.filter((_, i) => i % 2)),
      towel = merge([
        box(0.9, 0.05, 1.9, 1.3, 0.05, 0.4, '#ffffff'),
        box(0.9, 0.06, 0.4, 1.3, 0.06, 1, '#fff6ea'),
      ]),
      net = merge([
        cyl(0.08, 0.08, 2.9, -4.6, 1.3, 0, '#e4553f', 0, 0, 8),
        cyl(0.08, 0.08, 2.9, 4.6, 1.3, 0, '#e4553f', 0, 0, 8),
        ...[1.6, 1.85, 2.1, 2.35, 2.6].map((y) => box(9.2, y > 2.5 ? 0.09 : 0.03, 0.03, 0, y, 0, '#fff6ea')),
        ...[...Array(16).keys()].map((i) => box(0.03, 1, 0.03, -4.4 + i * 0.58, 2.1, 0, '#e9e4d8')),
      ]),
      spots = [],
      nets = [];
    for (let i = 0; i < 230; i++) {
      const x = R(-976, -898),
        z = R(-210, 385);
      if (abs(z - pier.z) < 20) continue;
      spots.push({
        m: matrix4(x, ground(x, z).y - 0.05, z, R(-0.12, 0.12), R(0, 6.28), R(-0.12, 0.12)),
        c: rgb(CANDY[floor(R(0, 6))]),
      });
    }
    for (const z of [-140, 8, 74, 262, 330])
      nets.push({ m: matrix4(-893, ground(-893, z).y, z, 0, R(-0.3, 0.3)) });
    instancedChunks(
      [
        [shade, paintedMat()],
        [stripes, vertexColorMat],
        [towel, paintedMat()],
      ],
      spots,
      330,
      true,
    );
    instancedChunks([[net, vertexColorMat]], nets, 330, true);
  }

  /* ---------- Del lado de tierra: tiendas de playa y un motel ---------- */
  {
    const B = cityBatches(),
      beachy = ['#f3d9b1', '#bfe0d8', '#f0c3c9', '#f6efe2', '#f2b99a', '#c9d9e6', '#f0dc9a'];
    let n = 0;
    for (let s = FROM + 10; s < TO - 20;) {
      const w = R(16, 27),
        d = R(12, 16),
        t = trackAt(s + w / 2, -(ROAD_HALF + 11 + d / 2), {}),
        q = ground(t.x, t.z);
      s += w + R(3, 15);
      if (q.n.r < ROAD_HALF + 9 + d / 2) continue;
      const b = putBlock(B, t.x, t.z, d, w, R(5, 11), t.y - 0.6, t.h, R, {
        front: -1,
        color: beachy[n % beachy.length],
        mural: R() < 0.5 ? [floor(R(0, 4)), -1] : undefined,
      });
      if (n++ % 4 == 1) {
        const p = place(t.x, t.y - 0.6 + b.H, t.z, t.h + PI + 0.35);
        for (const x of [-3.6, 3.6])
          putBox(B.solid.at(t.x, t.z), p, x - 0.12, x + 0.12, 0, 2.2, -0.5, -0.2, rgb('#30383c'));
        putAd(B, p, n % 8, 11, 2);
      }
    }
    B.done();
    /* rótulo alto del motel, de cara al que baja de las lomas */
    const o = trackAt(4168, -(ROAD_HALF + 8), {}),
      sign = board(384, 768, (g, w, h) => {
        g.fillStyle = '#14303a';
        g.fillRect(0, 0, w, h);
        g.fillStyle = '#ff5b45';
        g.fillRect(0, 0, w, 190);
        write(g, 'MOTEL', w / 2, 148, 150, '#fff6ea', w - 40, '900', 'center');
        write(g, 'La Palma', w / 2, 300, 104, '#6fe3d6', w - 40, 'italic 800', 'center');
        g.strokeStyle = '#ffe08a';
        g.lineWidth = 12;
        g.beginPath();
        g.moveTo(w / 2, 640);
        g.quadraticCurveTo(w / 2 - 16, 520, w / 2 + 10, 430);
        g.stroke();
        g.strokeStyle = '#c8f04a';
        for (let i = 0; i < 7; i++) {
          const a = -PI + (i / 6) * PI;
          g.beginPath();
          g.moveTo(w / 2 + 10, 430);
          g.quadraticCurveTo(
            w / 2 + 10 + cos(a) * 60,
            400 + sin(a) * 50,
            w / 2 + 10 + cos(a) * 110,
            450 + sin(a) * 30,
          );
          g.stroke();
        }
        write(g, 'HAY CUPO', w / 2, 730, 74, '#ff8ab0', w - 40, '800', 'center');
      });
    add(new THREE.PlaneGeometry(5, 10), sign, o.x, o.y + 13, o.z, o.h + PI + 0.12);
    add(
      merge([
        box(5.4, 10.4, 0.5, 0, 13, -0.3, '#26343a'),
        cyl(0.35, 0.42, 9.5, 0, 3.4, -0.3, '#e9e0d0', 0, 0, 12),
      ]),
      vertexColorMat,
      o.x,
      o.y,
      o.z,
      o.h + PI + 0.12,
    );
  }

  /* ---------- Palmas ---------- */
  const palms = [],
    plant = (x, y, z, k, h, lean = 0.05) =>
      palms.push({ m: matrix4(x, y, z, R(-lean, lean), R(0, 6.28), R(-lean, lean), k, h, k) });
  for (let s = FROM; s < TO; s += 17)
    for (const side of [-1, 1]) {
      const o = trackAt(s + R(-2, 2) + (side > 0 ? 8 : 0), side * (ROAD_HALF + 3.2), {});
      plant(o.x, o.y - 0.4, o.z, R(1.35, 1.7), R(1.4, 2.1));
    }
  solidPosts(palms, 'palma', 0.12, 10);
  /* en la arena crecen en grupos */
  for (const z of [-190, -122, -60, 22, 90, 128, 214, 268, 326, 380])
    for (let i = 0; i < 5; i++) {
      const x = R(-900, -882),
        Z = z + R(-9, 9),
        q = ground(x, Z);
      if (q.n.r > 24) plant(x, max(1, q.y) - 0.3, Z, R(1.2, 1.6), R(1.1, 1.9), 0.13);
    }
  instancedChunks(tallPalm(), palms, 800, true);
}
if (track.zones) buildCoast();
