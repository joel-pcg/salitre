import * as THREE from 'three';
import { PI, atan2, cos, floor, hypot, sin } from '../core/util.js';
import { ROAD_HALF } from '../config/data.js';
import { track } from '../config/tracks.js';
import { scene } from '../render/renderer.js';
import { fbm2, ground, trackAt } from './track.js';
import { photoMaterial, photos } from './textures.js';
import { box, cyl, matrix4, merge } from './geometry.js';
import { solidPosts } from './solids.js';
import { instancedChunks } from './instances.js';
import { makeRand } from './shortcutKit.js';
import { cypress, glowMat, nightLit, oak, paintedMat, paneMat, rgb, scrub } from './cityKit.js';

/* ---------- El mirador: lomas secas, casas colgadas, el observatorio y las letras ---------- */
const FROM = 2060,
  TO = 3900; // metros de la vía que ocupan las lomas
function buildHills() {
  const R = makeRand(16180),
    { letters, observatory, terrace } = track.zones,
    plaster = (o) =>
      photoMaterial(
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: 2, ...o }),
        photos.pan,
        photos.panN,
        0.3,
        0.5,
        0.4,
        1.62,
      ),
    white = plaster();
  const add = (geo, mat, x, y, z, a) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.y = a;
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
    return m;
  };

  /* ---------- Las letras ---------- */
  {
    /* cada letra son barras `[x, y, ancho, alto, giro]` en una celda de 0.62 x 1 */
    const T = 0.17,
      W = 0.62,
      BARS = {
        S: [
          [0, 0.415, W, T],
          [0, 0, W, T],
          [0, -0.415, W, T],
          [-0.225, 0.21, T, 0.5],
          [0.225, -0.21, T, 0.5],
        ],
        A: [
          [-0.17, 0, T, 1.03, -0.31],
          [0.17, 0, T, 1.03, 0.31],
          [0, -0.17, 0.4, 0.15],
        ],
        L: [
          [-0.225, 0, T, 1],
          [0, -0.415, W, T],
        ],
        I: [[0, 0, T, 1]],
        T: [
          [0, 0.415, 0.7, T],
          [0, 0, T, 1],
        ],
        R: [
          [-0.225, 0, T, 1],
          [0, 0.415, 0.54, T],
          [0, 0.02, 0.54, T],
          [0.215, 0.22, T, 0.46],
          [0.12, -0.27, T, 0.52, 0.42],
        ],
        E: [
          [-0.225, 0, T, 1],
          [0, 0.415, W, T],
          [-0.03, 0, 0.5, T],
          [0, -0.415, W, T],
        ],
      },
      mat = nightLit(
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, emissive: '#fff0d8' }),
      ),
      { x, z, turn, size, text } = letters;
    /* se leen desde el centro: la bruma las tapa a medias que al resto */
    mat.onBeforeCompile = (h) => {
      h.fragmentShader = h.fragmentShader
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance=diffuseColor.rgb*emissive*.42;')
        .replace(
          '#include <fog_fragment>',
          'float fk=1.-exp(-fogDensity*fogDensity*vFogDepth*vFogDepth*.3);gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,fk);',
        );
    };
    const crest = ground(x, z).y;
    [...text].forEach((c, i) => {
      const u = (i - (text.length - 1) / 2) * size * 0.86,
        X = x + cos(turn) * u,
        Z = z - sin(turn) * u,
        parts = BARS[c].map(([a, b, w, h, rz = 0], j) =>
          box(w * size, h * size, 2.2 - j * 0.05, a * size, b * size, 0, '#f6f3ea', 0, 0, rz),
        );
      /* andamio que las sostiene por detrás */
      for (const a of [-0.24, 0.24])
        parts.push(
          box(0.5, size * 2, 0.5, a * size, -size * 0.55, -2.4, '#6b6f70'),
          box(0.4, size * 1.7, 0.4, a * size, -size * 0.55, -7, '#6b6f70', 0.3),
        );
      add(
        merge(parts),
        mat,
        X,
        ground(X, Z).y * 0.6 + crest * 0.4 + size * 0.56 + R(-0.7, 0.7),
        Z,
        turn + R(-0.03, 0.03),
      ).name = 'letra';
    });
  }

  /* ---------- El observatorio ---------- */
  {
    const { x, z, turn } = observatory,
      y = ground(x, z).y + 1.5,
      wall = '#f4f1e8',
      stone = '#d9d0bd',
      roof = '#dfe6e6',
      P = [],
      G = [],
      V = [];
    /* tambor redondo con ventanas verticales y su cúpula con la ranura abierta */
    const domed = (X, Z, r, h, slit, base = 0) => {
      P.push(
        cyl(r, r, h, X, base + h / 2, Z, wall, 0, 0, 36),
        cyl(r + 0.6, r + 0.6, 0.7, X, base + h + 0.1, Z, stone, 0, 0, 36),
        cyl(r + 0.3, r + 0.5, 1, X, base + 0.5, Z, stone, 0, 0, 36),
        {
          g: new THREE.SphereGeometry(r * 0.96, 36, 14, 0, 2 * PI, 0, PI / 2),
          m: matrix4(X, base + h + 0.4, Z),
          c: roof,
        },
      );
      /* nervios de la cúpula y la ranura por donde mira el telescopio */
      for (let i = 0; i < 9; i++) {
        const t = (i / 9) * (PI / 2) * 0.94,
          Y = base + h + 0.4 + sin(t) * r * 0.97,
          q = cos(t) * r * 0.97;
        G.push(
          box(r * 0.2, (r * PI) / 17, 0.16, X + sin(slit) * q, Y, Z + cos(slit) * q, '#ffd9a0', -t, slit),
        );
      }
      const n = Math.round(r * 1.7);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 2 * PI;
        V.push(box(0.9, h * 0.55, 0.16, X + sin(a) * r, base + h * 0.5, Z + cos(a) * r, '#fff', 0, a));
      }
    };
    P.push(
      cyl(37, 41, 26, 0, -13, 0, '#cbbfa8', 0, 0, 40),
      cyl(37.6, 37.6, 0.5, 0, 0.1, 0, stone, 0, 0, 40),
      cyl(24, 24.6, 2.4, 0, 1.2, 0, wall, 0, 0, 40),
    );
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * 2 * PI;
      P.push(
        box(0.5, 1.5, 0.5, sin(a) * 36.6, 0.9, cos(a) * 36.6, wall, 0, a),
        box(5.8, 0.3, 0.6, sin(a) * 36.6, 1.7, cos(a) * 36.6, wall, 0, a),
      );
      if (i % 4 == 0) G.push(box(0.7, 0.7, 0.7, sin(a) * 36.6, 2.3, cos(a) * 36.6, '#ffd9a0'));
    }
    domed(-3, -2, 11.5, 11, 0.5, 2.2);
    domed(17, 7, 5.6, 7, 0.2, 2.2);
    /* torre delgada con el telescopio viejo */
    domed(-18, 9, 4.2, 19, 0.9, 2.2);
    /* galería de columnas que une las tres */
    for (const [x0, z0, x1, z1] of [
      [-15, 11, 0, 13],
      [0, 13, 14, 10],
    ]) {
      const l = hypot(x1 - x0, z1 - z0),
        a = atan2(-(z1 - z0), x1 - x0),
        X = (x0 + x1) / 2,
        Z = (z0 + z1) / 2;
      P.push(box(l, 0.8, 5, X, 8.2, Z, stone, 0, a), box(l, 5.4, 0.5, X, 5, Z - 2, wall, 0, a));
      V.push(box(l * 0.9, 3.2, 0.1, X, 5, Z - 1.7, '#fff', 0, a));
      for (let i = 0; i <= 5; i++)
        P.push(
          cyl(0.42, 0.5, 5.6, x0 + ((x1 - x0) * i) / 5, 5, z0 + ((z1 - z0) * i) / 5 + 2, wall, 0, 0, 10),
        );
    }
    /* de noche lo bañan reflectores */
    add(merge(P), nightLit(plaster({ emissive: '#4a3620' })), x, y, z, turn);
    add(merge(V), paneMat(), x, y, z, turn);
    add(merge(G), glowMat(), x, y, z, turn).castShadow = false;
  }

  /* ---------- Casas modernas colgadas de la ladera ---------- */
  const slope = (x, z) => {
      const gx = ground(x + 7, z).y - ground(x - 7, z).y,
        gz = ground(x, z + 7).y - ground(x, z - 7).y;
      return { k: hypot(gx, gz) / 14, a: atan2(-gx, -gz) };
    },
    far = (x, z, l, r) => l.every((p) => hypot(p[0] - x, p[1] - z) > r),
    keep = [
      [letters.x, letters.z, 100],
      [observatory.x, observatory.z, 56],
      ...[0.2, 0.8].map((t) => {
        const o = trackAt(terrace[0] + (terrace[1] - terrace[0]) * t, -ROAD_HALF - 9, {});
        return [o.x, o.z, 34];
      }),
    ],
    clear = (x, z, r) => keep.every(([a, b, q]) => hypot(a - x, b - z) > q + r);
  /* en cada casa +z mira loma abajo: ahí van el vidrio, el balcón y las patas */
  const wood = '#9a6a45',
    dark = '#3a4145',
    pale = '#fdfbf5',
    legs = (l) => l.map(([x, z]) => cyl(0.2, 0.2, 13, x, -6.4, z, dark, 0, 0, 8)),
    panes = (l) => merge(l.map(([w, h, x, y, z, ry = 0]) => box(w, h, 0.1, x, y, z, '#fff', 0, ry))),
    MODELS = [
      [
        /* dos cajas cruzadas */
        merge([
          box(17, 0.6, 11, 0, 0, 0, pale),
          box(17, 0.5, 11.6, 0, 4, 0.3, pale),
          box(16.6, 3.6, 7, 0, 2, -1.8, wood),
          box(9, 0.45, 13, 4, 7.4, 1.6, pale),
          box(8.6, 3.1, 9, 4, 5.7, -0.4, pale),
          box(17, 0.1, 0.1, 0, 1.3, 5.4, dark),
          ...legs([
            [-7.5, 4.6],
            [0, 4.6],
            [7.5, 4.6],
          ]),
          box(12, 9, 5, -1, -4.4, -4, '#b7ab98'),
        ]),
        panes([
          [15.6, 3, 0, 2, 1.76],
          [7.8, 2.6, 4, 5.8, 4.16],
          [6, 2.6, -8.36, 2, -1.8, PI / 2],
          [6, 2.6, 8.36, 2, -1.8, PI / 2],
        ]),
        null,
      ],
      [
        /* caja larga en voladizo sobre un muro */
        merge([
          box(9, 10, 6, -2, -3, -4, '#c7bba6'),
          box(20, 0.5, 9, 0, 2.2, 1, pale),
          box(20.6, 0.5, 9.6, 0, 5.9, 1, pale),
          box(0.5, 3.6, 9, -9.9, 4, 1, pale),
          box(0.5, 3.6, 9, 9.9, 4, 1, pale),
          box(6, 3.4, 0.3, -5, 4, -3.2, wood),
          ...legs([
            [-8.6, 4.4],
            [8.6, 4.4],
          ]).map((q) => ({ ...q, c: '#d8d2c6' })),
        ]),
        panes([
          [19, 3.1, 0, 4, 4.6],
          [11, 3, 3.5, 4, -3.3],
        ]),
        null,
      ],
      [
        /* tres terrazas en escalera, con piscina */
        merge([
          box(15, 0.5, 8, 0, 0, 4, pale),
          box(13, 3.4, 6, 0, 1.9, -0.6, '#e6dac4'),
          box(14, 0.45, 8.6, 0, 3.8, 0.4, pale),
          box(8.5, 3.2, 5.4, -2, 5.5, -2, pale),
          box(9.6, 0.4, 7.2, -2, 7.3, -1.4, wood),
          box(14, 8, 7, 0, -4.2, 0, '#bdb09b'),
          box(15, 5, 0.4, 0, -2.4, 8, pale),
        ]),
        panes([
          [12, 2.8, 0, 1.9, 2.46],
          [7.6, 2.5, -2, 5.5, 0.76],
        ]),
        merge([box(9, 0.12, 3.2, 1.5, 0.34, 6, '#35d6e0')]),
      ],
    ],
    homes = [[], [], []],
    spots = [],
    cy = [],
    ok = [],
    sc = [];
  const tree = (l, x, z, k, h = k, y = ground(x, z).y) =>
    l.push({ m: matrix4(x, y - 0.1, z, 0, R(0, 6.28), 0, k, h, k), c: rgb('#ffffff', R(0.82, 1.1)) });
  for (let i = 0; i < 900 && spots.length < 74; i++) {
    const o = trackAt(R(FROM + 60, TO - 60), (R() < 0.6 ? 1 : -1) * (24 + R() ** 1.3 * 105), {}),
      q = ground(o.x, o.z),
      { k, a } = slope(o.x, o.z);
    if (q.n.r < 25 || q.y < 14 || k < 0.13 || k > 0.85 || !clear(o.x, o.z, 14) || !far(o.x, o.z, spots, 27))
      continue;
    spots.push([o.x, o.z]);
    const e = {
      m: matrix4(o.x, q.y + 1.6, o.z, 0, a, 0),
      c: rgb(['#ffffff', '#f3e6d2', '#e9e4da', '#dcc9b0'][floor(R(0, 4))]),
    };
    homes[floor(R(0, 3))].push(e);
    /* cipreses a los lados de la casa */
    for (const s of [-1, 1])
      for (let j = 0; j < floor(R(1, 4)); j++) {
        const u = s * (12.5 + R(0, 1.5)),
          v = -5 + j * 3.4,
          X = o.x + cos(a) * u + sin(a) * v,
          Z = o.z - sin(a) * u + cos(a) * v;
        if (ground(X, Z).n.r > 16) tree(cy, X, Z, R(0.8, 1.15), R(0.8, 1.4));
      }
  }
  MODELS.forEach(([body, glass, pool], i) =>
    instancedChunks(
      [[body, paintedMat()], [glass, paneMat()], ...(pool ? [[pool, glowMat()]] : [])],
      homes[i],
      900,
      true,
      300,
    ),
  );

  /* ---------- Matorral, encinos y cipreses ---------- */
  for (let i = 0; i < 5200 && sc.length < 1700; i++) {
    const o = trackAt(R(FROM - 40, TO + 60), (R() < 0.5 ? -1 : 1) * (11.5 + R() ** 1.7 * 125), {}),
      q = ground(o.x, o.z);
    if (q.n.r < 11.2 || q.y < 7 || q.out || fbm2(o.x * 0.03, o.z * 0.03 + 5) < 0.4) continue;
    if (!clear(o.x, o.z, -14) || !far(o.x, o.z, spots, 11)) continue;
    const k = R(0.8, 2.3);
    tree(sc, o.x, o.z, k, k * R(0.7, 1.1));
  }
  for (let i = 0; i < 2600 && ok.length < 210; i++) {
    const o = trackAt(R(FROM, TO), (R() < 0.5 ? -1 : 1) * R(17, 190), {}),
      q = ground(o.x, o.z);
    /* los encinos crecen juntos, en las hondonadas */
    if (q.n.r < 16.5 || q.y < 8 || q.out || fbm2(o.x * 0.014 + 7, o.z * 0.014) < 0.53) continue;
    if (!clear(o.x, o.z, -6) || !far(o.x, o.z, spots, 15)) continue;
    const k = R(0.9, 1.6);
    tree(ok, o.x, o.z, k);
  }
  /* hileras de cipreses a la orilla de la vía */
  const row = [];
  for (let s = FROM + 70; s < TO - 80; s += R(120, 210)) {
    const side = R() < 0.5 ? -1 : 1,
      n = floor(R(4, 10));
    for (let j = 0; j < n; j++) {
      const o = trackAt(s + j * 7.5, side * (ROAD_HALF + 4), {});
      if (ground(o.x, o.z).n.r > ROAD_HALF + 3) tree(row, o.x, o.z, R(0.85, 1.1), R(0.95, 1.35), o.y - 0.3);
    }
  }
  for (let j = 0; j < 14; j++) {
    const a = observatory.turn + 0.6 + (j / 14) * 5;
    tree(cy, observatory.x + sin(a) * 45, observatory.z + cos(a) * 45, 1.2, R(1.2, 1.6));
  }
  solidPosts(
    [...row, ...ok.filter((e) => ground(e.m.elements[12], e.m.elements[14]).n.r < 40)],
    'arbol',
    0.22,
    5,
  );
  instancedChunks(cypress(), [...row, ...cy], 700, true, 300);
  instancedChunks(oak(), ok, 620, true, 300);
  instancedChunks(scrub(), sc, 330, false, 230);

  /* ---------- La terraza del mirador ---------- */
  {
    const P = [];
    for (let s = terrace[0] + 4; s < terrace[1] - 4; s += 8) {
      const o = trackAt(s + 4, -ROAD_HALF - 9.5, {}),
        at = (d) => trackAt(s + 4, -ROAD_HALF - d, {}),
        rail = at(17.2);
      P.push(
        { g: new THREE.BoxGeometry(15.4, 9, 8.8), m: matrix4(o.x, o.y - 4.62, o.z, 0, o.h), c: '#a89c8a' },
        {
          g: new THREE.BoxGeometry(0.4, 1.1, 8.8),
          m: matrix4(rail.x, rail.y + 0.4, rail.z, 0, rail.h),
          c: '#efe6d6',
        },
      );
      if ((s - terrace[0]) % 24 == 12) {
        const b = at(16);
        P.push(
          {
            g: new THREE.CylinderGeometry(0.09, 0.14, 1.3, 10),
            m: matrix4(b.x, b.y + 0.5, b.z),
            c: '#46565c',
          },
          {
            g: new THREE.BoxGeometry(0.8, 0.36, 0.34),
            m: matrix4(b.x, b.y + 1.3, b.z, 0, b.h),
            c: '#1d8f86',
          },
        );
      }
    }
    add(merge(P), white, 0, 0, 0, 0);
  }
}
if (track.zones) buildHills();
