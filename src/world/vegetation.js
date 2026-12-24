import * as THREE from 'three';
import {
  PI,
  abs,
  clamp,
  color3,
  cos,
  exp,
  hypot,
  lerp,
  max,
  min,
  randRange,
  rnd,
  sin,
  sqrt,
  vec3,
} from '../core/util.js';
import { track } from '../config/tracks.js';
import { ROAD_HALF } from '../config/data.js';
import { NOISE } from '../render/renderer.js';
import {
  STEP,
  TRACK_N,
  atA,
  deltaS,
  fbm2,
  ground,
  hash2,
  nearestTrack,
  trackAt,
  trackPoints,
} from './track.js';
import { canvasTexture } from './textures.js';
import { isUrban, urbanEnd, urbanStart } from './ground.js';
import { matrix4, merge } from './geometry.js';
import { solidPosts } from './solids.js';
import { instancedChunks } from './instances.js';

/* ---------- Vegetación ---------- */
export const windUniform = { value: 0 },
  leafUniforms = { sd: { value: vec3(0, 1, 0) }, sc: { value: color3('#000') }, wet: { value: 0 } };
/* hojas: se mecen, dejan pasar la luz a contraluz y son más oscuras hacia adentro de la copa */
export function leafMat(map, o = {}) {
  const m = new THREE.MeshStandardMaterial({
    map,
    alphaTest: 0.4,
    side: 2,
    roughness: 0.78,
    envMapIntensity: 0.55,
    ...o,
  });
  m.leaf = true;
  m.tint = true;
  m.onBeforeCompile = (h) => {
    h.uniforms.wT = windUniform;
    Object.assign(h.uniforms, { lSd: leafUniforms.sd, lSc: leafUniforms.sc, lW: leafUniforms.wet });
    h.vertexShader = h.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float wT;varying vec3 vWp;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
 #ifdef USE_INSTANCING
 float ph=instanceMatrix[3].x*.13+instanceMatrix[3].z*.17;transformed.xz+=vec2(sin(wT*1.7+ph+position.y*.6),cos(wT*1.3+ph))*.022*position.y*smoothstep(.2,3.,position.y+.6);transformed.y+=sin(wT*4.1+position.x*3.+position.z*2.+ph)*.018*smoothstep(1.,4.,position.y);
 vWp=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
 #else
 vWp=(modelMatrix*vec4(transformed,1.)).xyz;
 #endif`,
      );
    h.fragmentShader = h.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vWp;uniform vec3 lSd,lSc;uniform float lW;',
      )
      .replace('float faceDirection', 'float faceDirection0')
      .replace(
        '#include <normal_fragment_begin>',
        'float faceDirection=1.;vec3 normal=normalize(vNormal);{vec3 vv=normalize(vViewPosition);normal=normalize(normal+vv*max(0.,.45-dot(normal,vv)));}vec3 nonPerturbedNormal=normal;',
      )
      .replace(
        '#include <roughnessmap_fragment>',
        'float roughnessFactor=mix(roughness,.55,lW);diffuseColor.rgb*=1.-.25*lW;',
      )
      .replace(
        '#include <emissivemap_fragment>',
        `{vec3 vd=normalize(vWp-cameraPosition);float tr=pow(max(dot(vd,lSd),0.),3.);
 #ifdef USE_COLOR
 tr*=smoothstep(.35,1.,vColor.g);
 #endif
 totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.05,1.1,.55)*lSc*tr*.13;}`,
      );
  };
  return m;
}
const leaf = (g, x, y, l, w, a, c) => {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  const q = g.createLinearGradient(0, -w * 0.6, 0, w * 0.6);
  q.addColorStop(0, c);
  q.addColorStop(0.5, c);
  q.addColorStop(1, 'rgba(10,22,6,.55)');
  g.fillStyle = c;
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(l * 0.38, -w, l, 0);
  g.quadraticCurveTo(l * 0.38, w, 0, 0);
  g.fill();
  g.fillStyle = q;
  g.fill();
  g.strokeStyle = 'rgba(235,245,190,.28)';
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(l * 0.92, 0);
  g.stroke();
  g.restore();
};
/* cuatro ramas distintas por textura */
export const clump = (cs, n, l, asp = 0.27) =>
  canvasTexture(
    1024,
    1024,
    (g) => {
      for (let k = 0; k < 4; k++) {
        const X = (k % 2) * 512 + 256,
          Y = (k >> 1) * 512 + 256;
        g.save();
        g.beginPath();
        g.rect(X - 254, Y - 254, 508, 508);
        g.clip();
        const tw = 7;
        for (let pass = 0; pass < 2; pass++)
          for (let t = 0; t < tw; t++) {
            const a = (t / tw) * 6.283 + randRange(-0.35, 0.35) + pass * 0.4,
              len = pass ? randRange(90, 160) : randRange(165, 225);
            let x = X,
              y = Y,
              an = a;
            const st = pass ? 6 : 9;
            if (!pass) {
              g.strokeStyle = 'rgba(66,50,34,.9)';
              g.lineWidth = 3;
              g.beginPath();
              g.moveTo(x, y);
            }
            const pts = [];
            for (let i = 0; i < st; i++) {
              an += randRange(-0.16, 0.16);
              x += (cos(an) * len) / st;
              y += (sin(an) * len) / st;
              pts.push([x, y, an]);
              if (!pass) g.lineTo(x, y);
            }
            if (!pass) g.stroke();
            for (let i = 0; i < pts.length; i++) {
              const [px, py, pa] = pts[i];
              for (let j = 0; j < n; j++) {
                const s = j % 2 ? 1 : -1,
                  c =
                    cs[
                      clamp(
                        ((pass * 0.35 + 0.65 * (i / st) + randRange(-0.18, 0.18)) * cs.length) | 0,
                        0,
                        cs.length - 1,
                      )
                    ];
                leaf(
                  g,
                  px,
                  py,
                  randRange(0.75, 1.2) * l * (1 - (0.25 * i) / st),
                  l * asp,
                  pa + s * randRange(0.45, 1.25),
                  c,
                );
              }
            }
            const e = pts.at(-1);
            leaf(g, e[0], e[1], l, l * asp, e[2], cs.at(-1));
          }
        g.restore();
      }
    },
    false,
  );
/* copa por lóbulos: cada racimo mira hacia afuera y guarda cuánta luz le llega */
export function canopy(lobes, n, s, cy) {
  const p = [],
    nn = [],
    u = [],
    co = [];
  let id = 0;
  const top = max(...lobes.map((l) => l[1] + l[4])),
    bot = min(...lobes.map((l) => l[1] - l[4]));
  for (const [X, Y, Z, rx, ry, rz] of lobes)
    for (let i = 0; i < n; i++) {
      const y = 1 - ((i + 0.5) / n) * 1.72,
        r = sqrt(max(0, 1 - y * y)),
        a = i * 2.39996 + X * 3 + Z,
        k = randRange(0.62, 1.04),
        d = vec3(cos(a) * r, y, sin(a) * r),
        c = [X + d.x * rx * k, Y + d.y * ry * k, Z + d.z * rz * k];
      const o = vec3(c[0] * 0.8, (c[1] - cy) * 1.0, c[2] * 0.8)
          .normalize()
          .add(d)
          .normalize(),
        t = vec3(
          o.x + randRange(-0.7, 0.7),
          o.y + randRange(-0.35, 0.75),
          o.z + randRange(-0.7, 0.7),
        ).normalize(),
        q = new THREE.Quaternion()
          .setFromUnitVectors(vec3(0, 0, 1), t)
          .multiply(new THREE.Quaternion().setFromAxisAngle(vec3(0, 0, 1), randRange(0, 6.28))),
        ss = s * randRange(0.8, 1.25),
        q4 = id++ % 4,
        ux = (q4 % 2) * 0.5,
        uy = (q4 >> 1) * 0.5;
      const out = clamp(hypot(c[0], (c[1] - cy) * 1.2, c[2]) / (hypot(rx, rz) * 1.35), 0, 1),
        ao = clamp(0.52 + (0.44 * (c[1] - bot)) / (top - bot) + 0.34 * out * (d.y * 0.5 + 0.5), 0.42, 1.2);
      for (const [x, yy] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        const v = vec3(x * ss, yy * ss, 0).applyQuaternion(q);
        p.push(c[0] + v.x, c[1] + v.y, c[2] + v.z);
        const N1 = vec3(o.x + v.x * 0.16, o.y + 0.22 + v.y * 0.16, o.z + v.z * 0.16).normalize();
        nn.push(N1.x, N1.y, N1.z);
        u.push(ux + (x * 0.5 + 0.5) * 0.5, uy + (yy * 0.5 + 0.5) * 0.5);
        co.push(ao, ao, ao);
      }
    }
  const g = new THREE.BufferGeometry();
  for (const [k, a, z] of [
    ['position', p, 3],
    ['normal', nn, 3],
    ['uv', u, 2],
    ['color', co, 3],
  ])
    g.setAttribute(k, new THREE.Float32BufferAttribute(a, z));
  return g;
}
const barkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
barkMat.onBeforeCompile = (h) => {
  h.vertexShader = h.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vBk;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBk=position;');
  h.fragmentShader = h.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vBk;' + NOISE)
    .replace(
      '#include <color_fragment>',
      '#include <color_fragment>\nfloat ba=atan(vBk.z,vBk.x);float rg0=ns(vec2(ba*7.+vBk.x*4.,vBk.y*1.7))*.6+ns(vec2(ba*19.+vBk.z*9.,vBk.y*5.))*.4;diffuseColor.rgb*=.5+.95*rg0;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.28,.33,.2),smoothstep(.55,.8,fbm(vBk.xy*1.6+vBk.z))*.35);',
    )
    .replace(
      '#include <normal_fragment_maps>',
      '{float e0=dFdx(rg0),e1=dFdy(rg0);normal=normalize(normal+vec3(-e0,-e1,0.)*1.6);}',
    );
};
export const limb = (a, b, r0, r1, c, sg = 8) => {
  const d = vec3(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
    l = d.length(),
    q = new THREE.Quaternion().setFromUnitVectors(vec3(0, 1, 0), d.normalize());
  return {
    g: new THREE.CylinderGeometry(r1, r0, l, sg, 1, true),
    m: new THREE.Matrix4().compose(
      vec3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2),
      q,
      vec3(1, 1, 1),
    ),
    c,
  };
};
const tint = (a, b) => color3(a).lerp(color3(b), rnd()),
  E = (m, c) => ({ m, c });
{
  /* palma: tronco con anillos y hojas de folíolos sueltos que cuelgan */
  const tr = [];
  let q = [0, -0.6, 0];
  const pathP = (t) => [t * t * 1.25, t * 9.4 - 0.6, 0];
  for (let i = 1; i <= 22; i++) {
    const b = pathP(i / 22),
      r = 0.2 - (0.085 * i) / 22 + 0.16 * exp(-i * 0.55);
    tr.push(limb(q, b, r + 0.022, r - 0.006, i % 2 ? '#9a876c' : '#7f6d55', 10));
    q = b;
  }
  const top = pathP(1);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4,
      l = randRange(0.5, 0.9);
    tr.push(
      limb(
        [top[0], top[1] - 0.12, 0],
        [top[0] + cos(a) * 0.34, top[1] + l * 0.55, sin(a) * 0.34],
        0.075,
        0.03,
        '#8b7a4c',
        5,
      ),
    );
  }
  for (let i = 0; i < 9; i++)
    tr.push({
      g: new THREE.SphereGeometry(0.145, 8, 7),
      m: matrix4(top[0] + cos(i * 2.1) * 0.3, top[1] - 0.18 - hash2(i, 1) * 0.26, sin(i * 2.1) * 0.3),
      c: i % 3 == 0 ? '#a37b3c' : i % 3 == 1 ? '#6d7f35' : '#7f8f3e',
    });
  const frT = (dry) =>
    canvasTexture(
      1024,
      256,
      (g, w, h) => {
        g.lineCap = 'round';
        for (const s of [-1, 1])
          for (let i = 0; i < 96; i++) {
            const t = i / 95,
              x = 18 + t * (w - 70),
              l = sin(PI * min(1, t * 0.86 + 0.12)) ** 0.7 * 112 + 8,
              an = lerp(1.25, 0.42, t) + randRange(-0.07, 0.07),
              bx = cos(an) * l,
              by = sin(an) * l;
            const c = dry
              ? ['#8a6b3c', '#a1814c', '#6f5530'][(rnd() * 3) | 0]
              : ['#2f5a26', '#3f7230', '#54893a', '#6e9e42'][min(3, (t * 2.2 + rnd() * 1.9) | 0)];
            g.fillStyle = c;
            const wd = randRange(4.2, 6.4) * (1 - 0.35 * t);
            g.beginPath();
            g.moveTo(x - wd * 0.5, 128);
            g.quadraticCurveTo(x + bx * 0.45 - wd, 128 + s * by * 0.55, x + bx, 128 + s * by);
            g.quadraticCurveTo(x + bx * 0.45 + wd, 128 + s * by * 0.45, x + wd * 0.6, 128);
            g.fill();
            g.strokeStyle = 'rgba(240,245,190,.22)';
            g.lineWidth = 1;
            g.beginPath();
            g.moveTo(x, 128);
            g.quadraticCurveTo(x + bx * 0.45, 128 + s * by * 0.5, x + bx * 0.96, 128 + s * by * 0.96);
            g.stroke();
          }
        g.strokeStyle = dry ? '#8d7443' : '#a9ae5e';
        g.lineWidth = 6;
        g.beginPath();
        g.moveTo(0, 128);
        g.lineTo(w - 60, 128);
        g.stroke();
      },
      false,
    );
  const fr = (list) => {
    const p = [],
      nn = [],
      u = [],
      co = [];
    for (const [a, up, L, ao] of list) {
      const sg = 9,
        pt = (t) => [
          t * L * (1 - 0.16 * t * (1.5 - up)),
          up * t * 2.1 - t * t * (2.5 - up * 0.4) - t * t * t * 0.9,
        ],
        tw = randRange(-0.35, 0.35);
      for (let j = 0; j < sg; j++)
        for (const s of [-1, 1]) {
          const Pp = (t, e) => {
              const [r, y] = pt(t),
                o = e * s * (0.72 - 0.12 * t),
                ca = cos(a),
                sa = sin(a),
                dr = abs(e) * (0.2 + 0.36 * t);
              return [top[0] + r * ca - o * sa, top[1] + 0.05 + y - dr + o * tw * t, r * sa + o * ca];
            },
            A = j / sg,
            B = (j + 1) / sg;
          for (const [t, e] of [
            [A, 0],
            [B, 0],
            [B, 1],
            [A, 0],
            [B, 1],
            [A, 1],
          ]) {
            p.push(...Pp(t, e));
            const n = vec3(
              cos(a) * 0.55 * t - sin(a) * s * 0.35 * e,
              0.85,
              sin(a) * 0.55 * t + cos(a) * s * 0.35 * e,
            ).normalize();
            nn.push(n.x, n.y, n.z);
            u.push(t, 0.5 + e * s * 0.5);
            const k = ao * (0.62 + 0.38 * min(1, t * 2.2));
            co.push(k, k, k);
          }
        }
    }
    const g = new THREE.BufferGeometry();
    for (const [k, a, z] of [
      ['position', p, 3],
      ['normal', nn, 3],
      ['uv', u, 2],
      ['color', co, 3],
    ])
      g.setAttribute(k, new THREE.Float32BufferAttribute(a, z));
    return g;
  };
  const F1 = [],
    F2 = [];
  for (let f = 0; f < 23; f++)
    F1.push([
      f * 2.4,
      f < 6 ? 1.35 : f < 14 ? 0.72 : f < 20 ? 0.1 : -0.35,
      randRange(3.7, 4.7),
      f < 6 ? 1 : f < 14 ? 0.92 : 0.7,
    ]);
  for (let f = 0; f < 6; f++) F2.push([f * 1.05 + 0.4, -1.15, randRange(2.2, 2.9), 0.8]);
  const ms = [],
    /* las pistas con `zones` plantan sus propias palmas y árboles; el pasto y las matas son de todas */
    own = !!track.zones;
  for (let i = own ? TRACK_N : 0; i < TRACK_N; i += 8)
    for (const s of [-1, 1])
      if (isUrban(i) ? abs(deltaS(i * STEP)) > 16 : rnd() < 0.07) {
        const o = trackAt(
            i * STEP + randRange(-2, 2),
            s * (isUrban(i) ? ROAD_HALF + 2.1 : randRange(12, 14)),
            atA,
          ),
          k = randRange(0.8, 1.2);
        ms.push(
          E(
            matrix4(
              o.x,
              o.y,
              o.z,
              randRange(-0.05, 0.05),
              randRange(0, 6.28),
              randRange(-0.05, 0.05),
              k,
              k * randRange(0.92, 1.12),
              k,
            ),
            tint('#ffffff', '#e6e3b5'),
          ),
        );
      }
  for (let i = own ? 260 : 0; i < 260; i++) {
    const x = randRange(...track.beach.x),
      z = randRange(...track.beach.z),
      q = ground(x, z);
    if (q.out && q.y > 1.6 && q.y < 6 && q.n.r > 19) {
      const k = randRange(0.8, 1.3);
      ms.push(
        E(
          matrix4(
            x,
            q.y - 0.2,
            z,
            randRange(-0.12, 0.12),
            randRange(0, 6.28),
            randRange(-0.12, 0.12),
            k,
            k,
            k,
          ),
          tint('#ffffff', '#dfe2b0'),
        ),
      );
    }
  }
  solidPosts(ms, 'palma', 0.2, 9);
  instancedChunks(
    [
      [merge(tr), barkMat],
      [fr(F1), leafMat(frT(false), { vertexColors: true })],
      [fr(F2), leafMat(frT(true), { vertexColors: true })],
    ],
    ms,
    900,
    true,
  );
  /* árboles: mango, flamboyán y caoba, cada uno con dos formas */
  const gr = ['#2a4d1f', '#386428', '#4b7d32', '#659a41', '#8bb855'],
    L1 = leafMat(clump(gr, 3, 46), { vertexColors: true }),
    L4 = leafMat(clump(['#2c4f22', '#406b27', '#5a8638', '#7ba046', '#a5bb5e'], 3, 38, 0.34), {
      vertexColors: true,
    }),
    L2 = leafMat(clump(['#46702b', '#8e2415', '#c22f18', '#e24d20', '#ff7f36'], 4, 34, 0.42), {
      vertexColors: true,
    });
  const tree = (h, sp, br, c1 = '#6d5a46', c2 = '#7c6850') => {
    const l = [
      limb([0, -0.9, 0], [0.05, 0.5, 0], 0.46 * sp, 0.3 * sp, c1, 10),
      limb([0.05, 0.5, 0], [0.12, h * 0.55, 0.05], 0.3 * sp, 0.24 * sp, c1, 10),
    ];
    for (const [x, y, z] of br) {
      const m = [x * 0.42 + 0.1, h * 0.55 + (y - h * 0.55) * 0.55, z * 0.42];
      l.push(
        limb([0.12, h * 0.5, 0.05], m, 0.17 * sp, 0.12 * sp, c2, 7),
        limb(m, [x * 0.86, y, z * 0.86], 0.12 * sp, 0.05 * sp, c1, 6),
      );
    }
    return merge(l);
  };
  const ring = (n, r, y, jr, s0) =>
    [...Array(n).keys()].map((i) => {
      const a = (i / n) * 6.283 + s0;
      return [cos(a) * r * randRange(0.85, 1.15), y + randRange(-jr, jr), sin(a) * r * randRange(0.85, 1.15)];
    });
  const mango = (s0) => {
    const b = ring(6, 1.75, 4.5, 0.45, s0),
      t = ring(3, 0.8, 5.9, 0.3, s0 + 1);
    return [
      [tree(4.4, 1, b), barkMat],
      [
        canopy(
          [...b, ...t].map(([x, y, z], i) => [
            x,
            y,
            z,
            randRange(1.25, 1.6),
            i < 6 ? randRange(1.0, 1.25) : 1.05,
            randRange(1.25, 1.6),
          ]),
          13,
          0.92,
          4.6,
        ),
        L1,
      ],
    ];
  };
  const flam = (s0) => {
    const b = ring(7, 2.9, 4.7, 0.25, s0),
      t = ring(4, 1.3, 5.3, 0.2, s0 + 0.6);
    return [
      [tree(4.1, 0.95, b, '#7d6a55', '#8b7862'), barkMat],
      [
        canopy(
          [...b, ...t].map(([x, y, z]) => [x, y, z, randRange(1.35, 1.7), 0.62, randRange(1.35, 1.7)]),
          12,
          0.86,
          4.2,
        ),
        L2,
      ],
    ];
  };
  const caoba = (s0) => {
    const b = [
      ...ring(4, 1.25, 4.9, 0.4, s0),
      ...ring(4, 1.5, 6.6, 0.5, s0 + 0.8),
      ...ring(3, 0.9, 8.4, 0.4, s0 + 0.3),
    ];
    return [
      [tree(6.8, 1.1, b), barkMat],
      [
        canopy(
          [...b, [0.1, 9.3, 0]].map(([x, y, z]) => [
            x,
            y,
            z,
            randRange(1.1, 1.45),
            randRange(1.0, 1.3),
            randRange(1.1, 1.45),
          ]),
          11,
          0.95,
          6.6,
        ),
        L4,
      ],
    ];
  };
  const G = [[], [], [], [], [], []],
    all = [];
  for (let i = 0; i < 34000 && all.length < track.forest.max; i++) {
    const x = randRange(...track.forest.x),
      z = randRange(...track.forest.z),
      q = ground(x, z);
    if (
      q.n.r < 17.5 ||
      q.y < 3 ||
      q.y > 150 ||
      q.n.r > 330 ||
      (q.n.r > 90 && rnd() < 0.55) ||
      fbm2(x * 0.016 + 3, z * 0.016) < 0.34 + rnd() * 0.14
    )
      continue;
    const v = rnd(),
      t = v < 0.1 && q.n.r < 60 ? 1 : v < 0.56 ? 0 : 2,
      k = t == 1 ? randRange(0.8, 1.25) : randRange(0.75, 1.45),
      e = E(
        matrix4(x, q.y - 0.2, z, 0, randRange(0, 6.28), 0, k * randRange(0.9, 1.15), k, k),
        tint('#ffffff', '#cfc890'),
      );
    G[t * 2 + ((rnd() * 2) | 0)].push(e);
    all.push(e);
  }
  for (let i = own ? Infinity : urbanStart; i < TRACK_N + urbanEnd; i += 26)
    if (rnd() < 0.55) {
      const o = trackAt(i * STEP + 9, -(ROAD_HALF + 6.2), atA),
        e = E(matrix4(o.x, o.y, o.z, 0, randRange(0, 6), 0, 0.72, 0.8, 0.72), color3('#fff'));
      G[2].push(e);
      all.push(e);
    }
  solidPosts(all, 'arbol', 0.32, 5);
  G.forEach(
    (l, i) =>
      l.length &&
      instancedChunks([mango, flam, caoba][i >> 1](i * 1.7 + 0.4), l, i >> 1 == 1 ? 600 : 540, true),
  );
  /* matas, trinitarias, helechos de loma y pasto */
  const bu = canopy(
      [
        [0, 0.45, 0, 0.95, 0.62, 0.95],
        [0.55, 0.35, 0.3, 0.6, 0.45, 0.6],
        [-0.5, 0.4, -0.3, 0.65, 0.5, 0.6],
      ],
      7,
      0.46,
      0.1,
    ),
    L3 = leafMat(clump(['#2d4c22', '#53752f', '#b0246a', '#d93a86', '#f27bb0'], 4, 30, 0.45), {
      vertexColors: true,
    }),
    b1 = [],
    b2 = [],
    /* la terraza del mirador está pavimentada */
    paved = (i, s) => own && s < 0 && i * STEP > track.zones.terrace[0] && i * STEP < track.zones.terrace[1];
  for (let i = 0; i < TRACK_N; i += 2)
    for (const s of [-1, 1]) {
      if (rnd() < (isUrban(i) ? 0.9 : 0.3) || paved(i, s)) continue;
      const o = trackAt(i * STEP, s * (isUrban(i) ? ROAD_HALF + 7.5 : randRange(11, 18)), atA),
        k = randRange(0.7, 1.6);
      const y = isUrban(i) ? o.y + 0.1 : ground(o.x, o.z).y + 0.1;
      (rnd() < (isUrban(i) ? 0.7 : 0.12) ? b2 : b1).push(
        E(
          matrix4(o.x, y, o.z, 0, randRange(0, 6), 0, k, k * randRange(0.8, 1.2), k),
          tint('#ffffff', '#cdca92'),
        ),
      );
    }
  for (let i = 0; i < 5200 && b1.length < 2100; i++) {
    const k = (urbanEnd + rnd() * (urbanStart - urbanEnd)) | 0,
      s = rnd() < 0.5 ? -1 : 1,
      o = trackAt(k * STEP, s * randRange(18, 75), atA),
      q = ground(o.x, o.z);
    if (q.n.r < 16 || q.y < 3 || (paved(k, s) && q.n.r < 30) || fbm2(o.x * 0.03, o.z * 0.03 + 5) < 0.46)
      continue;
    const e = randRange(0.8, 2.1);
    b1.push(
      E(
        matrix4(o.x, q.y + 0.05, o.z, 0, randRange(0, 6), 0, e, e * randRange(0.7, 1.1), e),
        own ? tint('#fff0b8', '#c4a366').multiplyScalar(1.7) : tint('#f2f6d8', '#c9b878'),
      ),
    );
  }
  instancedChunks([[bu, L4]], b1, 260, true);
  instancedChunks([[bu, L3]], b2, 320, true);
  const gT = canvasTexture(
      256,
      256,
      (g) => {
        for (let i = 0; i < 90; i++) {
          const x = randRange(20, 236),
            h = randRange(120, 235),
            b = randRange(-46, 46),
            w = randRange(3.5, 7);
          g.fillStyle = ['#3d5a22', '#55782e', '#7a953e', '#a3a653', '#c2b56c'][
            min(4, (rnd() * rnd() * 7) | 0)
          ];
          g.beginPath();
          g.moveTo(x - w / 2, 258);
          g.quadraticCurveTo(x + b * 0.2 - w / 2, 258 - h * 0.6, x + b, 258 - h);
          g.quadraticCurveTo(x + b * 0.2 + w / 2, 258 - h * 0.55, x + w / 2, 258);
          g.fill();
          if (i % 14 == 0) {
            g.fillStyle = '#d8c98a';
            g.beginPath();
            g.ellipse(x + b, 258 - h, 3, 11, b * 0.01, 0, 7);
            g.fill();
          }
        }
      },
      false,
    ),
    gm = leafMat(gT, { vertexColors: true });
  gm.grass = true;
  const gg = (() => {
      const p = [],
        nn = [],
        u = [],
        co = [];
      for (let i = 0; i < 4; i++) {
        const a = (i * PI) / 4 + 0.2,
          c = cos(a) * 0.62,
          s = sin(a) * 0.62,
          ox = randRange(-0.16, 0.16),
          oz = randRange(-0.16, 0.16);
        for (const [x, y] of [
          [-1, 0],
          [1, 0],
          [1, 1],
          [-1, 0],
          [1, 1],
          [-1, 1],
        ]) {
          p.push(ox + x * c, y * 0.66, oz + x * s);
          nn.push(0, 1, 0);
          u.push(x * 0.5 + 0.5, y);
          const k = y ? 1 : 0.42;
          co.push(k, k, k);
        }
      }
      const g = new THREE.BufferGeometry();
      for (const [k, a, z] of [
        ['position', p, 3],
        ['normal', nn, 3],
        ['uv', u, 2],
        ['color', co, 3],
      ])
        g.setAttribute(k, new THREE.Float32BufferAttribute(a, z));
      return g;
    })(),
    gl0 = [];
  for (let i = 0; i < 17000; i++) {
    const k = (urbanEnd + rnd() * (urbanStart - urbanEnd)) | 0,
      s = rnd() < 0.5 ? -1 : 1,
      o = trackAt(k * STEP + randRange(-2, 2), s * (ROAD_HALF + 1 + rnd() ** 1.4 * 21), atA),
      d = nearestTrack(o.x, o.z);
    if (d.r < ROAD_HALF + 0.95 || paved(k, s)) continue;
    const y = d.r < ROAD_HALF + 8 ? trackPoints[d.k].y - 0.03 - (d.r - ROAD_HALF) * 0.09 : ground(o.x, o.z).y,
      q = randRange(0.65, 1.6);
    gl0.push(
      E(
        matrix4(o.x, y - 0.04, o.z, 0, randRange(0, 6), 0, q, q * randRange(0.7, 1.3), q),
        own ? tint('#ffe9a6', '#e0b463').multiplyScalar(2) : tint('#f4ffd0', '#e8cf8a'),
      ),
    );
  }
  instancedChunks([[gg, gm]], gl0, 105, false, 90);
}
